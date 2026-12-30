package vn.donha3d.app

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Tab
import androidx.compose.material3.PrimaryScrollableTabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import vn.donha3d.core.CheckKind
import vn.donha3d.core.CheckMeasure
import vn.donha3d.core.DimKind
import vn.donha3d.core.Fmt
import vn.donha3d.core.Geo
import vn.donha3d.core.Layers
import vn.donha3d.core.LengthUnit
import vn.donha3d.core.MObject
import vn.donha3d.core.ObjType
import vn.donha3d.core.Photo
import vn.donha3d.core.PointSource
import vn.donha3d.core.Prim
import vn.donha3d.core.Project
import vn.donha3d.core.SceneRenderer
import vn.donha3d.core.SceneView
import vn.donha3d.core.Vec2
import vn.donha3d.core.Vec3

@Composable
fun ProjectsScreen(s: AppState) {
    var creating by remember { mutableStateOf(false) }
    var menu by remember { mutableStateOf<ProjectMeta?>(null) }
    var deleting by remember { mutableStateOf<ProjectMeta?>(null) }
    Column(Modifier.fillMaxSize()) {
        TopBar("Đo Nhà 3D", null) { BarAction("Thông tin") { s.go(Screen.About) } }
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (s.projects.isEmpty()) item {
                Card {
                    Text("Chưa có công trình nào", fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Note("Tạo công trình rồi đo bằng camera. Muốn xem thử trước, mở dự án mẫu với số liệu giả lập.")
                    SideButton("Tạo dự án mẫu (giả lập)") { s.createSample() }
                }
            }
            items(s.projects, key = { it.id }) { p ->
                Card({ if (!p.broken) s.open(p.id) else s.message = "Không giải mã được dự án này trên máy" }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(p.name, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                            if (p.simulated) Text("DỮ LIỆU GIẢ LẬP", color = Tone.Bad, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                            Note("${p.edges} đoạn · ${p.photos} ảnh · ${if (p.version > 0) "phiên bản ${p.version}" else "đang đo"}\n${dateText(p.updatedAt)}")
                        }
                        TextButton({ menu = p }) { Text("Tùy chọn") }
                    }
                }
            }
        }
        MainButton("+ Công trình mới", Modifier.fillMaxWidth().padding(16.dp).navigationBarsPadding()) { creating = true }
    }
    if (creating) {
        var name by remember { mutableStateOf("") }
        var who by remember { mutableStateOf("") }
        Sheet("Công trình mới", { creating = false }) {
            Field("Tên công trình", name) { name = it }
            Field("Người đo (không bắt buộc)", who) { who = it }
            MainButton("Tạo công trình", Modifier.fillMaxWidth()) { creating = false; s.create(name, who) }
        }
    }
    menu?.let { p ->
        Sheet(p.name, { menu = null }) {
            SideButton("Tạo bản sao", Modifier.fillMaxWidth(), enabled = !p.broken) {
                menu = null; s.busy = "Đang sao chép"
                s.io({ s.store.duplicate(p.id, java.util.UUID.randomUUID().toString(), p.name + " (bản sao)", System.currentTimeMillis()) }) { r -> s.busy = null; if (r.isFailure) s.message = "Chưa sao chép được"; s.refresh() }
            }
            SideButton("Xóa công trình", Modifier.fillMaxWidth(), danger = true) { menu = null; deleting = p }
        }
    }
    deleting?.let { p ->
        Confirm("Xóa “${p.name}”?", "Xóa ${p.edges} đoạn đo và ${p.photos} ảnh khỏi máy. Không thể khôi phục.", "Xóa hẳn", true, { deleting = null }) {
            deleting = null
            s.io({ s.store.delete(p.id) }) { s.refresh() }
        }
    }
}

