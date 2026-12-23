package com.vtp.shotcamera.watermark

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.text.Layout as TextLayout
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.StaticLayout
import android.text.TextPaint
import android.text.style.ForegroundColorSpan
import androidx.core.content.res.ResourcesCompat
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import com.vtp.shotcamera.R
import com.vtp.shotcamera.jpeg.Overlay
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.max
import kotlin.math.min

/** Watermark đã dàn trang cho một khung ảnh; tọa độ theo chiều ảnh đang XEM (đã xoay đúng). */
class WatermarkScene(val width: Int, val height: Int, val panel: RectF?, val logos: List<RectF>, private val ops: List<Op>) {
    class Op(val bounds: RectF, val draw: (Canvas) -> Unit)

    val bounds: List<RectF> get() = ops.map { it.bounds }

    fun draw(c: Canvas) = ops.forEach { it.draw(c) }
}

@Singleton
class WatermarkRenderer @Inject constructor(@param:ApplicationContext private val context: Context) {
    private val fonts = HashMap<Int, Typeface>()
    private val images = object : LinkedHashMap<String, Bitmap>(8, 0.75f, true) {
        override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Bitmap>) = size > 8
    }

    private fun font(id: Int) = synchronized(fonts) { fonts.getOrPut(id) { ResourcesCompat.getFont(context, id)!! } }

    fun image(path: String): Bitmap? = synchronized(images) {
        images[path] ?: File(path).takeIf { it.exists() }
            ?.let { BitmapFactory.decodeFile(it.path) }?.also { images[path] = it }
    }

    fun logoPath(file: String) = File(File(context.filesDir, "logos"), file).path

    private fun expand(s: String, v: WatermarkValues): String {
        if ('{' !in s) return s
        return Regex("\\{(\\w+)\\}").replace(s) { m ->
            FieldKey.entries.firstOrNull { it.name == m.groupValues[1] }?.let { v.fields[it] }.orEmpty()
        }.trim()
    }

    fun layout(cfg: WatermarkConfig, v: WatermarkValues, width: Int, height: Int): WatermarkScene {
        val short = min(width, height).toFloat()
        val u = short / 1000f * cfg.scale
        val margin = short * 0.028f
        val ops = ArrayList<WatermarkScene.Op>()
        // Chú thích nằm dưới watermark để không che mất giờ và vị trí
        cfg.marks.mapNotNullTo(ops) { markOp(it, width, height) }

        val bodyFont: Typeface
        val boldFont: Typeface
        val clockFont: Typeface
        when (cfg.font) {
            FontChoice.CONDENSED -> { bodyFont = font(R.font.robotocondensed_medium); boldFont = font(R.font.robotocondensed_bold); clockFont = font(R.font.barlowcondensed_semibold) }
            FontChoice.NARROW -> { bodyFont = font(R.font.barlowcondensed_semibold); boldFont = bodyFont; clockFont = bodyFont }
            FontChoice.WIDE -> { bodyFont = font(R.font.bevietnam_regular); boldFont = font(R.font.bevietnam_semibold); clockFont = boldFont }
        }
        fun paint(size: Float, color: Long, face: Typeface = bodyFont, effects: Boolean = true) = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
            textSize = size * u
            typeface = face
            this.color = color.toInt()
            if (effects && cfg.shadow) setShadowLayer(3.2f * u, 0f, 1.6f * u, 0xB0000000.toInt())
        }

        val maxW = (width * cfg.maxWidth).coerceAtMost(width - 2 * margin)
        val pad = if (cfg.bgAlpha > 0f || cfg.layout == Layout.CARD) 20f * u else 0f
        val innerMax = maxW - 2 * pad

        // --- Khối nội dung: mỗi khối biết kích thước và cách vẽ tại (x, y) ---
        class Block(val w: Float, val h: Float, val gap: Float, val full: Boolean = false, val draw: (Canvas, Float, Float, Float) -> Unit)
        val blocks = ArrayList<Block>()

        fun drawText(c: Canvas, l: StaticLayout, x: Float, y: Float) {
            c.save(); c.translate(x, y)
            if (cfg.outline) {
                val p = l.paint
                val color = p.color
                p.style = Paint.Style.STROKE; p.strokeWidth = p.textSize * 0.11f; p.strokeJoin = Paint.Join.ROUND
                p.color = 0xE6000000.toInt()
                // Span màu sẽ ghi đè nét viền nên viền được vẽ từ chuỗi thuần
                StaticLayout.Builder.obtain(l.text.toString(), 0, l.text.length, p, l.width).setIncludePad(false)
                    .setLineSpacing(l.spacingAdd, l.spacingMultiplier).setAlignment(l.alignment).build().draw(c)
                p.style = Paint.Style.FILL; p.color = color
            }
            l.draw(c)
            c.restore()
        }

        fun text(t: CharSequence, p: TextPaint, gap: Float, wrap: Float = innerMax) {
            if (t.isBlank()) return
            val want = min(wrap, TextLayout.getDesiredWidth(t, p) + 2f)
            val l = StaticLayout.Builder.obtain(t, 0, t.length, p, max(1, kotlin.math.ceil(want).toInt()))
                .setIncludePad(false).setLineSpacing(0f, cfg.lineSpacing)
                .setAlignment(when (cfg.align) { 1 -> TextLayout.Alignment.ALIGN_CENTER; 2 -> TextLayout.Alignment.ALIGN_OPPOSITE; else -> TextLayout.Alignment.ALIGN_NORMAL })
                .build()
            blocks += Block(l.width.toFloat(), l.height.toFloat(), gap * u) { c, x, y, _ -> drawText(c, l, x, y) }
        }

        val clockText = if (cfg.showTime) v.time + (if (cfg.showSeconds) v.seconds else "") else ""

        fun clockRow(size: Float) {
            val dateLines = listOfNotNull(
                v.date.takeIf { cfg.showDate && it.isNotBlank() },
                v.weekday.takeIf { cfg.showWeekday && it.isNotBlank() },
            )
            if (clockText.isBlank() && dateLines.isEmpty()) {
                if (v.timeNote.isNotBlank()) text(v.timeNote, paint(30f, cfg.highlightColor), 0f)
                return
            }
            var s = size
            var cp = paint(s, cfg.textColor, clockFont)
            var dp = paint(s * 0.30f, cfg.textColor)
            var tw: Float
            var dw: Float
            var sp: Float
            while (true) {
                tw = if (clockText.isBlank()) 0f else cp.measureText(clockText)
                dw = dateLines.maxOfOrNull { dp.measureText(it) } ?: 0f
                sp = if (tw > 0 && dw > 0) s * 0.17f * u else 0f
                if (tw + dw + 2 * sp + 4 * u <= innerMax || s < 30f) break
                s *= 0.94f
                cp = paint(s, cfg.textColor, clockFont); dp = paint(s * 0.30f, cfg.textColor)
            }
            val capH = Paint.FontMetrics().let { android.graphics.Rect().also { r -> cp.getTextBounds("0", 0, 1, r) }.height().toFloat() }
            val h = capH * 1.12f
            val bar = 4.6f * u
            val barAt = tw + sp
            val textAt = if (tw > 0 && dw > 0) barAt + bar + sp else tw
            blocks += Block(textAt + dw, h, 14f * u) { c, x, y, _ ->
                if (tw > 0) {
                    if (cfg.outline) {
                        cp.style = Paint.Style.STROKE; cp.strokeWidth = cp.textSize * 0.05f; val k = cp.color; cp.color = 0xE6000000.toInt()
                        c.drawText(clockText, x, y + capH * 1.06f, cp); cp.style = Paint.Style.FILL; cp.color = k
                    }
                    c.drawText(clockText, x, y + capH * 1.06f, cp)
                }
                if (tw > 0 && dw > 0) {
                    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = (if (cfg.layout == Layout.CARD) cfg.textColor else cfg.accentColor).toInt() }
                    c.drawRoundRect(x + barAt, y, x + barAt + bar, y + h, bar / 2, bar / 2, p)
                }
                val fm = dp.fontMetrics
                val lh = fm.descent - fm.ascent
                val total = lh * dateLines.size
                val step = if (dateLines.size > 1) max(lh, (h - lh) / (dateLines.size - 1)) else lh
                var by = if (dateLines.size > 1) y + (h - (step + lh)) / 2 - fm.ascent else y + (h - total) / 2 - fm.ascent
                for (d in dateLines) { c.drawText(d, x + textAt, by, dp); by += step }
            }
            if (v.timeNote.isNotBlank()) text(v.timeNote, paint(24f, cfg.highlightColor), 0f)
        }

        fun fieldLines(size: Float) {
            for (f in cfg.fields) {
                if (!f.on) continue
                val value = if (f.key == FieldKey.CUSTOM) f.value else v.fields[f.key].orEmpty()
                if (value.isBlank()) continue
                val label = f.label.ifBlank { f.key.label }
                val b = SpannableStringBuilder()
                if (f.showLabel && label.isNotBlank()) b.append(label).append(": ")
                val from = b.length
                b.append(value)
                if (f.highlight) b.setSpan(ForegroundColorSpan(cfg.highlightColor.toInt()), from, b.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                text(b, paint(size, cfg.textColor), 5f)
            }
        }

        val head = expand(cfg.heading, v)
        val sub = expand(cfg.subheading, v)
        when (cfg.layout) {
            Layout.CLOCK -> {
                if (head.isNotBlank()) text(head.uppercase(), paint(37f, cfg.textColor, boldFont), 2f)
                if (sub.isNotBlank()) text(sub.uppercase(), paint(25f, cfg.highlightColor), 12f)
                clockRow(122f)
                fieldLines(33f)
            }
            Layout.CARD -> {
                if (head.isNotBlank()) {
                    val hp = paint(35f, 0xFFFFFFFF, boldFont, effects = false)
                    val l = StaticLayout.Builder.obtain(head.uppercase(), 0, head.length, hp, max(1, min(innerMax, TextLayout.getDesiredWidth(head.uppercase(), hp) + 2f).toInt()))
                        .setIncludePad(false).build()
                    val vp = 11f * u
                    blocks += Block(l.width.toFloat(), l.height + 2 * vp, 14f * u, full = true) { c, x, y, w ->
                        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = cfg.accentColor.toInt() }
                        c.drawRect(x - pad, y - pad, x + w + pad, y - pad + l.height + 2 * vp, p)
                        c.save(); c.translate(x, y - pad + vp); l.draw(c); c.restore()
                    }
                }
                clockRow(84f)
                fieldLines(31f)
            }
            Layout.LINE -> {
                val line = listOf(v.date.takeIf { cfg.showDate }, clockText, v.weekday.takeIf { cfg.showWeekday })
                    .filterNot { it.isNullOrBlank() }.joinToString("  ")
                text(line.ifBlank { v.timeNote }, paint(42f, cfg.textColor, boldFont), 4f)
                fieldLines(30f)
            }
            Layout.BADGE -> {
                val bp = paint(42f, 0xFF101114, boldFont, effects = false)
                val tp = paint(62f, 0xFF0B3B8C, clockFont, effects = false)
                val label = head.uppercase()
                val m = 13f * u
                val lw = if (label.isBlank()) 0f else bp.measureText(label) + 2 * m
                val tw = if (clockText.isBlank()) 0f else tp.measureText(clockText) + 2 * m
                val h = 70f * u
                if (lw + tw > 0) blocks += Block(lw + tw, h, 14f * u) { c, x, y, _ ->
                    val p = Paint(Paint.ANTI_ALIAS_FLAG)
                    val r = 9f * u
                    p.color = Color.WHITE
                    c.drawRoundRect(x, y, x + lw + tw, y + h, r, r, p)
                    if (lw > 0) {
                        p.color = cfg.accentColor.toInt()
                        val i = 4f * u
                        c.drawRoundRect(x + i, y + i, x + lw - (if (tw > 0) 0f else i), y + h - i, r * 0.7f, r * 0.7f, p)
                        c.drawText(label, x + m, y + h / 2 - (bp.ascent() + bp.descent()) / 2, bp)
                    }
                    if (tw > 0) c.drawText(clockText, x + lw + m, y + h / 2 - (tp.ascent() + tp.descent()) / 2, tp)
                }
                val d = listOf(v.date.takeIf { cfg.showDate }, v.weekday.takeIf { cfg.showWeekday }).filterNot { it.isNullOrBlank() }.joinToString(" · ")
                text(d.ifBlank { v.timeNote }, paint(33f, cfg.textColor), 5f)
                fieldLines(33f)
            }
        }

        // --- Ảnh phụ: bản đồ, QR nằm bên phải khối chữ ---
        var panel: RectF? = null
        val side = ArrayList<Bitmap>()
        if (cfg.showMap && v.mapFile.isNotBlank()) image(v.mapFile)?.let(side::add)
        if (cfg.showQr && v.qr.isNotBlank()) side += qr(v.qr)
        if (blocks.isNotEmpty() || side.isNotEmpty()) {
            val bw = blocks.maxOfOrNull { it.w } ?: 0f
            val bh = blocks.sumOf { (it.h + it.gap).toDouble() }.toFloat() - (blocks.lastOrNull()?.gap ?: 0f)
            val w = bw + 2 * pad
            val h = bh + 2 * pad
            val left = margin + (width - 2 * margin - w) * cfg.x
            val top = margin + (height - 2 * margin - h) * cfg.y
            val r = RectF(left, top, left + w, top + h)
            if (blocks.isNotEmpty()) {
                panel = r
                val slop = 10f * u
                ops += WatermarkScene.Op(RectF(r).apply { inset(-slop, -slop) }) { c ->
                    c.save()
                    val rad = cfg.corner * u
                    if (cfg.bgAlpha > 0f) {
                        val path = android.graphics.Path().apply { addRoundRect(r, rad, rad, android.graphics.Path.Direction.CW) }
                        c.clipPath(path)
                        c.drawRect(r, Paint().apply { color = cfg.bgColor.toInt(); alpha = (cfg.bgAlpha * 255).toInt() })
                    }
                    var y = top + pad
                    for (b in blocks) {
                        val x = left + pad + when (cfg.align) { 1 -> (bw - b.w) / 2; 2 -> bw - b.w; else -> 0f }
                        b.draw(c, if (b.full) left + pad else x, y, bw)
                        y += b.h + b.gap
                    }
                    c.restore()
                }
            }
            // Xếp về phía còn trống, đáy thẳng hàng với khối chữ
            val s = 190f * u
            val toRight = cfg.x <= 0.5f
            var sx = if (toRight) width - margin - s else margin
            for (b in side) {
                val sy = (r.bottom - s).coerceIn(margin, max(margin, height - margin - s))
                val d = RectF(sx, sy, sx + s, sy + s)
                ops += WatermarkScene.Op(d) { c -> c.drawBitmap(b, null, d, Paint(Paint.FILTER_BITMAP_FLAG)) }
                sx += if (toRight) -(s + 12f * u) else s + 12f * u
            }
        }

        val logoRects = cfg.logos.map { l ->
            val b = image(logoPath(l.file)) ?: return@map RectF()
            val lw = short * l.size
            val lh = lw * b.height / b.width
            val lx = margin + (width - 2 * margin - lw) * l.x
            val ly = margin + (height - 2 * margin - lh) * l.y
            val d = RectF(lx, ly, lx + lw, ly + lh)
            ops += WatermarkScene.Op(d) { c ->
                c.drawBitmap(b, null, d, Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG).apply { alpha = (l.alpha * 255).toInt() })
            }
            d
        }
        return WatermarkScene(width, height, panel, logoRects, ops)
    }

    private fun markOp(m: Mark, w: Int, h: Int): WatermarkScene.Op? {
        val short = min(w, h).toFloat()
        val sw = short / 1000f * m.width
        val x = m.pts.filterIndexed { i, _ -> i % 2 == 0 }.map { it * w }
        val y = m.pts.filterIndexed { i, _ -> i % 2 == 1 }.map { it * h }
        if (x.isEmpty() || x.size != y.size) return null
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = m.color.toInt(); strokeWidth = sw; style = Paint.Style.STROKE
            strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND
        }
        val box = RectF(x.min(), y.min(), x.max(), y.max())
        fun op(grow: Float, draw: (Canvas) -> Unit) = WatermarkScene.Op(RectF(box).apply { inset(-grow, -grow) }, draw)
        return when (m.kind) {
            MarkKind.RECT -> op(sw) { it.drawRect(box, p) }
            MarkKind.OVAL -> op(sw) { it.drawOval(box, p) }
            // Che đặc hoàn toàn: làm mờ có thể khôi phục được, tô kín thì không
            MarkKind.COVER -> { p.style = Paint.Style.FILL; p.color = Color.BLACK; op(0f) { it.drawRect(box, p) } }
            MarkKind.PEN -> {
                val path = android.graphics.Path().apply { moveTo(x[0], y[0]); for (i in 1 until x.size) lineTo(x[i], y[i]) }
                op(sw) { it.drawPath(path, p) }
            }
            MarkKind.ARROW -> {
                val dx = x.last() - x[0]
                val dy = y.last() - y[0]
                val len = kotlin.math.hypot(dx, dy)
                if (len < 1f) return null
                val head = min(sw * 5f, len * 0.6f)
                val ux = dx / len
                val uy = dy / len
                val bx = x.last() - ux * head
                val by = y.last() - uy * head
                val tip = android.graphics.Path().apply {
                    moveTo(x.last(), y.last()); lineTo(bx - uy * head * 0.5f, by + ux * head * 0.5f); lineTo(bx + uy * head * 0.5f, by - ux * head * 0.5f); close()
                }
                op(head) { c ->
                    c.drawLine(x[0], y[0], bx + ux * head * 0.2f, by + uy * head * 0.2f, p)
                    c.drawPath(tip, Paint(p).apply { style = Paint.Style.FILL })
                }
            }
            MarkKind.TEXT -> {
                if (m.text.isBlank()) return null
                val tp = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textSize = sw * 6f; typeface = font(R.font.robotocondensed_bold); color = m.color.toInt() }
                val wide = min(TextLayout.getDesiredWidth(m.text, tp) + 2f, w * 0.9f)
                val l = StaticLayout.Builder.obtain(m.text, 0, m.text.length, tp, max(1, kotlin.math.ceil(wide).toInt())).setIncludePad(false).build()
                val pad = tp.textSize * 0.28f
                val left = x[0].coerceIn(0f, max(0f, w - l.width - 2 * pad))
                val top = y[0].coerceIn(0f, max(0f, h - l.height - 2 * pad))
                val r = RectF(left, top, left + l.width + 2 * pad, top + l.height + 2 * pad)
                // Nền tương phản với màu chữ để đọc được trên mọi cảnh
                val bg = if (Color.luminance(m.color.toInt()) > 0.4f) 0xCC000000.toInt() else 0xE6FFFFFF.toInt()
                WatermarkScene.Op(r) { c ->
                    c.drawRoundRect(r, pad, pad, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = bg })
                    c.save(); c.translate(left + pad, top + pad); l.draw(c); c.restore()
                }
            }
        }
    }

    companion object {
        fun qr(text: String): Bitmap {
            val m = QRCodeWriter().encode(
                text, BarcodeFormat.QR_CODE, 0, 0,
                mapOf(EncodeHintType.MARGIN to 2, EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M, EncodeHintType.CHARACTER_SET to "UTF-8"),
            )
            // Phóng nguyên lần để cạnh ô vuông luôn sắc
            val k = max(1, 640 / m.width)
            val px = IntArray(m.width * k * m.height * k) { i ->
                if (m.get(i % (m.width * k) / k, i / (m.width * k) / k)) Color.BLACK else Color.WHITE
            }
            return Bitmap.createBitmap(px, m.width * k, m.height * k, Bitmap.Config.ARGB_8888)
        }
    }
}

