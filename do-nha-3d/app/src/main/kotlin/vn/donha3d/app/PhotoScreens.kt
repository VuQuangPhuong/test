package vn.donha3d.app

import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import vn.donha3d.core.EndState
import vn.donha3d.core.Photo
import vn.donha3d.core.PhotoLinker
import vn.donha3d.core.PhotoRenderer
import vn.donha3d.core.PhotoView
import vn.donha3d.core.Prim
import vn.donha3d.core.Project
import vn.donha3d.core.Redaction
import vn.donha3d.core.SceneView
import vn.donha3d.core.Vec2
import java.io.File
import java.io.OutputStream
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

private enum class PhotoTool { VIEW, DRAG, REDACT }

@Composable
fun PhotoScreen(s: AppState, id: String) {
    val p = s.project ?: return
    val ph = p.photo(id) ?: return
    var bmp by remember(id) { mutableStateOf<Bitmap?>(null) }
    var dims by remember { mutableStateOf(true) }
    var view by remember { mutableStateOf(PhotoView.AT_CAPTURE) }
    var tool by remember { mutableStateOf(PhotoTool.VIEW) }
    var adding by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf(false) }
    var delete by remember { mutableStateOf(false) }
    var draft by remember { mutableStateOf<Redaction?>(null) }
    val changed = PhotoLinker.hasChanges(p, ph)
    LaunchedEffect(id) { s.io({ s.decode(p.id, id, 2048) }) { r -> r.onSuccess { bmp = it }.onFailure { s.message = "Không đọc được ảnh ${ph.code}" } } }
    val prims = if (dims) PhotoRenderer.overlay(p, ph, view, PrimPainter.measure, s.selected) else emptyList()
    val live = rememberUpdatedState(prims)

    Column(Modifier.fillMaxSize()) {
        TopBar("Ảnh ${ph.code} · ${if (ph.reference) "Tham khảo" else ph.scope.text}", { leave(s) })
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Canvas(
                Modifier.fillMaxWidth().aspectRatio(ph.width / ph.height.toFloat()).background(Color.Black).pointerInput(id, tool) {
                    if (tool == PhotoTool.VIEW) return@pointerInput
                    var tag: String? = null
                    var from = Offset.Zero
                    detectDragGestures(
                        onDragStart = { o ->
                            from = o
                            val k = ph.width / size.width.toDouble()
                            if (tool == PhotoTool.DRAG) tag = live.value.filterIsInstance<Prim.Label>().minByOrNull { (it.c - Vec2(o.x * k, o.y * k)).length }?.tag
                        },
                        onDragEnd = {
                            draft?.let { r -> s.act { updatePhoto(id, "Thêm vùng che trên ảnh ${ph.code}") { it.copy(redactions = it.redactions + r, shareApproved = false) } } }
                            draft = null
                        },
                    ) { c, drag ->
                        c.consume()
                        if (tool == PhotoTool.DRAG) {
                            val t = tag ?: return@detectDragGestures
                            // Chỉ dời nhãn. Hai đầu đo và đường kích thước giữ nguyên.
                            val d = Vec2(drag.x / size.width.toDouble(), drag.y / size.width.toDouble())
                            s.act { updatePhoto(id) { x -> x.copy(dims = x.dims.map { if (it.edgeId == t) it.copy(labelShift = it.labelShift + d) else it }) } }
                        } else {
                            fun cl(v: Float, m: Int) = (v / m).toDouble().coerceIn(0.0, 1.0)
                            draft = Redaction(cl(min(from.x, c.position.x), size.width), cl(min(from.y, c.position.y), size.height), cl(max(from.x, c.position.x), size.width), cl(max(from.y, c.position.y), size.height))
                                .takeIf { abs(it.right - it.left) > 0.01 && abs(it.bottom - it.top) > 0.01 }
                        }
                    }
                },
            ) {
                bmp?.let { b -> withTransform({ scale(size.width / b.width, size.height / b.height, Offset.Zero) }) { drawImage(b.asImageBitmap()) } }
                for (r in ph.redactions + listOfNotNull(draft)) drawRect(Color(0xFF1E1E1E), Offset((r.left * size.width).toFloat(), (r.top * size.height).toFloat()), Size(((r.right - r.left) * size.width).toFloat(), ((r.bottom - r.top) * size.height).toFloat()))
                scale(size.width / ph.width, size.width / ph.width, Offset.Zero) { drawIntoCanvas { PrimPainter.draw(it.nativeCanvas, prims) } }
            }
            Column(Modifier.padding(12.dp), Arrangement.spacedBy(8.dp)) {
                Row(Modifier.horizontalScroll(rememberScrollState()), Arrangement.spacedBy(8.dp)) {
                    SideButton(if (dims) "Xem ảnh gốc" else "Xem kích thước") { dims = !dims }
                    if (changed) SideButton("Số liệu: ${view.text}") { view = if (view == PhotoView.AT_CAPTURE) PhotoView.UPDATED else PhotoView.AT_CAPTURE }
                    SideButton((if (tool == PhotoTool.DRAG) "● " else "") + "Kéo nhãn") { tool = if (tool == PhotoTool.DRAG) PhotoTool.VIEW else PhotoTool.DRAG }
                    SideButton((if (tool == PhotoTool.REDACT) "● " else "") + "Che vùng") { tool = if (tool == PhotoTool.REDACT) PhotoTool.VIEW else PhotoTool.REDACT }
                    if (ph.redactions.isNotEmpty()) SideButton("Bỏ vùng che cuối") { s.act { updatePhoto(id, "Bỏ một vùng che trên ảnh ${ph.code}") { it.copy(redactions = it.redactions.dropLast(1), shareApproved = false) } } }
                }
                if (tool == PhotoTool.REDACT) Note("Kéo khung lên mặt người, biển số, số nhà. Vùng che được vẽ chết vào mọi ảnh xuất ra.", Tone.Warn)
                if (tool == PhotoTool.DRAG) Note("Kéo nhãn tới chỗ dễ đọc. Hai đầu đo không đổi.")
                if (view == PhotoView.UPDATED && changed) Note("Đang vẽ theo số liệu đã sửa. Hãy nhìn xem đường kích thước có còn khớp với ảnh không.", Tone.Warn)
                ph.notices.forEach { Note(it, Tone.Warn) }
                PhotoLinker.hint(ph.notices)?.let { Note(it, Tone.Warn) }
                for (d in PhotoLinker.shown(p, ph, view)) Card({ s.selected = d.dim.edgeId }, s.selected == d.dim.edgeId) {
                    Text(d.label, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    Note("${d.dim.edgeId} · ${d.dim.source.text} · ${if (d.warned) "cần kiểm tra" else "không cảnh báo"}" + (if (d.changed) " · đã sửa sau khi chụp" else "") + if (d.dim.addedLater) " · chú thích bổ sung" else "")
                }
                Note("Chụp ${dateText(ph.takenAt)} · ${ph.tracking} · ${ph.width}×${ph.height}" + if (ph.note.isBlank()) "" else "\nGhi chú: ${ph.note}")
                Row(Modifier.horizontalScroll(rememberScrollState()), Arrangement.spacedBy(8.dp)) {
                    if (ph.camera != null) SideButton("Gắn thêm số đo") { adding = true }
                    SideButton("Ghi chú") { note = true }
                    SideButton(if (p.coverPhotoId == id) "● Ảnh bìa" else "Đặt làm ảnh bìa") { s.act { updateInfo { it.copy(coverPhotoId = id) } } }
                    SideButton("Xem trên mô hình") { s.selected = id; s.homeTab = 0; while (s.screen != Screen.Home && s.stack.size > 1) s.back() }
                    SideButton("Xóa ảnh", danger = true) { delete = true }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(ph.shareApproved, { v -> s.act { updatePhoto(id) { it.copy(shareApproved = v) } } })
                    Text("Đã xem lại, được phép đưa ảnh này vào tệp xuất")
                }
            }
        }
    }
    if (adding) Sheet("Gắn thêm số đo", { adding = false }) {
        val have = ph.dims.map { it.edgeId }.toSet()
        val list = p.edges.filter { it.id !in have && p.frameOf(it) == ph.frameId }
        Note("Chỉ dùng khi điểm đo và ảnh cùng hệ tọa độ. Chú thích được ghi là bổ sung sau khi chụp.")
        if (list.isEmpty()) Note("Không còn đoạn nào khác trong cùng khu vực.")
        for (e in list) {
            val (pts, ds, why) = PhotoLinker.link(p, listOf(e), ph.camera!!, addedLater = true)
            Card(if (ds.isEmpty()) null else ({
                adding = false
                s.act { updatePhoto(id, "Gắn thêm ${e.id} vào ảnh ${ph.code}") { x -> x.copy(points = (x.points + pts).distinctBy { it.id }, dims = x.dims + ds, objectIds = (x.objectIds + listOfNotNull(e.objectId)).distinct(), reference = false) } }
            })) { Text("${e.id} · ${p.label(e)}"); if (ds.isEmpty()) Note(why.joinToString(), Tone.Warn) else if (pts.any { it.state == EndState.UNKNOWN_DEPTH }) Note("Chưa kiểm tra che khuất, hãy nhìn lại sau khi gắn") }
        }
    }
    if (note) Ask("Ghi chú ảnh ${ph.code}", "Ghi chú", ph.note, onNo = { note = false }) { v -> note = false; s.act { updatePhoto(id) { it.copy(note = v.trim()) } } }
    if (delete) Confirm("Xóa ảnh ${ph.code}?", "Số đo được giữ nguyên. Ảnh không khôi phục được.", "Xóa ảnh", true, { delete = false }) { delete = false; leave(s); s.deletePhoto(id) }
}