@Composable
fun HomeScreen(s: AppState) {
    val p = s.project ?: return
    var info by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        TopBar(p.name, { leave(s) }) { BarAction("Sửa") { info = true } }
        if (p.simulated) Text("DỮ LIỆU GIẢ LẬP, không phải kết quả đo thực địa", Modifier.fillMaxWidth().background(Tone.Bad).padding(8.dp), color = Color.White, fontSize = 14.sp)
        val warn = p.edges.count { p.edgeWarnings(it).isNotEmpty() } + p.faces.count { p.faceWarnings(it).isNotEmpty() }
        PrimaryScrollableTabRow(s.homeTab, containerColor = Color.White, edgePadding = 0.dp) {
            listOf("Mô hình", "Kích thước", "Ảnh ${p.photos.size}", "Đối tượng", "Cảnh báo $warn").forEachIndexed { i, t ->
                Tab(s.homeTab == i, { s.homeTab = i }, text = { Text(t, fontSize = 15.sp) })
            }
        }
        Box(Modifier.weight(1f)) {
            when (s.homeTab) { 0 -> ModelTab(s, p); 1 -> TableTab(s, p); 2 -> PhotosTab(s, p); 3 -> ObjectsTab(s, p); else -> WarningsTab(p) }
        }
        Row(Modifier.fillMaxWidth().background(Color.White).padding(12.dp).navigationBarsPadding(), Arrangement.spacedBy(10.dp)) {
            SideButton("Xuất", Modifier.weight(1f).height(56.dp), enabled = p.edges.isNotEmpty() || p.photos.isNotEmpty()) { s.go(Screen.Export) }
            MainButton(if (p.points.isEmpty()) "Bắt đầu đo" else "Đo tiếp", Modifier.weight(1.6f)) { s.go(Screen.Measure) }
        }
    }
    if (info) {
        var name by remember { mutableStateOf(p.name) }
        var who by remember { mutableStateOf(p.surveyor) }
        var note by remember { mutableStateOf(p.note) }
        var unit by remember { mutableStateOf(p.unit) }
        Sheet("Thông tin công trình", { info = false }) {
            Field("Tên công trình", name) { name = it }
            Field("Người đo", who) { who = it }
            Field("Ghi chú", note) { note = it }
            Text("Đơn vị hiển thị"); Choices(LengthUnit.entries, unit, { it.symbol }) { unit = it }
            MainButton("Lưu", Modifier.fillMaxWidth()) { info = false; s.act { updateInfo("Sửa thông tin công trình") { it.copy(name = name.trim().ifEmpty { it.name }, surveyor = who.trim(), note = note.trim(), unit = unit) } } }
            SideButton("Hoàn tất dự án, lưu phiên bản ${p.version + 1}", Modifier.fillMaxWidth()) { info = false; s.finish() }
            Text("Lịch sử gần đây", fontWeight = FontWeight.Bold)
            p.history.takeLast(15).reversed().forEach { Note("${dateText(it.at)}  ${it.text}") }
        }
    }
}

@Composable
private fun ModelTab(s: AppState, p: Project) {
    var view by remember { mutableStateOf(SceneView()) }
    var layers by remember { mutableStateOf(Layers()) }
    var frame by remember { mutableStateOf(p.frames.firstOrNull()?.id) }
    if (p.points.isEmpty()) return Box(Modifier.fillMaxSize().padding(24.dp), Alignment.Center) { Note("Mô hình sẽ hiện ở đây sau khi bạn đặt những điểm đầu tiên. Vùng chưa đo để trống.") }
    val density = LocalDensity.current
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 6.dp), Arrangement.spacedBy(8.dp)) {
            SideButton("Phối cảnh") { view = SceneView() }
            SideButton("Mặt bằng") { view = SceneView.TOP }
            SideButton(if (layers.faces) "Khung dây" else "Tô mặt") { layers = layers.copy(faces = !layers.faces) }
            SideButton(if (layers.labels) "Ẩn nhãn" else "Hiện nhãn") { layers = layers.copy(labels = !layers.labels) }
            if (p.frames.size > 1) p.frames.forEach { f -> SideButton((if (frame == f.id) "● " else "") + f.name) { frame = f.id } }
        }
        val prims = remember { mutableStateOf<List<Prim>>(emptyList()) }
        val latest = rememberUpdatedState(prims.value)
        Canvas(
            Modifier.weight(1f).fillMaxWidth().background(Color.White).clipToBounds()
                .pointerInput(Unit) {
                    detectTransformGestures { _, pan, zoom, _ ->
                        val free = view.perspective
                        // Một ngón xoay, hai ngón phóng to và dời.
                        view = if (zoom == 1f && free) view.copy(yawDeg = view.yawDeg - pan.x * 0.35, pitchDeg = (view.pitchDeg + pan.y * 0.3).coerceIn(-20.0, 90.0))
                        else view.copy(zoom = (view.zoom * zoom).coerceIn(0.3, 12.0), panX = view.panX + pan.x, panY = view.panY + pan.y)
                    }
                }
                .pointerInput(Unit) { detectTapGestures { o -> s.selected = SceneRenderer.pick(latest.value, Vec2(o.x.toDouble(), o.y.toDouble()), with(density) { 24.dp.toPx().toDouble() }) } },
        ) {
            val r = SceneRenderer.render(p, frame, view, size.width.toDouble(), size.height.toDouble(), PrimPainter.measure, layers, setOfNotNull(s.selected), textSize = 13.dp.toPx().toDouble())
            prims.value = r.prims
            drawIntoCanvas { PrimPainter.draw(it.nativeCanvas, r.prims) }
        }
        s.selected?.let { SelectionBar(s, p, it) } ?: Note("Một ngón để xoay, hai ngón để phóng to. Chạm vào cạnh, mặt hoặc máy ảnh để xem số liệu và ảnh.", modifier = Modifier.background(Color.White).fillMaxWidth().padding(12.dp))
    }
}

