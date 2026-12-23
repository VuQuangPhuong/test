package com.vtp.shotcamera.jpeg

import java.io.OutputStream
import kotlin.math.roundToInt

/**
 * Bộ mã hóa JPEG 4:4:4 theo dải cho nguồn không phải JPEG tuần tự (HEIC, PNG, JPEG lũy tiến…).
 * Nhận từng dải pixel nên ảnh 200MP không cần bitmap toàn khung.
 */
class JpegBandWriter(
    stream: OutputStream,
    private val width: Int,
    private val height: Int,
    quality: Int = 100,
    /** Các đoạn APPn (marker, dữ liệu) cần giữ, ví dụ hồ sơ màu ICC. */
    segments: List<Pair<Int, ByteArray>> = emptyList(),
) {
    private val out = CountingOutput(stream)
    private val writer = BitWriter(out)
    private val scales: Array<FloatArray>
    private val pred = IntArray(3)
    private val coef = IntArray(64)
    private val planes = Array(3) { FloatArray(64) }
    private var row = 0

    init {
        val qt = arrayOf(Quant.table(quality, false), Quant.table(quality, true))
        scales = Array(2) { Dct.forwardScale(qt[it]) }
        out.marker(0xD8)
        if (segments.none { it.first == 0xE1 }) {
            out.marker(0xE0); out.u16(16)
            out.write("JFIF\u0000".toByteArray()); out.write(byteArrayOf(1, 1, 0, 0, 1, 0, 1, 0, 0))
        }
        for ((m, d) in segments) { out.marker(m); out.u16(d.size + 2); out.write(d) }
        qt.forEachIndexed { i, q -> out.marker(0xDB); out.u16(67); out.write(i); q.forEach(out::write) }
        out.marker(0xC0); out.u16(17); out.write(8); out.u16(height); out.u16(width); out.write(3)
        for (c in 1..3) { out.write(c); out.write(0x11); out.write(if (c == 1) 0 else 1) }
        JpegStamper.writeTables(out, arrayOf(HuffmanTable.STD_DC_LUMA, HuffmanTable.STD_DC_CHROMA), 0)
        JpegStamper.writeTables(out, arrayOf(HuffmanTable.STD_AC_LUMA, HuffmanTable.STD_AC_CHROMA), 1)
        out.marker(0xDA); out.u16(12); out.write(3)
        for (c in 1..3) { out.write(c); out.write(if (c == 1) 0x00 else 0x11) }
        out.write(0); out.write(63); out.write(0)
    }

    /** [rows] phải chia hết cho 8, trừ dải cuối cùng. Alpha bị bỏ qua. */
    fun writeBand(argb: IntArray, rows: Int) {
        require(rows % 8 == 0 || row + rows == height) { "Dải phải là bội số của 8" }
        for (y0 in 0 until rows step 8) for (x0 in 0 until width step 8) {
            for (y in 0 until 8) {
                val line = minOf(y0 + y, rows - 1) * width
                for (x in 0 until 8) {
                    val p = argb[line + minOf(x0 + x, width - 1)]
                    val r = p shr 16 and 255
                    val g = p shr 8 and 255
                    val b = p and 255
                    val i = y * 8 + x
                    planes[0][i] = 0.299f * r + 0.587f * g + 0.114f * b - 128f
                    planes[1][i] = -0.168736f * r - 0.331264f * g + 0.5f * b
                    planes[2][i] = 0.5f * r - 0.418688f * g - 0.081312f * b
                }
            }
            for (c in 0..2) {
                val d = planes[c]
                Dct.forward(d)
                val s = scales[if (c == 0) 0 else 1]
                var last = 0
                for (k in 0 until 64) {
                    val n = Dct.ZIGZAG[k]
                    val v = (d[n] * s[n]).roundToInt().coerceIn(-1023, 1023)
                    coef[k] = v
                    if (v != 0) last = k
                }
                pred[c] = writer.block(
                    coef, last, pred[c],
                    if (c == 0) HuffmanTable.STD_DC_LUMA else HuffmanTable.STD_DC_CHROMA,
                    if (c == 0) HuffmanTable.STD_AC_LUMA else HuffmanTable.STD_AC_CHROMA,
                )
            }
        }
        row += rows
    }

    fun finish() {
        check(row == height) { "Thiếu dòng ảnh: $row/$height" }
        writer.align()
        out.marker(0xD9)
        out.flush()
    }
}