private enum class Kind(val text: String, val ext: String, val mime: String) {
    PDF("PDF báo cáo hiện trường", "pdf", "application/pdf"), PHOTO_DIM("Ảnh có kích thước", "png", "image/png"),
    PHOTO_RAW("Ảnh gốc", "jpg", "image/jpeg"), MODEL("Ảnh mô hình nền sạch", "png", "image/png"),
}

@Composable
fun ExportScreen(s: AppState) {
    val p = s.project ?: return
    val ctx = LocalContext.current
    var kind by remember { mutableStateOf(Kind.PDF) }
    var frames by remember { mutableStateOf(p.frames.map { it.id }.toSet()) }
    var photos by remember { mutableStateOf(p.photos.filter { it.shareApproved }.map { it.id }.toSet()) }
    var one by remember { mutableStateOf(p.photos.firstOrNull { it.shareApproved }?.id) }
    var flagged by remember { mutableStateOf(true) }
    var view by remember { mutableStateOf(PhotoView.UPDATED) }
    var ready by remember { mutableStateOf<File?>(null) }
    var pages by remember { mutableStateOf<List<Bitmap>>(emptyList()) }
    fun stale() { ready = null; pages = emptyList() }
    val name = "DoNha3D_" + p.name.replace(Regex("[^\\p{L}\\p{N}]+"), "_").trim('_').take(40)

    val saver = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val uri: Uri? = r.data?.data; val f = ready
        if (uri != null && f != null) s.io({ ctx.contentResolver.openOutputStream(uri, "wt")!!.use { o -> f.inputStream().use { it.copyTo(o) } } }) { s.message = if (it.isSuccess) "Đã lưu tệp. Bản này nằm ngoài vùng bảo vệ của app." else "Chưa lưu được tệp" }
    }

    fun make() {
        s.busy = "Đang tạo tệp"
        val k = kind
        s.io({
            val dir = File(ctx.cacheDir, "chiase").apply { deleteRecursively(); mkdirs() }
            val f = File(dir, "$name.${k.ext}")
            f.outputStream().use { writeExport(s, p, k, frames, photos, p.photo(one), flagged, view, it) }
            f to if (k == Kind.PDF) pdfPages(f) else listOf(android.graphics.BitmapFactory.decodeFile(f.path))
        }) { r ->
            s.busy = null
            r.onSuccess { ready = it.first; pages = it.second }.onFailure { s.message = "Không tạo được tệp: ${it.message ?: it.javaClass.simpleName}" }
        }
    }

    Column(Modifier.fillMaxSize()) {
        TopBar("Xuất kết quả", { leave(s) })
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(16.dp), Arrangement.spacedBy(10.dp)) {
            Choices(Kind.entries, kind, { it.text }) { kind = it; stale() }
            if (kind == Kind.PDF || kind == Kind.MODEL) {
                Text("Khu vực"); p.frames.forEach { f -> Check(f.name, f.id in frames) { frames = if (it) frames + f.id else frames - f.id; stale() } }
            }
            if (kind != Kind.MODEL) {
                Text("Ảnh được phép chia sẻ")
                if (p.photos.isEmpty()) Note("Dự án chưa có ảnh.")
                p.photos.forEach { ph ->
                    val on = if (kind == Kind.PDF) ph.id in photos else one == ph.id
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(on, { v -> if (kind == Kind.PDF) photos = if (v) photos + ph.id else photos - ph.id else one = ph.id; stale() }, enabled = ph.shareApproved)
                        Text(ph.code + " · " + ph.scope.text + if (ph.shareApproved) "" else " (chưa duyệt)", Modifier.weight(1f))
                        if (!ph.shareApproved) SideButton("Xem và duyệt") { s.go(Screen.PhotoView(ph.id)) }
                    }
                }
                Note("Chỉ ảnh bạn đã xem lại mới xuất được. Không chọn ảnh thì tệp chỉ có hình học và số liệu.")
            }
            if (kind == Kind.PDF || kind == Kind.PHOTO_DIM) { Text("Số liệu trên ảnh"); Choices(PhotoView.entries, view, { it.text }) { view = it; stale() } }
            if (kind == Kind.PDF) Check("Kèm cả đoạn cần kiểm tra", flagged) { flagged = it; stale() }
            Note(DISCLAIMER, Tone.Warn)
            pages.forEachIndexed { i, b -> if (pages.size > 1) Note("Trang ${i + 1}"); Image(b.asImageBitmap(), "Xem trước trang ${i + 1}", Modifier.fillMaxWidth()) }
        }
        Row(Modifier.fillMaxWidth().background(Color.White).padding(12.dp).navigationBarsPadding(), Arrangement.spacedBy(10.dp)) {
            val f = ready
            if (f == null) MainButton("Tạo và xem trước", Modifier.weight(1f), enabled = if (kind == Kind.PDF || kind == Kind.MODEL) frames.isNotEmpty() else p.photo(one)?.shareApproved == true) { make() }
            else {
                SideButton("Chia sẻ", Modifier.weight(1f)) {
                    val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.chiase", f)
                    val i = Intent(Intent.ACTION_SEND).setType(kind.mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    i.clipData = android.content.ClipData.newRawUri(null, uri)
                    ctx.startActivity(Intent.createChooser(i, "Chia sẻ ${kind.text}"))
                }
                MainButton("Lưu tệp", Modifier.weight(1.4f)) { saver.launch(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(kind.mime).putExtra(Intent.EXTRA_TITLE, f.name)) }
            }
        }
    }
}

