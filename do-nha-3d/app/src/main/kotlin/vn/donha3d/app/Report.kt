package vn.donha3d.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import vn.donha3d.core.Fmt
import vn.donha3d.core.Layers
import vn.donha3d.core.MEdge
import vn.donha3d.core.Photo
import vn.donha3d.core.PhotoRenderer
import vn.donha3d.core.PhotoView
import vn.donha3d.core.PointSource
import vn.donha3d.core.Project
import vn.donha3d.core.Redaction
import vn.donha3d.core.SceneRenderer
import vn.donha3d.core.SceneView
import vn.donha3d.core.Vec2
import java.io.OutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.min

const val DISCLAIMER = "Số đo AR phục vụ khảo sát sơ bộ. Cần đo đối chứng trước khi gia công, thi công hoặc nghiệm thu."

fun dateText(t: Long): String = SimpleDateFormat("dd/MM/yyyy HH:mm", Locale.ROOT).format(Date(t))

object Raster {
    /** Vẽ vùng che bằng màu đặc lên chính điểm ảnh, không thể gỡ ra từ tệp xuất. */
    fun redact(src: Bitmap, areas: List<Redaction>): Bitmap {
        if (areas.isEmpty()) return src
        val b = src.copy(Bitmap.Config.ARGB_8888, true)
        val c = Canvas(b); val p = Paint().apply { color = Color.rgb(30, 30, 30) }
        for (r in areas) c.drawRect((r.left * b.width).toFloat(), (r.top * b.height).toFloat(), (r.right * b.width).toFloat(), (r.bottom * b.height).toFloat(), p)
        return b
    }

    /** Lớp kích thước đè lên bản sao. Ảnh gốc trong kho không đổi. */
    fun annotate(project: Project, photo: Photo, clean: Bitmap, view: PhotoView): Bitmap {
        val b = clean.copy(Bitmap.Config.ARGB_8888, true)
        val c = Canvas(b)
        val cam = photo.camera ?: return b
        c.scale(b.width / cam.width.toFloat(), b.height / cam.height.toFloat())
        PrimPainter.draw(c, PhotoRenderer.overlay(project, photo, view, PrimPainter.measure))
        return b
    }

    fun model(project: Project, frameId: String, view: SceneView, w: Int, h: Int, layers: Layers = Layers()): Bitmap {
        val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(b).apply { drawColor(Color.WHITE) }
        PrimPainter.draw(c, SceneRenderer.render(project, frameId, view, w.toDouble(), h.toDouble(), PrimPainter.measure, layers, textSize = w / 48.0).prims)
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = w / 60f; color = Color.DKGRAY }
        c.drawText((if (project.simulated) "DỮ LIỆU GIẢ LẬP. " else "") + "Không theo tỷ lệ. " + DISCLAIMER, w * 0.02f, h - w * 0.02f, p)
        return b
    }
}

data class ReportOptions(
    val frameIds: Set<String>, val photoIds: Set<String>, val includeFlagged: Boolean = true, val view: PhotoView = PhotoView.UPDATED,
    val sceneView: SceneView = SceneView(),
)

/** Báo cáo A4 “Hiện trường kèm kích thước”. Dàn trang hai lượt để bảng dẫn đúng số trang ảnh. */
class Report(private val project: Project, private val opt: ReportOptions, private val loadPhoto: (Photo) -> Bitmap) {
    private val w = 595; private val h = 842; private val m = 36f
    private val navy = Color.rgb(11, 46, 79)
    private var doc: PdfDocument? = null
    private var page: PdfDocument.Page? = null
    private val scratch = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
    private var canvas = Canvas(scratch)
    private var y = 0f
    private var pageNo = 0
    private var total = 0
    private val photoPage = mutableMapOf<String, Int>()

    private val photos = project.photos.filter { it.id in opt.photoIds }
    private fun keep(e: MEdge) = project.frameOf(e) in opt.frameIds && (opt.includeFlagged || project.edgeWarnings(e).isEmpty())
    private val edges = project.edges.filter(::keep)
    private val faces = project.faces.filter { project.frameOf(it) in opt.frameIds && (opt.includeFlagged || project.faceWarnings(it).isEmpty()) }

    /** Bản dự án chỉ còn phần được chọn, để hình vẽ không lộ dữ liệu đã loại. */
    private val shown = project.copy(edges = edges, faces = faces, photos = photos)

    /** Trả về số trang. */
    fun write(out: OutputStream): Int {
        for (final in listOf(false, true)) {
            doc = PdfDocument(); pageNo = 0
            body()
            endPage()
            total = pageNo
            if (final) doc!!.writeTo(out)
            doc!!.close()
        }
        return total
    }

