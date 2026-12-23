package com.vtp.shotcamera.report

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.pdf.PdfDocument
import android.net.Uri
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import androidx.core.content.res.ResourcesCompat
import com.vtp.shotcamera.R
import com.vtp.shotcamera.data.AppJson
import com.vtp.shotcamera.data.AppSettings
import com.vtp.shotcamera.data.Folder
import com.vtp.shotcamera.data.MediaItem
import com.vtp.shotcamera.data.Project
import com.vtp.shotcamera.data.SettingsRepository
import com.vtp.shotcamera.data.Storage
import com.vtp.shotcamera.data.VtpDao
import com.vtp.shotcamera.imaging.StampEngine
import com.vtp.shotcamera.imaging.Values
import com.vtp.shotcamera.watermark.WatermarkRenderer
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.serialization.Serializable
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.OutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.ceil
import kotlin.math.min

enum class Format(val label: String, val ext: String, val mime: String) {
    PDF("PDF", "pdf", "application/pdf"),
    DOCX("Word", "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    XLSX("Excel", "xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    CSV("CSV", "csv", "text/csv"),
    ZIP("ZIP ảnh gốc", "zip", "application/zip"),
    KML("KML", "kml", "application/vnd.google-earth.kml+xml"),
}

data class ReportSpec(
    val format: Format = Format.PDF,
    val title: String = "BÁO CÁO HÌNH ẢNH CÔNG TRƯỜNG",
    val perPage: Int = 4,
    val landscape: Boolean = false,
    val useWatermarked: Boolean = true,
    val showTime: Boolean = true,
    val showCoords: Boolean = true,
    val showNote: Boolean = true,
    val signers: List<String> = listOf("Người lập", "Giám sát", "Chỉ huy trưởng"),
    val logo: String? = null,
)

/** Ảnh trong báo cáo là bản thu nhỏ để in; file ảnh gốc chỉ được đọc. */
@Singleton
class Reports @Inject constructor(
    @param:ApplicationContext private val context: Context,
    private val storage: Storage,
    private val engine: StampEngine,
    private val settings: SettingsRepository,
    private val renderer: WatermarkRenderer,
) {
    suspend fun export(spec: ReportSpec, items: List<MediaItem>, status: (String) -> Unit): Pair<Uri, String> {
        val list = items.sortedBy { it.takenAt ?: it.createdAt }
        val s = settings.current()
        val name = "${Values.fmt("yyyyMMdd_HHmmss", System.currentTimeMillis())}_BaoCao.${spec.format.ext}"
        val uri = storage.save(Folder.REPORT, name, spec.format.mime) { o ->
            val photos = list.filter { !it.video }
            when (spec.format) {
                Format.PDF -> pdf(o, spec, photos, s, status)
                Format.DOCX -> Ooxml.docx(o, spec, photos.mapIndexed { i, m ->
                    status("Đang chèn ảnh ${i + 1}/${photos.size}")
                    val b = picture(m, spec, 1400)
                    val jpg = b?.let { bm -> ByteArrayOutputStream().also { bm.compress(Bitmap.CompressFormat.JPEG, 90, it) }.toByteArray() }
                    Ooxml.Pic(jpg, b?.width ?: 1, b?.height ?: 1, caption(i, m, spec)).also { b?.recycle() }
                }, header(s, photos), s.profile.company, department(s))
                Format.XLSX -> Ooxml.xlsx(o, HEAD, list.mapIndexed(::row))
                Format.CSV -> o.write(csv(list).toByteArray())
                Format.ZIP -> zip(o, list, status)
                Format.KML -> o.write(kml(list).toByteArray())
            }
        }
        return uri to spec.format.mime
    }

    private fun picture(m: MediaItem, spec: ReportSpec, side: Int): Bitmap? =
        engine.preview({ storage.open(Uri.parse(if (spec.useWatermarked) m.watermarkUri ?: m.originalUri else m.originalUri)) }, side)

    private fun department(s: AppSettings) = listOf(s.profile.department, s.profile.room).filter { it.isNotBlank() }.joinToString(" – ")

    private fun header(s: AppSettings, items: List<MediaItem>): List<String> {
        fun uniq(f: (MediaItem) -> String) = items.map(f).filter { it.isNotBlank() }.distinct().joinToString(", ")
        val times = items.mapNotNull { it.takenAt }
        return listOfNotNull(
            uniq { it.project }.takeIf { it.isNotBlank() }?.let { "Dự án: $it" },
            uniq { it.site }.takeIf { it.isNotBlank() }?.let { "Công trình: $it" },
            uniq { it.workItem }.takeIf { it.isNotBlank() }?.let { "Hạng mục: $it" },
            if (times.isEmpty()) null else Values.date(times.min()).let { a -> Values.date(times.max()).let { b -> "Thời gian: " + if (a == b) a else "$a – $b" } },
            s.profile.name.takeIf { it.isNotBlank() }?.let { "Người lập: $it" },
            "Số ảnh: ${items.size}",
        )
    }

    private fun caption(i: Int, m: MediaItem, spec: ReportSpec): List<String> = listOfNotNull(
        "Hình ${i + 1}. " + listOf(m.task, m.workItem, m.site).filter { it.isNotBlank() }.joinToString(" – ").ifBlank { m.code },
        if (spec.showTime) m.takenAt?.let { Values.dateTime(it) } ?: "Không có thời gian chụp" else null,
        if (spec.showCoords && m.lat != null) (m.address?.let { "$it · " } ?: "") + Values.decimal(m.lat, m.lng!!) else null,
        if (spec.showNote) m.note.takeIf { it.isNotBlank() } else null,
    )

    private fun pdf(out: OutputStream, spec: ReportSpec, items: List<MediaItem>, s: AppSettings, status: (String) -> Unit) {
        // Vẽ ở 1/72 inch; ảnh nhúng theo mật độ cao hơn nên in A4 vẫn nét
        val pw = if (spec.landscape) 842 else 595
        val ph = if (spec.landscape) 595 else 842
        val m = 36f
        val regular = ResourcesCompat.getFont(context, R.font.bevietnam_regular)
        val bold = ResourcesCompat.getFont(context, R.font.bevietnam_semibold)
        fun tp(size: Float, face: android.graphics.Typeface?, c: Int = Color.BLACK) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { textSize = size; typeface = face; color = c }
        fun Canvas.text(t: String, p: TextPaint, x: Float, y: Float, w: Float, a: Layout.Alignment = Layout.Alignment.ALIGN_NORMAL, lines: Int = 9): Float {
            val l = StaticLayout.Builder.obtain(t, 0, t.length, p, w.toInt()).setAlignment(a).setMaxLines(lines).setEllipsize(TextUtils.TruncateAt.END).build()
            save(); translate(x, y); l.draw(this); restore()
            return l.height.toFloat()
        }
        val cols = when (spec.perPage) { 1 -> 1; 2 -> if (spec.landscape) 2 else 1; 4 -> 2; 6 -> if (spec.landscape) 3 else 2; else -> if (spec.landscape) 4 else 2 }
        val rows = ceil(spec.perPage / cols.toFloat()).toInt()
        val doc = PdfDocument()
        try {
            val pages = maxOf(1, ceil(items.size / spec.perPage.toFloat()).toInt())
            var signed = false
            for (p in 0 until pages) {
                val page = doc.startPage(PdfDocument.PageInfo.Builder(pw, ph, p + 1).create())
                val c = page.canvas
                var y = m
                if (p == 0) {
                    var x = m
                    spec.logo?.let { renderer.image(renderer.logoPath(it)) }?.let { b ->
                        val h = 34f
                        val w = min(130f, h * b.width / b.height)
                        c.drawBitmap(b, null, RectF(m, y, m + w, y + w * b.height / b.width), Paint(Paint.FILTER_BITMAP_FLAG))
                        x += w + 12
                    }
                    var ty = y
                    if (s.profile.company.isNotBlank()) ty += c.text(s.profile.company.uppercase(), tp(10f, bold), x, ty, pw - x - m)
                    val dep = department(s)
                    if (dep.isNotBlank()) ty += c.text(dep, tp(8.5f, regular, Color.DKGRAY), x, ty, pw - x - m)
                    y = maxOf(ty, y + 36f) + 8
                    y += c.text(spec.title, tp(15f, bold), m, y, pw - 2 * m, Layout.Alignment.ALIGN_CENTER) + 6
                    for (h in header(s, items)) y += c.text(h, tp(9f, regular), m, y, pw - 2 * m)
                    y += 8
                }
                val last = p == pages - 1
                val bottom = ph - m - 14
                val signH = 92f
                val area = bottom - y
                val gap = 10f
                val cw = (pw - 2 * m - gap * (cols - 1)) / cols
                val on = items.drop(p * spec.perPage).take(spec.perPage)
                val usedRows = ceil(on.size / cols.toFloat()).toInt()
                val sign = last && spec.signers.any { it.isNotBlank() }
                val chFull = (area - gap * (rows - 1)) / rows
                val fits = usedRows * (chFull + gap) + signH <= area
                val ch = if (sign && !fits) (area - signH - gap * (rows - 1)) / rows else chFull
                on.forEachIndexed { i, item ->
                    val idx = p * spec.perPage + i
                    status("Đang chèn ảnh ${idx + 1}/${items.size}")
                    val x = m + (i % cols) * (cw + gap)
                    val top = y + (i / cols) * (ch + gap)
                    val cap = caption(idx, item, spec)
                    val capH = 13f + (cap.size - 1) * 11f + 4
                    val b = picture(item, spec, if (spec.perPage == 1) 2400 else 1500)
                    if (b != null) {
                        val k = min(cw / b.width, (ch - capH) / b.height)
                        val w = b.width * k
                        val h = b.height * k
                        c.drawBitmap(b, null, RectF(x + (cw - w) / 2, top, x + (cw + w) / 2, top + h), Paint(Paint.FILTER_BITMAP_FLAG))
                        b.recycle()
                        var cy = top + h + 3
                        cap.forEachIndexed { k2, t -> cy += c.text(t, if (k2 == 0) tp(8.5f, bold) else tp(7.5f, regular, Color.DKGRAY), x, cy, cw, Layout.Alignment.ALIGN_CENTER, 1) }
                    } else c.text("${cap.first()}\n(Không mở được file ảnh)", tp(8.5f, regular), x, top, cw)
                }
                if (sign && !signed) {
                    signed = true
                    val names = spec.signers.filter { it.isNotBlank() }
                    val w = (pw - 2 * m) / names.size
                    names.forEachIndexed { i, t ->
                        c.text(t.uppercase(), tp(9f, bold), m + i * w, bottom - signH + 8, w, Layout.Alignment.ALIGN_CENTER)
                        c.text("(Ký, ghi rõ họ tên)", tp(7.5f, regular, Color.DKGRAY), m + i * w, bottom - signH + 22, w, Layout.Alignment.ALIGN_CENTER)
                    }
                }
                c.text("Trang ${p + 1}/$pages", tp(8f, regular, Color.GRAY), m, ph - m, pw - 2 * m, Layout.Alignment.ALIGN_OPPOSITE)
                doc.finishPage(page)
            }
            doc.writeTo(out)
        } finally { doc.close() }
    }

    private fun zip(o: OutputStream, items: List<MediaItem>, status: (String) -> Unit) {
        ZipOutputStream(o).use { z ->
            z.setLevel(0) // JPEG đã nén sẵn
            val sums = StringBuilder()
            items.forEachIndexed { i, m ->
                status("Đang nén ${i + 1}/${items.size}")
                for ((dir, u) in listOf("GOC" to m.originalUri, "WATERMARK" to m.watermarkUri)) {
                    if (u == null) continue
                    val n = "$dir/${"%03d".format(i + 1)}_${storage.displayName(Uri.parse(u)) ?: m.name}"
                    val input = runCatching { storage.open(Uri.parse(u)) }.getOrNull() ?: continue
                    z.putNextEntry(ZipEntry(n)); input.use { it.copyTo(z) }; z.closeEntry()
                    sums.append(if (dir == "GOC") m.shaOriginal else m.shaWatermark).append("  ").append(n).append('\n')
                }
            }
            z.putNextEntry(ZipEntry("DanhSach.csv")); z.write(csv(items).toByteArray()); z.closeEntry()
            z.putNextEntry(ZipEntry("SHA256SUMS.txt")); z.write(sums.toString().toByteArray()); z.closeEntry()
        }
    }

    private fun kml(items: List<MediaItem>) = buildString {
        append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<kml xmlns=\"http://www.opengis.net/kml/2.2\"><Document><name>VTP ShotCamera</name>\n")
        for (m in items) if (m.lat != null) {
            val d = listOfNotNull(m.takenAt?.let(Values::dateTime), m.project, m.site, m.workItem, m.note, m.address).filter { it.isNotBlank() }.joinToString("\n")
            append("<Placemark><name>${Ooxml.esc(m.code)}</name><description>${Ooxml.esc(d)}</description><Point><coordinates>${m.lng},${m.lat},${m.altitude ?: 0.0}</coordinates></Point></Placemark>\n")
        }
        append("</Document></kml>")
    }