/** Biến đổi từ pixel đã lưu sang chiều xem theo giá trị EXIF Orientation 1..8. */
fun storedToUpright(orientation: Int, w: Int, h: Int): Matrix = Matrix().apply {
    when (orientation) {
        2 -> { setScale(-1f, 1f); postTranslate(w.toFloat(), 0f) }
        3 -> { setRotate(180f); postTranslate(w.toFloat(), h.toFloat()) }
        4 -> { setScale(1f, -1f); postTranslate(0f, h.toFloat()) }
        5 -> { setRotate(90f); postScale(-1f, 1f) }
        6 -> { setRotate(90f); postTranslate(h.toFloat(), 0f) }
        7 -> { setRotate(-90f); postScale(-1f, 1f); postTranslate(h.toFloat(), w.toFloat()) }
        8 -> { setRotate(-90f); postTranslate(0f, w.toFloat()) }
    }
}

/** Cầu nối từ [WatermarkScene] sang bộ đóng dấu theo dải: chỉ cấp phát một bitmap cao bằng một dải. */
class SceneOverlay(private val scene: WatermarkScene, orientation: Int, storedW: Int, storedH: Int) : Overlay, AutoCloseable {
    private val toStored = Matrix().also { check(storedToUpright(orientation, storedW, storedH).invert(it)) }
    private val rows = scene.bounds.map { r -> RectF(r).also { toStored.mapRect(it) } }
    private var band: Bitmap? = null

    override fun intersects(y0: Int, y1: Int) = rows.any { it.top < y1 && it.bottom > y0 }

    override fun render(y0: Int, h: Int, width: Int, out: IntArray) {
        val b = band?.takeIf { it.width == width && it.height >= h }
            ?: Bitmap.createBitmap(width, h, Bitmap.Config.ARGB_8888).also { band?.recycle(); band = it }
        b.eraseColor(0)
        val c = Canvas(b)
        c.translate(0f, -y0.toFloat())
        c.concat(toStored)
        scene.draw(c)
        b.getPixels(out, 0, width, 0, 0, width, h)
    }

    override fun close() { band?.recycle(); band = null }
}