@Composable
private fun SelectionBar(s: AppState, p: Project, id: String) {
    val e = p.edge(id); val f = p.face(id); val ph = p.photo(id); val pt = p.point(id)
    var edit by remember(id) { mutableStateOf(false) }
    val objId = e?.objectId ?: f?.objectId
    val linked = p.photos.filter { x -> x.id == id || x.dims.any { it.edgeId == id } || (objId != null && objId in x.objectIds) }
    Column(Modifier.fillMaxWidth().background(Color.White).padding(12.dp), Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(
                    when { e != null -> p.label(e); f != null -> "Mặt ${f.name} · ${p.faceReport(f).netArea?.let(Fmt::area) ?: "chưa tính được"}"; pt != null -> "Điểm ${pt.name} · ${pt.source.text}"; ph != null -> "Ảnh ${ph.code} · ${ph.scope.text}"; else -> "" },
                    fontSize = 17.sp, fontWeight = FontWeight.Bold,
                )
                if (e != null) p.segment(e).let { Note("Đoạn ${p.edgeName(e)}: 3D ${Fmt.length(it.length3d, p.unit)}, ngang ${Fmt.length(it.lengthHorizontal, p.unit)}, chênh cao ${Fmt.signedLength(it.dz, p.unit)}, nghiêng ${Fmt.angle(it.inclinationDeg)}") }
            }
            if (ph == null) SideButton("Chi tiết") { edit = true }
        }
        if (linked.isNotEmpty()) Row(Modifier.horizontalScroll(rememberScrollState()), Arrangement.spacedBy(8.dp)) { linked.forEach { Thumb(s, p.id, it, 72) { s.go(Screen.PhotoView(it.id)) } } }
    }
    if (edit) ItemSheet(s, id) { edit = false }
}

@Composable
fun Thumb(s: AppState, projectId: String, ph: Photo, size: Int, onClick: () -> Unit) {
    var img by remember(ph.id) { mutableStateOf<ImageBitmap?>(null) }
    LaunchedEffect(ph.id) { s.io({ s.decode(projectId, ph.id, 300) }) { r -> img = r.getOrNull()?.asImageBitmap() } }
    Column(Modifier.width(size.dp).clickable(onClick = onClick), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(size.dp).clip(RoundedCornerShape(10.dp)).background(Color(0xFFDDE3E9))) { img?.let { Image(it, "Ảnh ${ph.code}", Modifier.fillMaxSize(), contentScale = ContentScale.Crop) } }
        Text(ph.code + if (ph.reference) " (tk)" else "", fontSize = 13.sp)
    }
}

