package com.vtp.shotcamera.jpeg

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sqrt

/** DCT 8x8 dấu phẩy động theo thuật toán AAN; hệ số tỉ lệ được gộp vào bảng lượng tử. */
internal object Dct {
    val ZIGZAG = intArrayOf(
        0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5,
        12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
        35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51,
        58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
    )

    private val AAN = DoubleArray(8) { if (it == 0) 1.0 else cos(it * PI / 16) * sqrt(2.0) }

    /** Nhân với hệ số đã lượng tử (chỉ số tự nhiên) trước khi gọi [inverse]. */
    fun inverseScale(quantZigzag: IntArray) = FloatArray(64).also { t ->
        for (k in 0 until 64) {
            val n = ZIGZAG[k]
            t[n] = (quantZigzag[k] * AAN[n shr 3] * AAN[n and 7] / 8.0).toFloat()
        }
    }

    /** Nhân với đầu ra của [forward] để có hệ số đã lượng tử (chưa làm tròn). */
    fun forwardScale(quantZigzag: IntArray) = FloatArray(64).also { t ->
        for (k in 0 until 64) {
            val n = ZIGZAG[k]
            t[n] = (1.0 / (quantZigzag[k] * AAN[n shr 3] * AAN[n and 7] * 8.0)).toFloat()
        }
    }

    fun inverse(d: FloatArray) {
        for (c in 0 until 8) inverse1d(d, c, 8)
        for (r in 0 until 8) inverse1d(d, r * 8, 1)
    }

    fun forward(d: FloatArray) {
        for (r in 0 until 8) forward1d(d, r * 8, 1)
        for (c in 0 until 8) forward1d(d, c, 8)
    }

    private fun inverse1d(d: FloatArray, o: Int, s: Int) {
        val i0 = d[o]; val i2 = d[o + 2 * s]; val i4 = d[o + 4 * s]; val i6 = d[o + 6 * s]
        val t10 = i0 + i4
        val t11 = i0 - i4
        val t13 = i2 + i6
        val t12 = (i2 - i6) * 1.414213562f - t13
        val e0 = t10 + t13
        val e3 = t10 - t13
        val e1 = t11 + t12
        val e2 = t11 - t12

        val i1 = d[o + s]; val i3 = d[o + 3 * s]; val i5 = d[o + 5 * s]; val i7 = d[o + 7 * s]
        val z13 = i5 + i3
        val z10 = i5 - i3
        val z11 = i1 + i7
        val z12 = i1 - i7
        val o7 = z11 + z13
        val m11 = (z11 - z13) * 1.414213562f
        val z5 = (z10 + z12) * 1.847759065f
        val m10 = z5 - z12 * 1.082392200f
        val m12 = z5 - z10 * 2.613125930f
        val o6 = m12 - o7
        val o5 = m11 - o6
        val o4 = m10 - o5

        d[o] = e0 + o7
        d[o + 7 * s] = e0 - o7
        d[o + s] = e1 + o6
        d[o + 6 * s] = e1 - o6
        d[o + 2 * s] = e2 + o5
        d[o + 5 * s] = e2 - o5
        d[o + 3 * s] = e3 + o4
        d[o + 4 * s] = e3 - o4
    }

    private fun forward1d(d: FloatArray, o: Int, s: Int) {
        val t0 = d[o] + d[o + 7 * s]
        val t7 = d[o] - d[o + 7 * s]
        val t1 = d[o + s] + d[o + 6 * s]
        val t6 = d[o + s] - d[o + 6 * s]
        val t2 = d[o + 2 * s] + d[o + 5 * s]
        val t5 = d[o + 2 * s] - d[o + 5 * s]
        val t3 = d[o + 3 * s] + d[o + 4 * s]
        val t4 = d[o + 3 * s] - d[o + 4 * s]

        val t10 = t0 + t3
        val t13 = t0 - t3
        val t11 = t1 + t2
        val t12 = t1 - t2
        d[o] = t10 + t11
        d[o + 4 * s] = t10 - t11
        val z1 = (t12 + t13) * 0.707106781f
        d[o + 2 * s] = t13 + z1
        d[o + 6 * s] = t13 - z1

        val u10 = t4 + t5
        val u11 = t5 + t6
        val u12 = t6 + t7
        val z5 = (u10 - u12) * 0.382683433f
        val z2 = 0.541196100f * u10 + z5
        val z4 = 1.306562965f * u12 + z5
        val z3 = u11 * 0.707106781f
        val z11 = t7 + z3
        val z13 = t7 - z3
        d[o + 5 * s] = z13 + z2
        d[o + 3 * s] = z13 - z2
        d[o + s] = z11 + z4
        d[o + 7 * s] = z11 - z4
    }
}
