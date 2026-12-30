package vn.donha3d.app

import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import vn.donha3d.core.Prim
import vn.donha3d.core.TextWidth
import vn.donha3d.core.Vec2

/** Vẽ các nét của lõi lên Canvas Android: màn hình, ảnh xuất và PDF dùng chung đường này. */
object PrimPainter {
    private val face = Typeface.create("sans-serif", Typeface.BOLD)
    val measure: TextWidth = { s, size -> textPaint(size).measureText(s).toDouble() }

    private fun textPaint(size: Double) = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = face; textSize = size.toFloat(); textAlign = Paint.Align.CENTER
    }

    private fun path(pts: List<Vec2>, into: Path = Path()): Path {
        pts.forEachIndexed { i, p -> if (i == 0) into.moveTo(p.x.toFloat(), p.y.toFloat()) else into.lineTo(p.x.toFloat(), p.y.toFloat()) }
        into.close()
        return into
    }

    fun draw(c: Canvas, prims: List<Prim>) {
        val p = Paint(Paint.ANTI_ALIAS_FLAG)
        for (x in prims) when (x) {
            is Prim.Poly -> {
                val path = path(x.pts).apply { fillType = Path.FillType.EVEN_ODD }
                x.holes.forEach { path(it, path) }
                p.style = Paint.Style.FILL; p.color = x.fill
                c.drawPath(path, p)
            }
            is Prim.Line -> {
                p.style = Paint.Style.STROKE; p.color = x.color; p.strokeWidth = x.width.toFloat(); p.strokeCap = Paint.Cap.ROUND
                p.pathEffect = if (x.dashed) DashPathEffect(floatArrayOf(x.width.toFloat() * 4, x.width.toFloat() * 3), 0f) else null
                c.drawLine(x.a.x.toFloat(), x.a.y.toFloat(), x.b.x.toFloat(), x.b.y.toFloat(), p)
                p.pathEffect = null
                if (x.arrows) { arrow(c, p, x.a, x.b, x.width); if (!x.tipOnly) arrow(c, p, x.b, x.a, x.width) }
            }
            is Prim.Dot -> {
                p.style = Paint.Style.FILL; p.color = x.color
                c.drawCircle(x.c.x.toFloat(), x.c.y.toFloat(), x.r.toFloat(), p)
            }
            is Prim.Label -> {
                val l = (x.c.x - x.w / 2).toFloat(); val t = (x.c.y - x.h / 2).toFloat()
                p.style = Paint.Style.FILL; p.color = x.bg
                if (x.bg ushr 24 != 0) c.drawRoundRect(l, t, l + x.w.toFloat(), t + x.h.toFloat(), (x.size * 0.3).toFloat(), (x.size * 0.3).toFloat(), p)
                val tp = textPaint(x.size).apply { color = x.fg }
                c.drawText(x.text, x.c.x.toFloat(), x.c.y.toFloat() - (tp.ascent() + tp.descent()) / 2, tp)
            }
        }
    }

    private fun arrow(c: Canvas, p: Paint, from: Vec2, tip: Vec2, w: Double) {
        val d = tip - from
        if (d.length < w * 4) return
        val u = d * (1 / d.length); val n = Vec2(-u.y, u.x)
        p.style = Paint.Style.FILL
        c.drawPath(path(listOf(tip, tip - u * (w * 5) + n * (w * 1.9), tip - u * (w * 5) - n * (w * 1.9))), p)
    }
}