@Composable
private fun TableTab(s: AppState, p: Project) {
    var open by remember { mutableStateOf<String?>(null) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (p.edges.isEmpty()) item { Note("Chưa có đoạn đo nào.") }
        p.edges.groupBy { p.frames.first { f -> f.id == p.frameOf(it) } }.forEach { (f, list) ->
            item(f.id) { Text("${f.name} · tổng ${Fmt.length(p.totalUniqueLength(f.id), p.unit)}", fontWeight = FontWeight.Bold, fontSize = 16.sp) }
            items(list, key = { it.id }) { e ->
                val w = p.edgeWarnings(e)
                Card({ s.selected = e.id; open = e.id }, s.selected == e.id) {
                    Row {
                        Text("${e.id}  ${p.obj(e.objectId)?.let { "${it.type.text} ${it.code}" } ?: p.edgeName(e)}", Modifier.weight(1f), fontSize = 16.sp)
                        Text("${e.kind.short} ${Fmt.length(p.value(e), p.unit)}", fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    }
                    Note("${p.edgeName(e)} · ${p.edgeSource(e).text} · " + if (w.isEmpty()) "không cảnh báo" else "cần kiểm tra", if (w.isEmpty()) Tone.Muted else Tone.Warn)
                }
            }
        }
        if (p.faces.isNotEmpty()) item { Text("Diện tích", fontWeight = FontWeight.Bold, fontSize = 16.sp) }
        items(p.faces, key = { it.id }) { f ->
            val r = p.faceReport(f)
            Card({ s.selected = f.id; open = f.id }, s.selected == f.id) {
                Row { Text("${f.id}  Mặt ${f.name}", Modifier.weight(1f), fontSize = 16.sp); Text(r.netArea?.let(Fmt::area) ?: "—", fontSize = 18.sp, fontWeight = FontWeight.Bold) }
                Note("Chu vi ${Fmt.length(r.perimeter, p.unit)} · ${p.obj(f.objectId)?.title ?: "chưa xếp đối tượng"}")
            }
        }
    }
    open?.let { ItemSheet(s, it) { open = null } }
}

@Composable
private fun PhotosTab(s: AppState, p: Project) = LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    if (p.photos.isEmpty()) item { Note("Chưa có ảnh. Trong lúc đo, bấm nút máy ảnh để chụp kèm số đo.") }
    items(p.photos.reversed(), key = { it.id }) { ph ->
        Card({ s.go(Screen.PhotoView(ph.id)) }) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Thumb(s, p.id, ph, 84) { s.go(Screen.PhotoView(ph.id)) }
                Column {
                    Text(if (ph.reference) "Ảnh tham khảo" else "${ph.scope.text} · ${ph.dims.size} kích thước", fontWeight = FontWeight.Bold)
                    Note(ph.objectIds.mapNotNull { p.obj(it)?.title }.joinToString(", ").ifEmpty { "Chưa gắn đối tượng" } + "\n" + dateText(ph.takenAt))
                    if (ph.shareApproved) Note("Được phép chia sẻ", Tone.Ok)
                }
            }
        }
    }
}

@Composable
private fun ObjectsTab(s: AppState, p: Project) {
    var editing by remember { mutableStateOf<MObject?>(null) }
    var adding by remember { mutableStateOf(false) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item { SideButton("+ Thêm đối tượng") { adding = true } }
        p.objects.groupBy { it.zone.ifBlank { "Chưa xếp khu vực" } }.forEach { (z, list) ->
            item(z) { Text(z, fontWeight = FontWeight.Bold) }
            items(list, key = { it.id }) { o ->
                Card({ editing = o }) {
                    Text(o.title, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    val es = p.edges.filter { it.objectId == o.id }
                    Note(es.joinToString("\n") { "${it.id}  ${it.kind.text} ${Fmt.length(p.value(it), p.unit)}" }.ifEmpty { "Chưa có số đo" })
                    val ph = p.photos.filter { o.id in it.objectIds }
                    if (ph.isNotEmpty()) Row(Modifier.horizontalScroll(rememberScrollState()), Arrangement.spacedBy(8.dp)) { ph.forEach { Thumb(s, p.id, it, 64) { s.go(Screen.PhotoView(it.id)) } } }
                }
            }
        }
    }
    if (adding) ObjectSheet(s, null, { adding = false }) {}
    editing?.let { ObjectSheet(s, it, { editing = null }) {} }
}

@Composable
fun ObjectSheet(s: AppState, o: MObject?, onClose: () -> Unit, onCreated: (MObject) -> Unit) {
    var type by remember { mutableStateOf(o?.type ?: ObjType.COLUMN) }
    var name by remember { mutableStateOf(o?.name.orEmpty()) }
    var zone by remember { mutableStateOf(o?.zone ?: s.project?.objects?.lastOrNull()?.zone.orEmpty()) }
    Sheet(o?.title ?: "Đối tượng mới", onClose) {
        if (o == null) Choices(ObjType.entries, type, { it.text }) { type = it }
        Field("Tên gọi (không bắt buộc)", name) { name = it }
        Field("Tầng, phòng hoặc khu vực", zone) { zone = it }
        MainButton("Lưu", Modifier.fillMaxWidth()) {
            onClose()
            if (o == null) s.act { onCreated(addObject(type, name, zone)) } else s.act { updateObject(o.copy(name = name.trim(), zone = zone.trim())) }
        }
        if (o != null) SideButton("Bỏ nhóm, giữ nguyên số đo", Modifier.fillMaxWidth(), danger = true) { onClose(); s.act { deleteObject(o.id) } }
    }
}

@Composable
private fun WarningsTab(p: Project) = LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    item { Note(DISCLAIMER + " App chưa có dữ liệu kiểm chứng để nêu sai số ±mm.") }
    items(p.edges.filter { p.edgeWarnings(it).isNotEmpty() }) { e -> Card { Text("${e.id} · ${p.label(e)}", fontWeight = FontWeight.Bold); p.edgeWarnings(e).forEach { Note(it, Tone.Warn) } } }
    items(p.faces.filter { p.faceWarnings(it).isNotEmpty() }) { f -> Card { Text("${f.id} · Mặt ${f.name}", fontWeight = FontWeight.Bold); p.faceWarnings(f).forEach { Note(it, Tone.Warn) } } }
    items(p.frames.filter { !it.aligned }) { f -> Card { Text(f.name, fontWeight = FontWeight.Bold); Note("Tọa độ độc lập, chưa ghép với khu vực khác", Tone.Warn) } }
    items(p.closures.reversed()) { c -> Card { Text("Kiểm tra lại mốc ${c.pointName}: lệch ${Fmt.number(c.delta.length, 3)} m", fontWeight = FontWeight.Bold); Note("Ngang ${Fmt.number(c.delta.horizontal, 3)} m, cao ${Fmt.number(c.delta.z, 3)} m · ${dateText(c.at)}") } }
}

