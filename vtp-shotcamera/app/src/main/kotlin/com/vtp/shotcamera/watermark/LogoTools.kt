package com.vtp.shotcamera.watermark

import android.graphics.Bitmap
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** Xóa nền logo ngay trên máy: nền đơn sắc hoặc gần đơn sắc, giữ mép mịn. */
object LogoTools {
    data class Options(
        /** 0..100: màu lệch bao nhiêu vẫn tính là nền. */
        val tolerance: Int = 18,
        /** false: chỉ xóa nền nối với mép ảnh. true: xóa cả lỗ kín bên trong chữ. */
        val everywhere: Boolean = false,
        /** Màu nền do người dùng chạm chọn; null = tự lấy từ viền ảnh. */
        val background: Int? = null,
        val trim: Boolean = true,
        /** Viền trắng quanh logo, 0 = không viền; đơn vị phần nghìn cạnh dài. */
        val outline: Int = 0,
    )

    /** Màu phổ biến nhất trên bốn cạnh ảnh; null nếu viền vốn đã trong suốt. */
    fun detectBackground(px: IntArray, w: Int, h: Int): Int? {
        val bins = HashMap<Int, IntArray>()
        var transparent = 0
        var n = 0
        fun add(p: Int) {
            n++
            if (p ushr 24 < 128) { transparent++; return }
            val a = bins.getOrPut((p shr 20 and 15 shl 8) or (p shr 12 and 15 shl 4) or (p shr 4 and 15)) { IntArray(4) }
            a[0]++; a[1] += p shr 16 and 255; a[2] += p shr 8 and 255; a[3] += p and 255
        }
        for (x in 0 until w) { add(px[x]); add(px[(h - 1) * w + x]) }
        for (y in 0 until h) { add(px[y * w]); add(px[y * w + w - 1]) }
        if (transparent * 2 > n) return null
        val b = bins.values.maxByOrNull { it[0] } ?: return null
        return (255 shl 24) or (b[1] / b[0] shl 16) or (b[2] / b[0] shl 8) or (b[3] / b[0])
    }

    private fun distance(p: Int, r: Int, g: Int, b: Int): Int =
        max(abs((p shr 16 and 255) - r), max(abs((p shr 8 and 255) - g), abs((p and 255) - b)))

    fun removeBackground(src: IntArray, w: Int, h: Int, o: Options): IntArray {
        val bg = o.background ?: detectBackground(src, w, h) ?: return src.copyOf()
        val br = bg shr 16 and 255
        val bgG = bg shr 8 and 255
        val bb = bg and 255
        val lo = o.tolerance * 255 / 100
        val hi = lo + max(24, lo / 2 + 24)
        val out = src.copyOf()
        // 1. Đánh dấu nền chắc chắn
        val mark = ByteArray(w * h)
        if (o.everywhere) {
            for (i in src.indices) if (distance(src[i], br, bgG, bb) <= lo) mark[i] = 1
        } else {
            val queue = IntArray(w * h)
            var head = 0
            var tail = 0
            fun push(i: Int) { if (mark[i].toInt() == 0 && (src[i] ushr 24 < 8 || distance(src[i], br, bgG, bb) <= lo)) { mark[i] = 1; queue[tail++] = i } }
            for (x in 0 until w) { push(x); push((h - 1) * w + x) }
            for (y in 0 until h) { push(y * w); push(y * w + w - 1) }
            while (head < tail) {
                val i = queue[head++]
                val x = i % w
                if (x > 0) push(i - 1)
                if (x < w - 1) push(i + 1)
                if (i >= w) push(i - w)
                if (i < w * (h - 1)) push(i + w)
            }
        }
        // 2. Nền → trong suốt; pixel mép (cách nền ≤ 2px) được tách màu để không còn quầng
        for (i in src.indices) {
            if (mark[i].toInt() == 1) { out[i] = 0; continue }
            val d = distance(src[i], br, bgG, bb)
            if (d >= hi) continue
            val x = i % w
            val y = i / w
            var near = false
            loop@ for (yy in max(0, y - 2)..min(h - 1, y + 2)) for (xx in max(0, x - 2)..min(w - 1, x + 2)) {
                if (mark[yy * w + xx].toInt() == 1) { near = true; break@loop }
            }
            if (!near) continue
            val a = ((d - lo).toFloat() / (hi - lo)).coerceIn(0.02f, 1f)
            fun un(c: Int, b: Int) = ((c - b * (1 - a)) / a).toInt().coerceIn(0, 255)
            val alpha = ((src[i] ushr 24) * a).toInt()
            out[i] = (alpha shl 24) or (un(src[i] shr 16 and 255, br) shl 16) or (un(src[i] shr 8 and 255, bgG) shl 8) or un(src[i] and 255, bb)
        }
        return out
    }

    fun process(src: Bitmap, o: Options, removeBg: Boolean): Bitmap {
        val w = src.width
        val h = src.height
        var px = IntArray(w * h).also { src.getPixels(it, 0, w, 0, 0, w, h) }
        if (removeBg) px = removeBackground(px, w, h, o)
        var l = 0; var t = 0; var r = w; var b = h
        if (o.trim) {
            l = w; t = h; r = 0; b = 0
            for (y in 0 until h) for (x in 0 until w) if (px[y * w + x] ushr 24 > 12) {
                if (x < l) l = x
                if (x >= r) r = x + 1
                if (y < t) t = y
                if (y >= b) b = y + 1
            }
            if (r <= l || b <= t) { l = 0; t = 0; r = w; b = h }
        }
        val cut = Bitmap.createBitmap(px, t * w + l, w, r - l, b - t, Bitmap.Config.ARGB_8888)
        if (o.outline <= 0) return cut
        val s = max(1f, max(cut.width, cut.height) * o.outline / 1000f)
        val m = kotlin.math.ceil(s).toInt() + 1
        val out = Bitmap.createBitmap(cut.width + 2 * m, cut.height + 2 * m, Bitmap.Config.ARGB_8888)
        val c = android.graphics.Canvas(out)
        val white = android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG).apply {
            colorFilter = android.graphics.PorterDuffColorFilter(-1, android.graphics.PorterDuff.Mode.SRC_IN)
        }
        for (k in 0 until 48) {
            val a = k * Math.PI / 24
            c.drawBitmap(cut, m + (s * Math.cos(a)).toFloat(), m + (s * Math.sin(a)).toFloat(), white)
        }
        c.drawBitmap(cut, m.toFloat(), m.toFloat(), null)
        return out
    }
}