    private fun text(size: Float, bold: Boolean = false, color: Int = Color.rgb(25, 30, 36)) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = size; this.color = color; typeface = Typeface.create("sans-serif", if (bold) Typeface.BOLD else Typeface.NORMAL)
    }

    private fun endPage() {
        val p = page ?: return
        val s = text(7.5f, color = Color.DKGRAY)
        canvas.drawLine(m, h - 40f, w - m, h - 40f, Paint().apply { color = Color.LTGRAY })
        canvas.drawText(DISCLAIMER, m, h - 28f, s)
        val n = "Trang $pageNo/$total"
        canvas.drawText(n, w - m - s.measureText(n), h - 16f, s)
        canvas.drawText(ellipsize(project.name, s, 380f), m, h - 16f, s)
        if (project.simulated) {
            val r = text(9f, true, Color.rgb(198, 40, 40))
            canvas.drawText("DỮ LIỆU GIẢ LẬP, KHÔNG PHẢI KẾT QUẢ ĐO THỰC ĐỊA", m, 24f, r)
        }
        doc!!.finishPage(p); page = null
    }

    private fun newPage(title: String) {
        endPage()
        pageNo++
        page = doc!!.startPage(PdfDocument.PageInfo.Builder(w, h, pageNo).create())
        canvas = page!!.canvas
        y = 48f
        canvas.drawText(title, m, y, text(15f, true, navy))
        y += 8f
        canvas.drawRect(m, y, w - m, y + 1.5f, Paint().apply { color = Color.rgb(255, 196, 0) })
        y += 16f
    }

    private fun room(need: Float, title: String) { if (y + need > h - 48f) newPage(title) }

    private fun ellipsize(s: String, p: TextPaint, width: Float) = android.text.TextUtils.ellipsize(s, p, width, android.text.TextUtils.TruncateAt.END).toString()

    private fun para(s: String, p: TextPaint, width: Float = w - 2 * m, x: Float = m, title: String? = null): Float {
        val l = StaticLayout.Builder.obtain(s, 0, s.length, p, width.toInt()).setAlignment(Layout.Alignment.ALIGN_NORMAL).build()
        if (title != null) room(l.height.toFloat(), title)
        canvas.save(); canvas.translate(x, y); l.draw(canvas); canvas.restore()
        return l.height.toFloat()
    }

    private fun image(b: Bitmap, box: RectF): RectF {
        val k = min(box.width() / b.width, box.height() / b.height)
        val iw = b.width * k; val ih = b.height * k
        val l = box.left + (box.width() - iw) / 2; val t = box.top + (box.height() - ih) / 2
        val r = RectF(l, t, l + iw, t + ih)
        canvas.drawBitmap(b, Rect(0, 0, b.width, b.height), r, Paint(Paint.FILTER_BITMAP_FLAG))
        canvas.drawRect(r, Paint().apply { style = Paint.Style.STROKE; color = Color.GRAY; strokeWidth = 0.6f })
        return r
    }

    private fun scene(frameId: String, view: SceneView, box: RectF, objects: Set<String>? = null, edgeIds: Set<String>? = null, photo: String? = null, size: Double = 7.5, labels: Boolean = true, cameras: Boolean = false) {
        canvas.drawRect(box, Paint().apply { color = Color.rgb(247, 249, 251) })
        canvas.drawRect(box, Paint().apply { style = Paint.Style.STROKE; color = Color.LTGRAY; strokeWidth = 0.6f })
        val r = SceneRenderer.render(shown, frameId, view, box.width().toDouble(), box.height().toDouble() - 12, PrimPainter.measure, Layers(cameras = cameras, labels = labels), onlyObjects = objects, onlyEdges = edgeIds, textSize = size, highlightPhoto = photo)
        canvas.save(); canvas.clipRect(box); canvas.translate(box.left, box.top)
        PrimPainter.draw(canvas, r.prims)
        canvas.restore()
        canvas.drawText("Không theo tỷ lệ" + if (r.droppedLabels > 0) ". ${r.droppedLabels} nhãn ẩn vì chật, xem bảng" else "", box.left + 4, box.bottom - 4, text(6.5f, color = Color.DKGRAY))
    }

    private fun prepared(ph: Photo, annotated: Boolean): Bitmap {
        val clean = Raster.redact(loadPhoto(ph), ph.redactions)
        // Lọc các đoạn đã bị loại khỏi báo cáo ra khỏi lớp kích thước.
        val allowed = edges.map { it.id }.toSet()
        return if (annotated) Raster.annotate(shown, ph.copy(dims = ph.dims.filter { it.edgeId in allowed }), clean, opt.view) else clean
    }

    private fun body() {
        overview()
        photos.forEach(::photoPage)
        dimensionTable()
        faceTable()
        pointTable()
        warnings()
    }

    private fun overview() {
        newPage(project.name)
        val p = text(9.5f)
        val info = listOfNotNull(
            "Ngày tạo: ${dateText(project.createdAt)}. Cập nhật: ${dateText(project.updatedAt)}",
            project.surveyor.takeIf { it.isNotBlank() }?.let { "Người đo: $it" },
            "Thiết bị: ${project.device.ifBlank { "không ghi" }}. Phiên bản dữ liệu: ${project.version.takeIf { it > 0 } ?: "nháp"}",
            project.note.takeIf { it.isNotBlank() }?.let { "Ghi chú: $it" },
        ).joinToString("\n")
        y += para(info, p) + 8
        val cover = photos.firstOrNull { it.id == project.coverPhotoId } ?: photos.firstOrNull { it.scope == vn.donha3d.core.PhotoScope.OVERVIEW } ?: photos.firstOrNull()
        val half = (w - 2 * m - 10) / 2
        val frames = project.frames.filter { it.id in opt.frameIds }
        val main = cover?.frameId?.takeIf { it in opt.frameIds } ?: frames.firstOrNull()?.id
        if (main != null) {
            val top = y
            if (cover != null) {
                image(prepared(cover, true), RectF(m, top, m + half, top + 230))
                scene(main, opt.sceneView, RectF(m + half + 10, top, w - m, top + 230), cameras = true, photo = null)
                y = top + 242
                canvas.drawText("Ảnh ${cover.code} (${opt.view.text.lowercase()})", m, y, text(8f)); canvas.drawText("Phối cảnh 3D, cùng mã đối tượng", m + half + 10, y, text(8f))
            } else {
                scene(main, opt.sceneView, RectF(m, top, w - m, top + 230)); y = top + 242
                canvas.drawText("Phối cảnh 3D. Báo cáo này không kèm ảnh.", m, y, text(8f))
            }
            y += 14
        }
        for (f in frames) {
            room(250f, "Mặt bằng")
            canvas.drawText("Mặt bằng: ${f.name}", m, y, text(10f, true)); y += 6
            scene(f.id, SceneView.TOP, RectF(m, y, w - m, y + 225), cameras = true); y += 240
        }
        val objs = project.objects.filter { o -> edges.any { it.objectId == o.id } || faces.any { it.objectId == o.id } }
        if (objs.isNotEmpty()) {
            y += para("Đối tượng: " + objs.joinToString("; ") { it.title + if (it.zone.isBlank()) "" else " (${it.zone})" }, p, title = project.name) + 6
        }
        y += para("Nguồn số đo: “Đo AR” lấy từ bề mặt thật; “Chiếu theo ràng buộc” tính theo phương hoặc mặt phẳng đã chọn; “Nhập tay” do người dùng gõ. Báo cáo không nêu sai số ±mm vì chưa có dữ liệu kiểm chứng cho máy này.", text(8.5f, color = Color.DKGRAY), title = project.name)
    }

    private fun photoPage(ph: Photo) {
        newPage("Ảnh ${ph.code} · ${ph.scope.text}" + if (ph.reference) " · Ảnh tham khảo" else "")
        photoPage[ph.id] = pageNo
        val r = image(prepared(ph, true), RectF(m, y, w - m, y + 400))
        y = r.bottom.coerceAtLeast(y) + 12
        y = maxOf(y, r.bottom + 12)
        canvas.drawText("Số liệu ${opt.view.text.lowercase()} · Chụp ${dateText(ph.takenAt)} · ${ph.tracking}" + if (ph.redactions.isEmpty()) "" else " · Đã che ${ph.redactions.size} vùng", m, y, text(8f, color = Color.DKGRAY))
        y += 8
        val allowed = edges.map { it.id }.toSet()
        val dims = vn.donha3d.core.PhotoLinker.shown(shown, ph, opt.view).filter { it.dim.edgeId in allowed }
        val cam = ph.camera
        if (cam != null && ph.frameId != null && ph.frameId in opt.frameIds) {
            val mid = (w - m) * 0.62f; val top = y
            if (dims.isNotEmpty()) scene(ph.frameId!!, SceneView.elevation(cam.forward), RectF(m, top, mid, top + 170), edgeIds = dims.map { it.dim.edgeId }.toSet() + faces.filter { it.objectId in ph.objectIds }.map { it.id })
            scene(ph.frameId!!, SceneView.TOP, RectF(mid + 8, top, w - m, top + 170), photo = ph.id, size = 6.0, labels = false, cameras = true)
            y = top + 180
            canvas.drawText("Hình chiếu đứng theo hướng chụp", m, y, text(7.5f)); canvas.drawText("Vị trí và hướng chụp", mid + 8, y, text(7.5f)); y += 12
        }
        for (d in dims) {
            val s = "${d.dim.edgeId}  ${d.label}   |   ${d.dim.source.text}   |   ${if (d.warned) "Cần kiểm tra" else "Không có cảnh báo"}" + (if (d.changed) "   |   đã sửa sau khi chụp" else "") + if (d.dim.addedLater) "   |   chú thích bổ sung" else ""
            y += para(s, text(8.5f, color = if (d.warned) Color.rgb(198, 40, 40) else Color.BLACK), title = "Ảnh ${ph.code} (tiếp)") + 2
        }
        for (n in ph.notices) y += para("Lưu ý: $n", text(8f, color = Color.DKGRAY), title = "Ảnh ${ph.code} (tiếp)") + 2
        if (ph.note.isNotBlank()) y += para("Ghi chú: ${ph.note}", text(8.5f), title = "Ảnh ${ph.code} (tiếp)")
    }

    private fun table(title: String, heads: List<String>, widths: List<Float>, rows: List<List<String>>, red: (Int) -> Boolean = { false }) {
        val k = (w - 2 * m) / widths.sum()
        val cw = widths.map { it * k }
        fun row(cells: List<String>, p: TextPaint, bg: Int?) {
            val ls = cells.mapIndexed { i, s -> StaticLayout.Builder.obtain(s, 0, s.length, p, (cw[i] - 6).toInt()).build() }
            val rh = ls.maxOf { it.height } + 6f
            if (bg == null && y + rh > h - 48f) { newPage("$title (tiếp)"); row(heads, text(8f, true, Color.WHITE), navy) }
            if (bg != null) canvas.drawRect(m, y, w - m, y + rh, Paint().apply { color = bg })
            var x = m
            ls.forEachIndexed { i, l -> canvas.save(); canvas.translate(x + 3, y + 3); l.draw(canvas); canvas.restore(); x += cw[i] }
            y += rh
            canvas.drawLine(m, y, w - m, y, Paint().apply { color = Color.LTGRAY; strokeWidth = 0.5f })
        }
        row(heads, text(8f, true, Color.WHITE), navy)
        rows.forEachIndexed { i, r -> row(r, text(8f, color = if (red(i)) Color.rgb(198, 40, 40) else Color.BLACK), null) }
        y += 14
    }

    private fun pagesOf(edgeId: String) = photos.filter { ph -> ph.dims.any { it.edgeId == edgeId && !it.hidden } }
        .joinToString(", ") { "${it.code} (tr. ${photoPage[it.id] ?: "?"})" }.ifEmpty { "—" }

    private fun dimensionTable() {
        newPage("Bảng kích thước")
        val u = project.unit
        if (edges.isEmpty()) { y += para("Chưa có đoạn đo nào.", text(9.5f)); return }
        val groups = edges.groupBy { (project.frames.firstOrNull { f -> f.id == project.frameOf(it) }?.name ?: "") + (project.obj(it.objectId)?.zone?.takeIf { z -> z.isNotBlank() }?.let { z -> " · $z" } ?: "") }
        for ((g, list) in groups) {
            room(60f, "Bảng kích thước (tiếp)")
            canvas.drawText(g, m, y + 8, text(10f, true)); y += 16
            table(
                "Bảng kích thước", listOf("Mã", "Đối tượng, đoạn", "Kích thước", "Dài 3D", "Ngang", "Chênh cao", "Nguồn", "Trạng thái", "Ảnh"), listOf(26f, 74f, 78f, 48f, 48f, 50f, 60f, 70f, 70f),
                list.map { e ->
                    val s = project.segment(e)
                    listOf(
                        e.id, (project.obj(e.objectId)?.let { "${it.type.text} ${it.code}, " } ?: "") + project.edgeName(e), "${e.kind.short} ${Fmt.length(project.value(e), u)}",
                        Fmt.length(s.length3d, u), Fmt.length(s.lengthHorizontal, u), Fmt.signedLength(s.dz, u), project.edgeSource(e).text,
                        if (project.edgeWarnings(e).isEmpty()) "Không cảnh báo" else "Cần kiểm tra", pagesOf(e.id),
                    )
                },
            ) { project.edgeWarnings(list[it]).isNotEmpty() }
        }
        for (f in opt.frameIds.sorted()) {
            val sum = shown.totalUniqueLength(f)
            if (sum > 0) y += para("Tổng chiều dài các cạnh duy nhất, ${project.frames.first { it.id == f }.name}: ${Fmt.length(sum, u)}", text(9f), title = "Bảng kích thước (tiếp)") + 4
        }
        val checked = edges.filter { it.checks.isNotEmpty() }
        if (checked.isNotEmpty()) {
            room(60f, "Đo đối chứng"); canvas.drawText("Đo đối chứng và đo lặp", m, y + 8, text(10f, true)); y += 16
            table(
                "Đo đối chứng", listOf("Mã", "Số đã chốt", "Số đối chứng", "Chênh lệch", "Cách đo", "Thời điểm"), listOf(30f, 70f, 70f, 70f, 80f, 90f),
                checked.flatMap { e -> e.checks.map { c -> listOf(e.id, Fmt.length(project.value(e), u, true), Fmt.length(c.value, u, true), Fmt.length(project.value(e) - c.value, u, true), c.kind.text, dateText(c.at)) } },
            )
        }
    }

    private fun faceTable() {
        if (faces.isEmpty()) return
        room(80f, "Bảng diện tích"); canvas.drawText("Bảng diện tích", m, y + 8, text(12f, true, navy)); y += 18
        table(
            "Bảng diện tích", listOf("Mã", "Mặt", "Đối tượng", "Chu vi", "Diện tích gộp", "Ô cửa", "Còn lại", "Lệch phẳng"), listOf(28f, 60f, 70f, 55f, 65f, 55f, 60f, 60f),
            faces.map { f ->
                val r = project.faceReport(f)
                listOf(f.id, f.name, project.obj(f.objectId)?.let { "${it.type.text} ${it.code}" } ?: "—", Fmt.length(r.perimeter, project.unit), r.grossArea?.let(Fmt::area) ?: "—", Fmt.area(r.openingArea), r.netArea?.let(Fmt::area) ?: "—", Fmt.length(r.maxDeviation, project.unit))
            },
        ) { project.faceWarnings(faces[it]).isNotEmpty() }
    }

    private fun pointTable() {
        val ids = edges.flatMap { listOf(it.a, it.b) }.toSet() + faces.flatMap { it.loop }
        val pts = project.points.filter { it.id in ids }
        if (pts.isEmpty()) return
        room(80f, "Tọa độ điểm"); canvas.drawText("Tọa độ điểm (mét, gốc tại điểm đầu của từng khu vực, Z hướng lên)", m, y + 8, text(10f, true)); y += 18
        table(
            "Tọa độ điểm", listOf("Điểm", "Khu vực", "X", "Y", "Z", "Nguồn", "Bề mặt"), listOf(34f, 100f, 46f, 46f, 46f, 90f, 80f),
            pts.map { p -> project.displayPos(p).let { d -> listOf(p.name, project.frames.first { it.id == p.frameId }.name, Fmt.number(d.x, 2), Fmt.number(d.y, 2), Fmt.number(d.z, 2), p.source.text, if (p.source == PointSource.AR) p.surface.text else "—") } },
        )
    }

    private fun warnings() {
        room(70f, "Danh sách cảnh báo"); canvas.drawText("Danh sách cảnh báo", m, y + 8, text(12f, true, navy)); y += 20
        val list = edges.flatMap { e -> project.edgeWarnings(e).map { "${e.id} (${project.edgeName(e)}): $it" } } +
            faces.flatMap { f -> project.faceWarnings(f).map { "${f.id} (${f.name}): $it" } } +
            project.frames.filter { it.id in opt.frameIds && !it.aligned }.map { "${it.name}: tọa độ độc lập, chưa căn chỉnh với khu vực khác" } +
            project.closures.map { "Kiểm tra lại mốc ${it.pointName}: lệch ${Fmt.number(it.delta.length, 3)} m (ngang ${Fmt.number(it.delta.horizontal, 3)} m, cao ${Fmt.number(it.delta.z, 3)} m), ${dateText(it.at)}" } +
            photos.filter { it.reference }.map { "Ảnh ${it.code} chỉ để tham khảo, không có kích thước" }
        val left = project.edges.count { project.frameOf(it) in opt.frameIds } - edges.size
        val all = if (left > 0) list + "Đã loại $left đoạn cần kiểm tra khỏi báo cáo theo lựa chọn khi xuất" else list
        if (all.isEmpty()) y += para("App không ghi nhận cảnh báo nào. Điều này không thay cho đo đối chứng.", text(9f), title = "Danh sách cảnh báo (tiếp)")
        for (s in all) y += para("• $s", text(9f), title = "Danh sách cảnh báo (tiếp)") + 3
    }
}
