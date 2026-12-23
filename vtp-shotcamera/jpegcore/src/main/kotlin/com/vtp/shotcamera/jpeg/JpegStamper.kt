package com.vtp.shotcamera.jpeg

import java.io.File
import java.io.RandomAccessFile
import kotlin.math.roundToInt

/**
 * Đóng watermark trực tiếp trong miền DCT.
 *
 * Chỉ những khối 8x8 có pixel watermark được giải mã, trộn rồi lượng tử lại bằng CHÍNH bảng
 * lượng tử của ảnh nguồn. Mọi khối khác được chép nguyên hệ số nên khi giải mã cho ra pixel
 * giống hệt ảnh gốc: không nén lại, không làm mờ. EXIF, ICC, XMP, gain map Ultra HDR và dữ liệu
 * sau EOI được chép nguyên byte. Bộ nhớ dùng: một dải ngang, không phụ thuộc số megapixel.
 */
object JpegStamper {
    data class Result(
        val width: Int,
        val height: Int,
        val totalBlocks: Long,
        val touchedBlocks: Long,
        val gainMapKept: Boolean,
    )

    internal fun unsupportedReason(h: JpegHeader): String? = when {
        h.sofMarker != 0xC0 && h.sofMarker != 0xC1 -> "JPEG lũy tiến hoặc mã hóa đặc biệt"
        h.precision != 8 -> "Độ sâu màu ${h.precision} bit"
        h.width == 0 || h.height == 0 -> "Thiếu kích thước"
        h.components.size != 1 && h.components.size != 3 -> "${h.components.size} kênh màu"
        h.scanComponents != h.components.size -> "Nhiều lượt quét"
        h.adobeTransform == 0 && h.components.size == 3 -> "JPEG mã màu RGB"
        h.components.any { it.h !in 1..4 || it.v !in 1..4 } -> "Tỉ lệ lấy mẫu sai"
        h.components.any { hMax(h) % it.h != 0 || vMax(h) % it.v != 0 } -> "Tỉ lệ lấy mẫu lẻ"
        h.components.any { h.quant[it.tq] == null } -> "Thiếu bảng lượng tử"
        h.components.any { h.dcTables[it.td] == null || h.acTables[it.ta] == null } -> "Thiếu bảng Huffman"
        else -> null
    }

    private fun hMax(h: JpegHeader) = h.components.maxOf { it.h }
    private fun vMax(h: JpegHeader) = h.components.maxOf { it.v }