    /** Ghép ảnh theo lưới, mỗi ô giữ nguyên tỉ lệ ảnh; nhãn như "TRƯỚC"/"SAU" nằm trên ô. */
    fun collage(items: List<MediaItem>, columns: Int, labels: List<String>): Uri {
        val rows = ceil(items.size / columns.toFloat()).toInt()
        val cellW = 6000 / maxOf(columns, 2)
        val bmps = items.map { engine.preview({ storage.open(Uri.parse(it.watermarkUri ?: it.originalUri)) }, cellW) ?: error("Không mở được ${it.name}") }
        val cellH = (cellW * bmps.maxOf { it.height.toFloat() / it.width }).toInt().coerceAtMost(cellW * 3 / 2)
        val gap = cellW / 60
        val out = Bitmap.createBitmap(columns * cellW + (columns + 1) * gap, rows * cellH + (rows + 1) * gap, Bitmap.Config.ARGB_8888)
        val c = Canvas(out).apply { drawColor(Color.WHITE) }
        val tp = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = cellW / 16f; typeface = ResourcesCompat.getFont(context, R.font.robotocondensed_bold); color = Color.BLACK }
        bmps.forEachIndexed { i, b ->
            val x = gap + (i % columns) * (cellW + gap).toFloat()
            val y = gap + (i / columns) * (cellH + gap).toFloat()
            val k = min(cellW.toFloat() / b.width, cellH.toFloat() / b.height)
            val l = x + (cellW - b.width * k) / 2
            val t = y + (cellH - b.height * k) / 2
            c.drawBitmap(b, null, RectF(l, t, l + b.width * k, t + b.height * k), Paint(Paint.FILTER_BITMAP_FLAG))
            labels.getOrNull(i)?.takeIf { it.isNotBlank() }?.let { s ->
                val p = tp.textSize * 0.4f
                val r = RectF(l + p, t + p, l + 3 * p + tp.measureText(s), t + p + tp.textSize * 1.5f)
                c.drawRoundRect(r, p, p, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFFFC400.toInt() })
                c.drawText(s, r.left + p, r.centerY() - (tp.ascent() + tp.descent()) / 2, tp)
            }
            b.recycle()
        }
        val name = "${Values.fmt("yyyyMMdd_HHmmss", System.currentTimeMillis())}_GHEP.jpg"
        return storage.save(Folder.COLLAGE, name, "image/jpeg") { out.compress(Bitmap.CompressFormat.JPEG, 97, it) }.also { out.recycle() }
    }

    companion object {
        val HEAD = listOf("STT", "Mã ảnh", "Thời gian", "Nguồn thời gian", "Dự án", "Công trình", "Hạng mục", "Khu vực", "Thiết bị", "Công việc", "Ghi chú", "Người chụp",
            "Vĩ độ", "Kinh độ", "Sai số (m)", "Địa chỉ", "Nguồn ảnh", "Rộng", "Cao", "SHA-256 ảnh gốc")

        fun row(i: Int, m: MediaItem): List<Any?> = listOf(
            i + 1, m.code, m.takenAt?.let(Values::dateTime), com.vtp.shotcamera.data.TimeSource.valueOf(m.timeSource).label, m.project, m.site, m.workItem, m.area, m.device, m.task,
            m.note, m.person, m.lat, m.lng, m.accuracy, m.address, com.vtp.shotcamera.data.Source.valueOf(m.source).label, m.width, m.height, m.shaOriginal,
        )

        /** Có BOM để Excel nhận đúng tiếng Việt; chặn công thức ẩn trong ô chữ. */
        fun csv(items: List<MediaItem>) = "\uFEFF" + (listOf<List<Any?>>(HEAD) + items.mapIndexed(::row)).joinToString("\r\n") { r ->
            r.joinToString(",") { v ->
                var s = v?.toString().orEmpty()
                if (v is String && s.isNotEmpty() && s[0] in "=+-@") s = "'$s"
                "\"" + s.replace("\"", "\"\"") + "\""
            }
        }
    }
}

