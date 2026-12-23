package com.vtp.shotcamera.jpeg

import java.io.InputStream

internal class Component(val id: Int, val h: Int, val v: Int, val tq: Int) {
    var td = 0
    var ta = 0
}

internal class Segment(val marker: Int, val data: ByteArray)

/** Toàn bộ phần đầu file cho tới hết SOS; luồng [src] dừng ngay tại byte entropy đầu tiên. */
internal class JpegHeader(
    val segments: List<Segment>,
    val sofMarker: Int,
    val precision: Int,
    val width: Int,
    val height: Int,
    val components: List<Component>,
    val quant: Array<IntArray?>,
    val dcTables: Array<HuffmanTable?>,
    val acTables: Array<HuffmanTable?>,
    val restartInterval: Int,
    val adobeTransform: Int,
    val scanComponents: Int,
    val sosData: ByteArray,
) {
    companion object {
        fun parse(src: ByteSource): JpegHeader {
            if (src.read() != 0xFF || src.read() != 0xD8) throw UnsupportedJpegException("Không phải JPEG")
            val segs = ArrayList<Segment>()
            val quant = arrayOfNulls<IntArray>(4)
            val dc = arrayOfNulls<HuffmanTable>(4)
            val ac = arrayOfNulls<HuffmanTable>(4)
            var comps = emptyList<Component>()
            var sof = 0
            var precision = 8
            var w = 0
            var h = 0
            var dri = 0
            var adobe = -1
            while (true) {
                var b = src.readOrThrow()
                if (b != 0xFF) throw UnsupportedJpegException("Marker JPEG sai")
                while (b == 0xFF) b = src.readOrThrow()
                val m = b
                if (m == 0xD9 || m in 0xD0..0xD7 || m == 0x01) throw UnsupportedJpegException("Marker bất thường")
                val len = src.u16() - 2
                if (len < 0) throw UnsupportedJpegException("Độ dài đoạn sai")
                val d = src.readFully(len)
                fun u8(i: Int) = d[i].toInt() and 0xFF
                when (m) {
                    0xDB -> {
                        var p = 0
                        while (p < len) {
                            val pq = u8(p) shr 4
                            val tq = u8(p) and 3
                            p++
                            quant[tq] = IntArray(64) {
                                if (pq == 0) u8(p++) else ((u8(p) shl 8) or u8(p + 1)).also { p += 2 }
                            }
                        }
                    }
                    0xC4 -> {
                        var p = 0
                        while (p < len) {
                            val tc = u8(p) shr 4
                            val th = u8(p) and 3
                            p++
                            val counts = IntArray(16) { u8(p + it) }
                            p += 16
                            val syms = IntArray(counts.sum()) { u8(p + it) }
                            p += syms.size
                            (if (tc == 0) dc else ac)[th] = HuffmanTable(counts, syms)
                        }
                    }
                    0xDD -> dri = (u8(0) shl 8) or u8(1)
                    0xEE -> if (len >= 12 && String(d, 0, 5, Charsets.US_ASCII) == "Adobe") adobe = u8(11)
                    in 0xC0..0xCF -> if (m != 0xC8 && m != 0xCC) {
                        sof = m
                        precision = u8(0)
                        h = (u8(1) shl 8) or u8(2)
                        w = (u8(3) shl 8) or u8(4)
                        comps = List(u8(5)) { i ->
                            val o = 6 + i * 3
                            Component(u8(o), u8(o + 1) shr 4, u8(o + 1) and 15, u8(o + 2) and 3)
                        }
                    }
                    0xDA -> {
                        val n = u8(0)
                        for (i in 0 until n) {
                            val c = comps.firstOrNull { it.id == u8(1 + i * 2) }
                                ?: throw UnsupportedJpegException("SOS không khớp SOF")
                            c.td = u8(2 + i * 2) shr 4 and 3
                            c.ta = u8(2 + i * 2) and 3
                        }
                        return JpegHeader(segs, sof, precision, w, h, comps, quant, dc, ac, dri, adobe, n, d)
                    }
                }
                segs.add(Segment(m, d))
            }
        }
    }
}

/** Thông tin đọc trực tiếp từ file, không suy đoán. */
data class JpegInfo(
    val width: Int,
    val height: Int,
    val progressive: Boolean,
    val subsampling: String,
    val estimatedQuality: Int,
    val hasGainMap: Boolean,
    /** true nếu có thể đóng dấu mà không nén lại phần ảnh ngoài watermark. */
    val losslessStampable: Boolean,
) {
    companion object {
        fun read(input: InputStream): JpegInfo? = try {
            val h = JpegHeader.parse(ByteSource(input))
            val y = h.components.first()
            val c = h.components.getOrNull(1)
            JpegInfo(
                h.width, h.height, h.sofMarker == 0xC2,
                if (c == null) "Gray" else when {
                    y.h == c.h && y.v == c.v -> "4:4:4"
                    y.h == 2 * c.h && y.v == c.v -> "4:2:2"
                    y.h == 2 * c.h && y.v == 2 * c.v -> "4:2:0"
                    else -> "${y.h}x${y.v}/${c.h}x${c.v}"
                },
                Quant.estimateQuality(h.quant[y.tq]),
                h.segments.any { it.marker == 0xE1 && String(it.data, Charsets.ISO_8859_1).contains("hdr-gain-map/") },
                JpegStamper.unsupportedReason(h) == null,
            )
        } catch (_: UnsupportedJpegException) {
            null
        }
    }
}

internal object Quant {
    // Bảng Phụ lục K, thứ tự tự nhiên
    private val LUMA = intArrayOf(
        16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55,
        14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
        18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92,
        49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
    )
    private val CHROMA = IntArray(64) { 99 }.also {
        val s = intArrayOf(17, 18, 24, 47, 18, 21, 26, 66, 24, 26, 56, 99, 47, 66, 99, 99)
        for (i in 0 until 16) it[(i shr 2) * 8 + (i and 3)] = s[i]
    }

    /** Bảng lượng tử theo thứ tự zigzag cho chất lượng 1..100. */
    fun table(quality: Int, chroma: Boolean): IntArray {
        val scale = if (quality < 50) 5000 / quality else 200 - quality * 2
        val src = if (chroma) CHROMA else LUMA
        return IntArray(64) { ((src[Dct.ZIGZAG[it]] * scale + 50) / 100).coerceIn(1, 255) }
    }

    fun estimateQuality(q: IntArray?): Int {
        if (q == null) return 0
        val sum = q.sum()
        return (1..100).minByOrNull { kotlin.math.abs(table(it, false).sum() - sum) } ?: 0
    }
}