    /**
     * @param app1Override thay thế đoạn EXIF (dùng để cập nhật ảnh thu nhỏ nhúng), null = giữ nguyên.
     * @param keepExtras false: bỏ gain map, ảnh phụ và siêu dữ liệu ngoài EXIF/ICC. Bắt buộc khi watermark dùng để CHE nội dung,
     *   vì ảnh phụ vẫn chứa hình thu nhỏ của phần bị che.
     * @throws UnsupportedJpegException khi ảnh phải đi đường xử lý dự phòng; [output] khi đó không dùng được.
     */
    fun stamp(
        input: File,
        output: File,
        overlay: Overlay,
        progress: Progress = Progress { true },
        app1Override: ((ByteArray) -> ByteArray)? = null,
        keepExtras: Boolean = true,
    ): Result {
        val srcSize = input.length()
        input.inputStream().use { ins ->
            val src = ByteSource(ins)
            val hd = JpegHeader.parse(src)
            unsupportedReason(hd)?.let { throw UnsupportedJpegException(it) }

            var oldMpf = -1L
            var newMpf = -1L
            var mpfLen = 0
            val oldEnd: Long
            val newEnd: Long
            val result: Result
            output.outputStream().use { fos ->
                val out = CountingOutput(fos)
                out.marker(0xD8)
                var oldPos = 2L
                for (s in hd.segments) {
                    val dataPosOld = oldPos + 4
                    oldPos = dataPosOld + s.data.size
                    if (s.marker == 0xC4) continue // bảng Huffman được ghi lại trước SOS
                    if (!keepExtras && isExtra(s.marker, s.data)) continue
                    var d = s.data
                    if (s.marker == 0xE1 && app1Override != null && isExif(d)) {
                        d = app1Override(d).also { require(it.size == d.size) }
                    }
                    out.marker(s.marker)
                    out.u16(d.size + 2)
                    if (s.marker == 0xE2 && d.size > 12 && String(d, 0, 4, Charsets.ISO_8859_1) == "MPF\u0000") {
                        oldMpf = dataPosOld + 4
                        newMpf = out.position + 4
                        mpfLen = d.size - 4
                    }
                    out.write(d)
                }
                val dc = Array(4) { i -> hd.dcTables[i]?.let { HuffmanTable.completed(it, HuffmanTable.DC_SYMBOLS) } }
                val ac = Array(4) { i -> hd.acTables[i]?.let { HuffmanTable.completed(it, HuffmanTable.AC_SYMBOLS) } }
                writeTables(out, dc, 0)
                writeTables(out, ac, 1)
                out.marker(0xDA)
                out.u16(hd.sosData.size + 2)
                out.write(hd.sosData)

                result = Scan(hd, src, out, dc, ac, overlay, progress, srcSize).run()
                oldEnd = src.position
                out.marker(0xD9)
                newEnd = out.position
                if (keepExtras) src.copyRemaining(out)
                out.flush()
            }
            var kept = false
            if (oldMpf >= 0) {
                RandomAccessFile(output, "rw").use {
                    kept = Mpf.patch(it, newMpf, mpfLen, newEnd, (newEnd - newMpf) - (oldEnd - oldMpf))
                }
            }
            return result.copy(gainMapKept = kept)
        }
    }

    private fun isExif(d: ByteArray) = d.size > 14 && String(d, 0, 4, Charsets.ISO_8859_1) == "Exif"

    private fun isExtra(marker: Int, d: ByteArray): Boolean = when (marker) {
        0xE1 -> !isExif(d)
        0xE2 -> !(d.size > 12 && String(d, 0, 11, Charsets.ISO_8859_1) == "ICC_PROFILE")
        in 0xE3..0xED, 0xEF, 0xFE -> true
        else -> false
    }

    internal fun writeTables(out: CountingOutput, tables: Array<HuffmanTable?>, cls: Int) {
        tables.forEachIndexed { i, t ->
            if (t == null) return@forEachIndexed
            out.marker(0xC4)
            out.u16(2 + 17 + t.symbols.size)
            out.write((cls shl 4) or i)
            t.counts.forEach(out::write)
            t.symbols.forEach(out::write)
        }
    }