/** Xem và sửa một điểm, đoạn hoặc mặt. */
@Composable
fun ItemSheet(s: AppState, id: String, onRepeat: ((String) -> Unit)? = null, onClose: () -> Unit) {
    val p = s.project ?: return
    val e = p.edge(id); val f = p.face(id); val pt = p.point(id)
    var delete by remember { mutableStateOf(false) }
    var checking by remember { mutableStateOf(false) }
    var newObject by remember { mutableStateOf(false) }
    var moving by remember { mutableStateOf<Vec3?>(null) }
    val setObject = { oid: String? ->
        if (e != null) s.act { updateEdge(id, "Xếp ${e.id} vào đối tượng") { it.copy(objectId = oid) } } else s.act { updateFace(id, "Xếp $id vào đối tượng") { it.copy(objectId = oid) } }
    }
    Sheet(if (e != null) "${e.id} · ${p.label(e)}" else if (f != null) "${f.id} · Mặt ${f.name}" else "Điểm ${pt?.name.orEmpty()}", onClose) {
        if (e != null) {
            val seg = p.segment(e)
            Note("Dài 3D ${Fmt.length(seg.length3d, p.unit)}\nDài ngang ${Fmt.length(seg.lengthHorizontal, p.unit)}\nChênh cao ${Fmt.signedLength(seg.dz, p.unit)}\nGóc nghiêng ${Fmt.angle(seg.inclinationDeg)}\nNguồn: ${p.edgeSource(e).text}")
            p.edgeWarnings(e).forEach { Note(it, Tone.Warn) }
            Text("Đây là kích thước gì?"); Choices(DimKind.entries, e.kind, { it.text }) { k -> s.act { updateEdge(id, "${e.id}: ${k.text}") { it.copy(kind = k) } } }
            for (c in e.checks) Note("${c.kind.text}: ${Fmt.length(c.value, p.unit, true)}, chênh ${Fmt.length(p.value(e) - c.value, p.unit, true)}")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SideButton("Nhập số đối chứng") { checking = true }
                if (onRepeat != null) SideButton("Đo lặp bằng AR") { onClose(); onRepeat(id) }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SideButton(if (e.flagged) "Bỏ dấu đo lại" else "Đánh dấu đo lại") { s.act { updateEdge(id, "${e.id}: đổi dấu đo lại") { it.copy(flagged = !it.flagged) } } }
                SideButton(if (p.xAxisEdgeId == id) "Bỏ làm trục X" else "Làm trục X") { s.act { updateInfo("Đổi hướng trục X khi trình bày") { it.copy(xAxisEdgeId = if (it.xAxisEdgeId == id) null else id) } } }
            }
        }
        if (f != null) {
            val r = p.faceReport(f)
            Note("Diện tích gộp ${r.grossArea?.let(Fmt::area) ?: "—"}\nÔ cửa ${Fmt.area(r.openingArea)}\nCòn lại ${r.netArea?.let(Fmt::area) ?: "—"}\nChu vi ${Fmt.length(r.perimeter, p.unit)}\nĐỉnh lệch khỏi mặt phẳng tối đa ${Fmt.length(r.maxDeviation, p.unit)}")
            f.loop.indices.forEach { i ->
                val a = p.point(f.loop[(i + f.loop.size - 1) % f.loop.size])!!; val v = p.point(f.loop[i])!!; val b = p.point(f.loop[(i + 1) % f.loop.size])!!
                Note("Góc ${v.name}: ${Fmt.angle(Geo.angleDeg(a.pos, v.pos, b.pos))}")
            }
            p.faceWarnings(f).forEach { Note(it, Tone.Warn) }
        }
        if (e != null || f != null) {
            Text("Thuộc đối tượng")
            Choices(listOf<MObject?>(null) + p.objects, p.obj(e?.objectId ?: f?.objectId), { it?.let { o -> "${o.type.text} ${o.code}" } ?: "Chưa xếp" }) { setObject(it?.id) }
            SideButton("+ Đối tượng mới") { newObject = true }
        }
        if (pt != null) {
            val d = p.displayPos(pt)
            Note("X ${Fmt.number(d.x, 3)}  Y ${Fmt.number(d.y, 3)}  Z ${Fmt.number(d.z, 3)} (mét)\nNguồn: ${pt.source.text}" + (if (pt.source == PointSource.AR) " · ${pt.surface.text}" else "") + (pt.quality?.distance?.let { "\nĐo từ khoảng cách ${Fmt.number(it, 1)} m, tản mẫu ${Fmt.number((pt.quality!!.spread ?: 0.0) * 100, 1)} cm (độ ổn định, không phải sai số)" } ?: ""))
            var name by remember { mutableStateOf(pt.name) }
            Field("Tên điểm", name) { name = it }
            if (name != pt.name) SideButton("Lưu tên") { s.act { renamePoint(id, name) } }
            Text("Dịch điểm (mét)")
            var dx by remember { mutableStateOf("0") }; var dy by remember { mutableStateOf("0") }; var dz by remember { mutableStateOf("0") }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Field("ΔX", dx, true, Modifier.weight(1f)) { dx = it }; Field("ΔY", dy, true, Modifier.weight(1f)) { dy = it }; Field("ΔZ", dz, true, Modifier.weight(1f)) { dz = it } }
            SideButton("Xem ảnh hưởng rồi dịch") {
                val v = listOf(dx, dy, dz).map(Fmt::parse)
                if (v.any { it == null }) s.message = "Hãy nhập số, ví dụ 0,05" else moving = Vec3(v[0]!!, v[1]!!, v[2]!!)
            }
        }
        SideButton("Xóa", danger = true) { delete = true }
    }
    if (checking && e != null) {
        var kind by remember { mutableStateOf(CheckKind.TAPE) }
        var v by remember { mutableStateOf("") }
        Sheet("Số đối chứng cho ${e.id}", { checking = false }) {
            Choices(listOf(CheckKind.TAPE, CheckKind.LASER), kind, { it.text }) { kind = it }
            Field("Chiều dài thật (mét)", v, true) { v = it }
            Note("Số này chỉ dùng để so sánh. Hình học đã đo không tự thay đổi.")
            MainButton("Lưu", Modifier.fillMaxWidth()) {
                val x = Fmt.parse(v)
                if (x == null || x <= 0) s.message = "Hãy nhập số lớn hơn 0, ví dụ 3,02"
                else { checking = false; s.act { updateEdge(id, "${e.id}: đối chứng ${kind.text} ${Fmt.number(x, 3)} m") { it.copy(checks = it.checks + CheckMeasure(kind, x, System.currentTimeMillis())) } } }
            }
        }
    }
    if (newObject) ObjectSheet(s, null, { newObject = false }) { setObject(it.id) }
    moving?.let { d -> if (pt != null) MoveConfirm(s, pt.id, pt.pos + d, { moving = null }) { moving = null; s.act { movePoint(pt.id, pt.pos + d, PointSource.MANUAL) } } }
    if (delete) {
        val hit = if (pt != null) s.editor!!.impactOf(id) else null
        Confirm("Xóa ${if (pt != null) "điểm ${pt.name}" else id}?", if (hit != null) "Sẽ xóa kèm ${hit.edges.size} đoạn và ${hit.faces.size} mặt dùng điểm này. Có thể hoàn tác trong phiên này." else if (e != null) "Mặt nào dùng đoạn này cũng bị xóa. Có thể hoàn tác trong phiên này." else "Các đoạn quanh mặt được giữ lại.", "Xóa", true, { delete = false }) {
            delete = false; onClose(); s.selected = null
            s.act { if (pt != null) deletePoint(id) else if (e != null) deleteEdge(id) else deleteFace(id) }
        }
    }
}

