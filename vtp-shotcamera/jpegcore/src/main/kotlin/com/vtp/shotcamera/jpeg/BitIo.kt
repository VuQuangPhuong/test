package com.vtp.shotcamera.jpeg

import java.io.InputStream
import java.io.OutputStream

/** Đọc có đệm, đếm vị trí byte; dùng cho cả phần header và phần dữ liệu entropy. */
internal class ByteSource(private val input: InputStream) {
    private val buf = ByteArray(1 shl 17)
    private var pos = 0
    private var limit = 0
    private var base = 0L

    val position: Long get() = base + pos

    fun read(): Int {
        if (pos == limit) {
            base += limit
            pos = 0
            limit = input.read(buf).coerceAtLeast(0)
            if (limit == 0) return -1
        }
        return buf[pos++].toInt() and 0xFF
    }

    fun readOrThrow(): Int = read().also { if (it < 0) throw UnsupportedJpegException("File JPEG bị cụt") }

    fun u16(): Int = (readOrThrow() shl 8) or readOrThrow()

    fun readFully(n: Int) = ByteArray(n) { readOrThrow().toByte() }

    fun copyRemaining(out: OutputStream) {
        while (true) {
            if (pos < limit) out.write(buf, pos, limit - pos)
            base += limit
            pos = 0
            limit = input.read(buf).coerceAtLeast(0)
            if (limit == 0) return
        }
    }
}

internal class BitReader(private val src: ByteSource) {
    private var bits = 0L
    private var count = 0
    private var padded = 0

    /** Marker gặp trong luồng entropy, 0 nếu chưa có. */
    var marker = 0
        private set

    private fun fill() {
        while (count <= 48) {
            var b = 0
            if (marker == 0) {
                b = src.readOrThrow()
                if (b == 0xFF) {
                    var m = src.readOrThrow()
                    while (m == 0xFF) m = src.readOrThrow()
                    if (m != 0) {
                        marker = m
                        b = 0
                        padded += 8
                    }
                }
            } else {
                padded += 8
            }
            bits = (bits shl 8) or b.toLong()
            count += 8
        }
    }

    fun symbol(t: HuffmanTable): Int {
        if (count < 16) fill()
        val look = ((bits ushr (count - 16)) and 0xFFFF).toInt()
        val f = t.fast[look ushr (16 - HuffmanTable.FAST_BITS)]
        if (f != 0) {
            count -= f ushr 8
            return f and 0xFF
        }
        var len = HuffmanTable.FAST_BITS + 1
        while (len <= 16) {
            val c = look ushr (16 - len)
            if (t.maxCode[len] >= 0 && c <= t.maxCode[len]) {
                val idx = c + t.valOffset[len]
                if (idx in t.symbols.indices) {
                    count -= len
                    return t.symbols[idx]
                }
            }
            len++
        }
        throw UnsupportedJpegException("Dữ liệu JPEG hỏng (mã Huffman sai)")
    }

    /** Đọc [n] bit và mở rộng dấu theo quy tắc EXTEND của JPEG. */
    fun receiveExtend(n: Int): Int {
        if (n == 0) return 0
        if (count < n) fill()
        count -= n
        val v = ((bits ushr count) and ((1L shl n) - 1)).toInt()
        return if (v < (1 shl (n - 1))) v - (1 shl n) + 1 else v
    }

    /** Kết thúc một đoạn entropy: bỏ bit đệm và trả về marker theo sau. */
    fun finishSegment(): Int {
        if (count < padded) throw UnsupportedJpegException("Dữ liệu JPEG bị thiếu")
        if (marker == 0) {
            // Phần dư chỉ được phép là bit đệm; đọc tới marker kế tiếp.
            if (count - padded >= 8) throw UnsupportedJpegException("Thừa dữ liệu trước marker")
            var b = src.readOrThrow()
            if (b != 0xFF) throw UnsupportedJpegException("Thiếu marker kết thúc")
            while (b == 0xFF) b = src.readOrThrow()
            if (b == 0) throw UnsupportedJpegException("Thiếu marker kết thúc")
            marker = b
        }
        val m = marker
        bits = 0; count = 0; padded = 0; marker = 0
        return m
    }
}

internal class CountingOutput(private val out: OutputStream) : OutputStream() {
    private val buf = ByteArray(1 shl 17)
    private var pos = 0
    private var flushed = 0L
    val position: Long get() = flushed + pos

    override fun write(b: Int) {
        if (pos == buf.size) drain()
        buf[pos++] = b.toByte()
    }

    override fun write(b: ByteArray, off: Int, len: Int) {
        drain()
        out.write(b, off, len)
        flushed += len
    }

    private fun drain() {
        out.write(buf, 0, pos)
        flushed += pos
        pos = 0
    }

    override fun flush() { drain(); out.flush() }

    fun u16(v: Int) { write(v ushr 8); write(v) }

    fun marker(m: Int) { write(0xFF); write(m) }
}

internal class BitWriter(private val out: CountingOutput) {
    private var acc = 0L
    private var n = 0

    fun put(code: Int, size: Int) {
        acc = (acc shl size) or (code.toLong() and ((1L shl size) - 1))
        n += size
        while (n >= 8) {
            n -= 8
            val b = ((acc ushr n) and 0xFF).toInt()
            out.write(b)
            if (b == 0xFF) out.write(0)
        }
    }

    fun align() {
        if (n > 0) put(0x7F, 8 - n)
        acc = 0; n = 0
    }

    /** Mã hóa một khối theo thứ tự zigzag; trả về DC để làm giá trị dự đoán kế tiếp. */
    fun block(c: IntArray, last: Int, predDc: Int, dc: HuffmanTable, ac: HuffmanTable): Int {
        val diff = c[0] - predDc
        val ds = magnitude(diff)
        put(dc.code[ds], dc.size[ds])
        if (ds > 0) put(if (diff < 0) diff - 1 else diff, ds)
        var run = 0
        for (k in 1..last) {
            val v = c[k]
            if (v == 0) { run++; continue }
            while (run > 15) { put(ac.code[0xF0], ac.size[0xF0]); run -= 16 }
            val s = magnitude(v)
            val sym = (run shl 4) or s
            put(ac.code[sym], ac.size[sym])
            put(if (v < 0) v - 1 else v, s)
            run = 0
        }
        if (last < 63) put(ac.code[0], ac.size[0])
        return c[0]
    }

    private fun magnitude(v: Int) = 32 - Integer.numberOfLeadingZeros(if (v < 0) -v else v)
}