    private class Scan(
        val hd: JpegHeader,
        src: ByteSource,
        val out: CountingOutput,
        val dcOut: Array<HuffmanTable?>,
        val acOut: Array<HuffmanTable?>,
        val overlay: Overlay,
        val progress: Progress,
        val srcSize: Long,
    ) {
        val reader = BitReader(src)
        val source = src
        val writer = BitWriter(out)
        val w = hd.width
        val hgt = hd.height
        val hMax = hMax(hd)
        val vMax = vMax(hd)
        // Quét một kênh không xen kẽ: MCU luôn là đúng một khối 8x8 bất kể hệ số lấy mẫu.
        val single = hd.components.size == 1
        val mcuW = if (single) 8 else 8 * hMax
        val mcuH = if (single) 8 else 8 * vMax
        val mcusX = (w + mcuW - 1) / mcuW
        val mcusY = (hgt + mcuH - 1) / mcuH
        val bandRows = (128 / mcuH).coerceAtLeast(1)
        val bandH = bandRows * mcuH
        val band by lazy(LazyThreadSafetyMode.NONE) { IntArray(w * bandH) }
        val touchedMcu = BooleanArray(mcusX)
        val coef = IntArray(64)
        val px = FloatArray(64)
        val inv = Array(4) { i -> hd.quant[i]?.let(Dct::inverseScale) }
        val fwd = Array(4) { i -> hd.quant[i]?.let(Dct::forwardScale) }
        var touched = 0L

        fun run(): Result {
            val comps = hd.components
            val predIn = IntArray(comps.size)
            val predOut = IntArray(comps.size)
            var bandTop = -1
            var bandActive = false
            var untilRestart = hd.restartInterval
            var rst = 0
            for (my in 0 until mcusY) {
                val y0 = my * mcuH
                if (my % bandRows == 0) {
                    if (!progress.update(source.position.toFloat() / srcSize.coerceAtLeast(1))) {
                        throw CancelledTranscodeException()
                    }
                    bandTop = y0
                    val rows = minOf(bandH, hgt - y0)
                    bandActive = overlay.intersects(y0, y0 + rows)
                    if (bandActive) overlay.render(y0, rows, w, band)
                }
                if (bandActive) markTouched(y0, bandTop)
                for (mx in 0 until mcusX) {
                    if (hd.restartInterval > 0) {
                        if (untilRestart == 0) {
                            val m = reader.finishSegment()
                            if (m != 0xD0 + rst) throw UnsupportedJpegException("Marker khởi động lại sai")
                            writer.align()
                            out.marker(m)
                            rst = (rst + 1) and 7
                            predIn.fill(0)
                            predOut.fill(0)
                            untilRestart = hd.restartInterval
                        }
                        untilRestart--
                    }
                    val mcuTouched = bandActive && touchedMcu[mx]
                    for (ci in comps.indices) {
                        val c = comps[ci]
                        val dcT = hd.dcTables[c.td]!!
                        val acT = hd.acTables[c.ta]!!
                        val bh = if (single) 1 else c.h
                        val bv = if (single) 1 else c.v
                        for (by in 0 until bv) for (bx in 0 until bh) {
                            var last = decode(predIn[ci], dcT, acT)
                            predIn[ci] = coef[0]
                            if (mcuTouched) {
                                val sx = if (single) 1 else hMax / c.h
                                val sy = if (single) 1 else vMax / c.v
                                last = blend(ci, c.tq, mx * mcuW + bx * 8 * sx, y0 + by * 8 * sy - bandTop, sx, sy, bandTop, last)
                            }
                            predOut[ci] = writer.block(coef, last, predOut[ci], dcOut[c.td]!!, acOut[c.ta]!!)
                            coef.fill(0, 0, last + 1)
                        }
                    }
                }
            }
            if (reader.finishSegment() != 0xD9) throw UnsupportedJpegException("Còn lượt quét khác sau ảnh chính")
            writer.align()
            progress.update(1f)
            val perMcu = if (single) 1 else comps.sumOf { it.h * it.v }
            return Result(w, hgt, mcusX.toLong() * mcusY * perMcu, touched, false)
        }

        fun markTouched(y0: Int, bandTop: Int) {
            touchedMcu.fill(false)
            for (y in y0 until minOf(y0 + mcuH, hgt)) {
                var i = (y - bandTop) * w
                for (x in 0 until w) if (band[i++] ushr 24 != 0) touchedMcu[x / mcuW] = true
            }
        }

        /** Giải mã một khối vào [coef] (zigzag); trả về chỉ số hệ số khác 0 cuối cùng. */
        fun decode(pred: Int, dcT: HuffmanTable, acT: HuffmanTable): Int {
            coef[0] = pred + reader.receiveExtend(reader.symbol(dcT) and 15)
            var last = 0
            var k = 1
            while (k < 64) {
                val rs = reader.symbol(acT)
                val s = rs and 15
                val r = rs shr 4
                if (s == 0) {
                    if (r != 15) break
                    k += 16
                } else {
                    k += r
                    if (k > 63) throw UnsupportedJpegException("Dữ liệu JPEG hỏng")
                    coef[k] = reader.receiveExtend(s)
                    last = k++
                }
            }
            return last
        }

        fun blend(ci: Int, tq: Int, px0: Int, by0: Int, sx: Int, sy: Int, bandTop: Int, lastIn: Int): Int {
            val maxRow = hgt - 1 - bandTop
            var any = false
            loop@ for (y in 0 until 8 * sy) {
                val row = minOf(by0 + y, maxRow) * w
                for (x in 0 until 8 * sx) if (band[row + minOf(px0 + x, w - 1)] ushr 24 != 0) { any = true; break@loop }
            }
            if (!any) return lastIn
            touched++
            val iq = inv[tq]!!
            px.fill(0f)
            for (k in 0..lastIn) { val n = Dct.ZIGZAG[k]; px[n] = coef[k] * iq[n] }
            Dct.inverse(px)
            val area = 1f / (sx * sy * 255)
            for (y in 0 until 8) for (x in 0 until 8) {
                var a = 0
                var ca = 0f
                for (yy in 0 until sy) {
                    val row = minOf(by0 + y * sy + yy, maxRow) * w
                    for (xx in 0 until sx) {
                        val p = band[row + minOf(px0 + x * sx + xx, w - 1)]
                        val pa = p ushr 24
                        if (pa == 0) continue
                        val r = p shr 16 and 255
                        val g = p shr 8 and 255
                        val b = p and 255
                        a += pa
                        ca += pa * when (ci) {
                            0 -> 0.299f * r + 0.587f * g + 0.114f * b - 128f
                            1 -> -0.168736f * r - 0.331264f * g + 0.5f * b
                            else -> 0.5f * r - 0.418688f * g - 0.081312f * b
                        }
                    }
                }
                val i = y * 8 + x
                px[i] = (px[i] * (1f - a * area) + ca * area).coerceIn(-128f, 127f)
            }
            Dct.forward(px)
            val fq = fwd[tq]!!
            var last = 0
            for (k in 0 until 64) {
                val n = Dct.ZIGZAG[k]
                val v = (px[n] * fq[n]).roundToInt().coerceIn(-1023, 1023)
                coef[k] = v
                if (v != 0) last = k
            }
            return last
        }
    }
}