/** Cho xem đoạn và mặt nào đổi trước khi dịch một đỉnh dùng chung. */
@Composable
fun MoveConfirm(s: AppState, pointId: String, to: Vec3, onNo: () -> Unit, onYes: () -> Unit) {
    val p = s.project ?: return
    val pt = p.point(pointId) ?: return
    val next = p.copy(points = p.points.map { if (it.id == pointId) it.copy(pos = to) else it })
    val hit = s.editor!!.impactOf(pointId)
    val lines = hit.edges.map { "${it.id} ${p.edgeName(it)}: ${Fmt.length(p.value(it), p.unit)} → ${Fmt.length(next.value(it), p.unit)}" } +
        hit.faces.map { f -> "Mặt ${f.name}: ${p.faceReport(f).netArea?.let(Fmt::area) ?: "—"} → ${next.faceReport(f).netArea?.let(Fmt::area) ?: "—"}" }
    Confirm("Dịch điểm ${pt.name} ${Fmt.number((to - pt.pos).length, 3)} m?", lines.joinToString("\n").ifEmpty { "Không có đoạn hay mặt nào dùng điểm này." }, "Cập nhật đồng bộ", false, onNo, onYes)
}

@Composable
fun AboutScreen(s: AppState, toggleLock: () -> Unit) {
    val ctx = LocalContext.current
    fun link(u: String) = runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u))) }.onFailure { s.message = "Máy không có ứng dụng mở liên kết" }
    Column(Modifier.fillMaxSize()) {
        TopBar("Thông tin và bảo mật", { leave(s) })
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp).navigationBarsPadding(), Arrangement.spacedBy(10.dp)) {
            Card {
                Text("Khóa ứng dụng", fontWeight = FontWeight.Bold)
                Note("Yêu cầu vân tay, khuôn mặt hoặc mã khóa màn hình mỗi lần mở lại, đồng thời ẩn nội dung khỏi danh sách ứng dụng gần đây.")
                SideButton(if (s.lockEnabled) "Tắt khóa" else "Bật khóa") { toggleLock() }
            }
            Card {
                Text("Dữ liệu ở đâu?", fontWeight = FontWeight.Bold)
                Note("Số đo và ảnh nằm trong vùng riêng của app, mã hóa AES-GCM, khóa giữ trong Android Keystore. App không xin quyền mạng, không quảng cáo, không theo dõi và bị loại khỏi sao lưu tự động.")
                Note("Gỡ app, xóa dữ liệu app hoặc mất máy là mất dữ liệu chưa xuất. Hãy xuất PDF sau mỗi lần đo quan trọng. Tệp đã xuất ra ngoài có thể bị người khác sao chép.", Tone.Warn)
            }
            Card {
                Text("Google Play Services for AR", fontWeight = FontWeight.Bold)
                Note("Ứng dụng này chạy trên Google Play Services for AR (ARCore), do Google cung cấp và tuân theo Chính sách quyền riêng tư của Google. Đây là dịch vụ hệ thống riêng, có thể tự kết nối mạng để cài đặt và cập nhật. App không dùng Cloud Anchors hay Geospatial API.")
                SideButton("Trang Play Store của dịch vụ") { link("https://play.google.com/store/apps/details?id=com.google.ar.core") }
                SideButton("Chính sách quyền riêng tư của Google") { link("https://policies.google.com/privacy") }
            }
            Card { Text("Giới hạn", fontWeight = FontWeight.Bold); Note(DISCLAIMER + " App không nêu sai số ±mm vì chưa kiểm chứng trên máy của bạn.") }
            SideButton("Tạo dự án mẫu (giả lập)") { s.createSample(); s.message = "Đang tạo, xem ở danh sách công trình" }
            Note("Phiên bản ${BuildConfig.VERSION_NAME}")
        }
    }
}