@Composable
private fun Check(text: String, on: Boolean, change: (Boolean) -> Unit) = Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(on, change); Text(text) }

private fun writeExport(s: AppState, p: Project, k: Kind, frames: Set<String>, photos: Set<String>, one: Photo?, flagged: Boolean, view: PhotoView, out: OutputStream) {
    // Kiểm tra lại lần cuối: ảnh chưa duyệt không bao giờ rời khỏi app.
    val allowed = p.photos.filter { it.shareApproved }.map { it.id }.toSet()
    fun clean(ph: Photo): Bitmap { check(ph.id in allowed) { "Ảnh ${ph.code} chưa được duyệt" }; return Raster.redact(s.decode(p.id, ph.id, 2048), ph.redactions) }
    when (k) {
        Kind.PDF -> Report(p, ReportOptions(frames, photos intersect allowed, flagged, view)) { s.decode(p.id, it.id, 1600) }.write(out)
        Kind.PHOTO_RAW -> clean(one!!).compress(Bitmap.CompressFormat.JPEG, 94, out)
        Kind.PHOTO_DIM -> Raster.annotate(p, one!!, clean(one), view).compress(Bitmap.CompressFormat.PNG, 100, out)
        Kind.MODEL -> Raster.model(p, frames.first(), SceneView(), 1600, 1200).compress(Bitmap.CompressFormat.PNG, 100, out)
    }
}

private fun pdfPages(f: File): List<Bitmap> = PdfRenderer(ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)).use { r ->
    (0 until min(r.pageCount, 20)).map { i ->
        r.openPage(i).use { pg -> Bitmap.createBitmap(pg.width * 2, pg.height * 2, Bitmap.Config.ARGB_8888).also { it.eraseColor(android.graphics.Color.WHITE); pg.render(it, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY) } }
    }
}