/** Multi-Picture Format: cập nhật vị trí ảnh phụ (gain map Ultra HDR) sau khi ảnh chính đổi dung lượng. */
internal object Mpf {
    fun patch(f: RandomAccessFile, tiff: Long, len: Int, primaryEnd: Long, delta: Long): Boolean {
        val d = ByteArray(len)
        f.seek(tiff)
        f.readFully(d)
        val le = d[0] == 'I'.code.toByte()
        fun u(o: Int, n: Int): Long {
            var v = 0L
            for (i in 0 until n) v = (v shl 8) or (d[if (le) o + n - 1 - i else o + i].toLong() and 0xFF)
            return v
        }
        fun put32(o: Int, v: Long) {
            for (i in 0 until 4) d[if (le) o + i else o + 3 - i] = (v ushr (8 * i)).toByte()
        }
        val ifd = u(4, 4).toInt()
        if (ifd + 2 > len) return false
        var patched = false
        for (i in 0 until u(ifd, 2).toInt()) {
            val e = ifd + 2 + i * 12
            if (e + 12 > len) return false
            if (u(e, 2).toInt() != 0xB002) continue
            val n = u(e + 4, 4).toInt() / 16
            val o = u(e + 8, 4).toInt()
            if (o + n * 16 > len) return false
            for (k in 0 until n) {
                val p = o + k * 16
                val off = u(p + 8, 4)
                if (off == 0L) put32(p + 4, primaryEnd) else { put32(p + 8, off + delta); patched = true }
            }
        }
        f.seek(tiff)
        f.write(d)
        return patched
    }
}