/** Sao lưu cơ sở dữ liệu, mẫu watermark, cấu hình và logo; ảnh nằm trong thư viện máy nên không gồm trong file này. */
@Singleton
class Backup @Inject constructor(
    @param:ApplicationContext private val context: Context,
    private val dao: VtpDao,
    private val settings: SettingsRepository,
    private val storage: Storage,
) {
    @Serializable
    data class Data(val version: Int, val settings: AppSettings, val projects: List<Project>, val media: List<MediaItem>)

    suspend fun export(): Uri {
        val json = AppJson.encodeToString(Data.serializer(), Data(1, settings.current(), dao.allProjects(), dao.allMedia()))
        return storage.save(Folder.BACKUP, "${Values.fmt("yyyyMMdd_HHmmss", System.currentTimeMillis())}_VTPShotCamera_SaoLuu.zip", "application/zip") { o ->
            ZipOutputStream(o).use { z ->
                z.putNextEntry(ZipEntry("data.json")); z.write(json.toByteArray()); z.closeEntry()
                File(context.filesDir, "logos").listFiles()?.forEach { f -> z.putNextEntry(ZipEntry("logos/${f.name}")); f.inputStream().use { it.copyTo(z) }; z.closeEntry() }
            }
        }
    }

    suspend fun restore(uri: Uri): String {
        var data: Data? = null
        val dir = File(context.filesDir, "logos").apply { mkdirs() }
        ZipInputStream(storage.open(uri)).use { z ->
            while (true) {
                val e = z.nextEntry ?: break
                when {
                    e.name == "data.json" -> data = AppJson.decodeFromString(Data.serializer(), z.readBytes().decodeToString())
                    // Chỉ lấy tên file, không tin đường dẫn trong zip
                    e.name.startsWith("logos/") && !e.isDirectory -> File(dir, File(e.name).name).outputStream().use { z.copyTo(it) }
                }
            }
        }
        val d = data ?: error("File này không phải bản sao lưu VTP ShotCamera")
        d.projects.forEach { dao.upsert(it) }
        val have = dao.allMedia().map { it.uuid }.toSet()
        val add = d.media.filter { it.uuid !in have }
        val gone = add.count { !storage.exists(it.originalUri) }
        // Bỏ các mục mà file ảnh không còn trên máy này
        add.filter { storage.exists(it.originalUri) }.forEach { dao.insert(it.copy(id = 0)) }
        settings.update { d.settings.copy(seqs = (it.seqs.keys + d.settings.seqs.keys).associateWith { k -> maxOf(it.seqs[k] ?: 0, d.settings.seqs[k] ?: 0) }, honorSessionStart = 0) }
        return "Đã khôi phục cấu hình, ${d.projects.size} dự án, ${add.size - gone} ảnh" + if (gone > 0) " ($gone ảnh không còn file trên máy)" else ""
    }
}
