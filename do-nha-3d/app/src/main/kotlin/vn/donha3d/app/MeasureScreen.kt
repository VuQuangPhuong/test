package vn.donha3d.app

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.opengl.GLSurfaceView
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.WindowManager
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.google.ar.core.ArCoreApk
import com.google.ar.core.exceptions.UnavailableException
import vn.donha3d.core.AimMode
import vn.donha3d.core.AimResult
import vn.donha3d.core.CheckKind
import vn.donha3d.core.CheckMeasure
import vn.donha3d.core.DimKind
import vn.donha3d.core.Fmt
import vn.donha3d.core.Ink
import vn.donha3d.core.LockedPlane
import vn.donha3d.core.Photo
import vn.donha3d.core.PhotoLinker
import vn.donha3d.core.PhotoScope
import vn.donha3d.core.Prim
import vn.donha3d.core.Project
import vn.donha3d.core.QualityLevel
import vn.donha3d.core.Segment
import vn.donha3d.core.Vec2
import vn.donha3d.core.Vec3

/** Việc mà lần đặt tâm kế tiếp phục vụ. Ngoài [Normal], không việc nào tạo thêm điểm. */
sealed interface AimTask {
    data object Normal : AimTask
    data class Repeat(val edgeId: String, val first: Vec3? = null) : AimTask
    data class Closure(val pointId: String) : AimTask
    data class Relocate(val pointId: String) : AimTask
}

private enum class Pick(val title: String) { CONTINUE("Nối từ điểm cũ"), CLOSE("Khép mặt về đỉnh nào?"), CLOSURE("Kiểm tra lại mốc nào?"), RELOCATE("Đo lại điểm nào?") }

private fun Activity.hasCamera() = ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

@Composable
fun MeasureScreen(s: AppState) {
    val act = LocalActivity.current ?: return
    var granted by remember { mutableStateOf(act.hasCamera()) }
    var asked by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    var paused by remember { mutableStateOf(false) }
    var installAsked by remember { mutableStateOf(false) }
    var attempt by remember { mutableStateOf(0) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted = it; asked = true }
    LaunchedEffect(Unit) { if (!granted) ask.launch(Manifest.permission.CAMERA) }
    if (!granted) return NoAr(s, "Cần quyền camera để đo", "Camera chỉ bật khi bạn mở màn hình đo. Dữ liệu cũ vẫn xem được bình thường.", if (asked) "Mở cài đặt quyền" else "Cấp quyền camera") {
        if (asked && !act.shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)) act.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", act.packageName, null)))
        else ask.launch(Manifest.permission.CAMERA)
    }
    problem?.let { return NoAr(s, "Chưa mở được phiên đo AR", it, "Thử lại") { problem = null; installAsked = false; attempt++ } }

    val engine = remember(attempt) { s.engine() }
    val gl = remember(attempt) {
        GLSurfaceView(act).apply {
            preserveEGLContextOnPause = true
            setEGLContextClientVersion(2)
            setEGLConfigChooser(8, 8, 8, 8, 16, 0)
            setRenderer(engine)
            renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
        }
    }

    fun start() {
        try {
            // Có thể mở Play Store để cài hoặc cập nhật Google Play Services for AR.
            if (ArCoreApk.getInstance().requestInstall(act, !installAsked) == ArCoreApk.InstallStatus.INSTALL_REQUESTED) { installAsked = true; return }
            engine.displayRotation = ContextCompat.getDisplayOrDefault(act).rotation
            engine.resume()
            gl.onResume()
        } catch (e: Exception) {
            problem = when (e) {
                is com.google.ar.core.exceptions.UnavailableDeviceNotCompatibleException -> "Máy này không hỗ trợ ARCore. Bạn vẫn xem dự án, nhập số đo tay và xuất báo cáo được."
                is com.google.ar.core.exceptions.UnavailableUserDeclinedInstallationException -> "Cần Google Play Services for AR để đo bằng camera."
                is com.google.ar.core.exceptions.UnavailableApkTooOldException -> "Google Play Services for AR cần được cập nhật."
                is com.google.ar.core.exceptions.UnavailableSdkTooOldException -> "Ứng dụng này cần được cập nhật để chạy với bản ARCore trên máy."
                is com.google.ar.core.exceptions.CameraNotAvailableException -> "Camera đang bị ứng dụng khác dùng. Đóng ứng dụng đó rồi thử lại."
                is UnavailableException -> "Google Play Services for AR chưa sẵn sàng (${e.javaClass.simpleName})."
                else -> "Không khởi động được ARCore (${e.javaClass.simpleName}). Máy có thể thiếu Google Play hoặc không hỗ trợ AR. Bạn vẫn xem dự án, nhập số đo tay và xuất báo cáo được."
            }
            s.dropEngine()
        }
    }
    LifecycleResumeEffect(attempt) {
        if (!paused) start()
        onPauseOrDispose { gl.onPause(); engine.pause() }
    }
    DisposableEffect(Unit) {
        val before = act.requestedOrientation
        // Giao diện đo giữ dọc cho thao tác một tay. Ảnh vẫn tự xoay đúng chiều theo trọng lực.
        act.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        act.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose { act.requestedOrientation = before; act.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }
    val ui by engine.ui.collectAsStateWithLifecycle()
    MeasureContent(
        s, ui, paused,
        onConfig = { engine.config = it },
        commit = { aim, done -> engine.commit(aim, done) },
        capture = { pts, done -> engine.capture(pts, done) },
        onPause = { if (!paused) { paused = true; gl.onPause(); engine.pause(); s.flush() } else { paused = false; start() } },
        onRecheck = { engine.confirmRecheck() },
        onNewFrame = { engine.startNewFrame(); s.liveFrame = null; s.act { breakLine() } },
    ) { AndroidView({ gl }, Modifier.fillMaxSize()) }
}

@Composable
private fun NoAr(s: AppState, title: String, text: String, button: String, onClick: () -> Unit) {
    var manual by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        TopBar("Đo", { leave(s) })
        Column(Modifier.padding(16.dp), Arrangement.spacedBy(12.dp)) {
            Text(title, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Note(text)
            MainButton(button, Modifier.fillMaxWidth(), onClick = onClick)
            SideButton("Nhập số đo bằng tay", Modifier.fillMaxWidth()) { manual = true }
            s.project?.let { p -> p.edges.takeLast(5).reversed().forEach { Note("${it.id} · ${p.label(it)}") } }
        }
    }
    if (manual) ManualSheet(s, null) { manual = false }
}

@Composable
private fun ManualSheet(s: AppState, objectId: String?, onClose: () -> Unit) {
    val p = s.project ?: return
    var dx by remember { mutableStateOf("") }; var dy by remember { mutableStateOf("") }; var dz by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf(DimKind.LENGTH) }
    val tail = p.point(s.pen.tail)
    Sheet("Nhập điểm bằng tay", onClose) {
        Note(if (tail == null) "Bắt đầu nét mới. Để trống cả ba ô thì điểm nằm tại gốc của khu vực." else "Độ dời tính từ điểm ${tail.name}, đơn vị mét. X và Y nằm ngang, Z hướng lên.")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Field("X", dx, true, Modifier.weight(1f)) { dx = it }; Field("Y", dy, true, Modifier.weight(1f)) { dy = it }; Field("Z", dz, true, Modifier.weight(1f)) { dz = it } }
        if (tail != null) Choices(DimKind.entries, kind, { it.text }) { kind = it }
        MainButton("+ Đặt điểm nhập tay", Modifier.fillMaxWidth()) {
            val v = listOf(dx, dy, dz).map { if (it.isBlank()) 0.0 else Fmt.parse(it) }
            if (v.any { it == null }) s.message = "Hãy nhập số, ví dụ 3,25" else if (s.addManual(Vec3(v[0]!!, v[1]!!, v[2]!!), objectId, kind, s.liveFrame)) { dx = ""; dy = ""; dz = "" }
        }
        if (tail != null) SideButton("Ngắt nét") { s.act { breakLine() } }
        Note("Điểm nhập tay luôn được ghi nguồn “Nhập tay” trong bảng và báo cáo.")
    }
}

/** Phần nhìn và thao tác của màn hình đo, tách khỏi ARCore để kiểm thử được. */
@Composable
fun MeasureContent(
    s: AppState, ui: ArUi, paused: Boolean, onConfig: (AimConfig) -> Unit, commit: (AimResult, (Result<AimResult>) -> Unit) -> Unit,
    capture: (List<vn.donha3d.core.MPoint>, (Result<Capture>) -> Unit) -> Unit, onPause: () -> Unit, onRecheck: () -> Unit, onNewFrame: () -> Unit, camera: @Composable () -> Unit,
) {
    val p = s.project ?: return
    val view = LocalView.current
    var mode by remember { mutableStateOf(AimMode.FREE) }
    var kind by remember { mutableStateOf(DimKind.LENGTH) }
    var objectId by remember { mutableStateOf<String?>(null) }
    var plane by remember { mutableStateOf<LockedPlane?>(null) }
    var snapOn by remember { mutableStateOf(true) }
    var scope by remember { mutableStateOf(PhotoScope.CURRENT) }
    var task by remember { mutableStateOf<AimTask>(AimTask.Normal) }
    var pick by remember { mutableStateOf<Pick?>(null) }
    var closeTo by remember { mutableStateOf<String?>(null) }
    var sheet by remember { mutableStateOf<String?>(null) }
    var item by remember { mutableStateOf<String?>(null) }
    var working by remember { mutableStateOf(false) }
    var lastPhoto by remember { mutableStateOf<Photo?>(null) }
    var relocated by remember { mutableStateOf<Pair<String, AimResult>?>(null) }
    val density = LocalDensity.current
    val tail = p.point(s.pen.tail)?.takeIf { it.frameId == s.liveFrame }
    val here = p.points.filter { it.frameId == s.liveFrame }
    val aim = ui.aim
    val snap = if (task == AimTask.Normal) ui.snapId?.let(p::point) else null
    LaunchedEffect(paused) { working = false }
    // Cấu hình cho khung hình kế tiếp. Khi đo kiểm tra thì tắt bắt dính và ràng buộc để số đo độc lập.
    SideEffect {
        val normal = task == AimTask.Normal
        onConfig(AimConfig(here, if (normal) mode else AimMode.FREE, if (normal) tail else null, plane, snapOn && normal, with(density) { 26.dp.toPx() }))
    }

    fun place() {
        val a = aim
        if (working) return
        val t = task
        if (t == AimTask.Normal && snap != null) {
            if (s.act { snapTo(snap.id, objectId, kind) }) view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
            return
        }
        if (a == null) { s.message = ui.reason; return }
        working = true
        commit(a) { r ->
            working = false
            val got = r.getOrElse { s.message = it.message; return@commit }
            when (t) {
                AimTask.Normal -> {
                    val ok = s.act {
                        val f = s.liveFrame ?: addFrame().id.also { s.liveFrame = it }
                        placePoint(f, got.pos, got.source, got.surface, mode, got.raw, got.quality, objectId, kind)
                    }
                    if (ok) view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                }
                is AimTask.Repeat -> if (t.first == null) task = t.copy(first = got.pos) else {
                    val e = s.project?.edge(t.edgeId)
                    if (e != null) {
                        val v = e.kind.value(Segment(t.first, got.pos))
                        s.act { updateEdge(e.id, "${e.id}: đo lặp ${Fmt.number(v, 3)} m") { it.copy(checks = it.checks + CheckMeasure(CheckKind.REPEAT_AR, v, System.currentTimeMillis())) } }
                        s.message = "Đo lặp ${e.id}: ${Fmt.length(v, p.unit)}, chênh ${Fmt.length(p.value(e) - v, p.unit)}"
                    }
                    task = AimTask.Normal
                }
                is AimTask.Closure -> { s.act { addClosure(t.pointId, got.pos).let { s.message = "Mốc ${it.pointName} lệch ${Fmt.number(it.delta.length, 2)} m so với lần đầu. Hình học giữ nguyên." } }; task = AimTask.Normal }
                is AimTask.Relocate -> { relocated = t.pointId to got; task = AimTask.Normal }
            }
        }
    }

    fun shoot() {
        if (working) return
        working = true
        capture(here) { r ->
            r.onSuccess { c -> view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); s.addCapture(c, scope, objectId) { ph -> lastPhoto = ph } }
                .onFailure { s.message = (it.message ?: "Chưa chụp được") + ". Nét đo vẫn giữ nguyên." }
            working = false
        }
    }

    val loop = closeTo?.let { id -> s.editor?.let { ed -> runCatching { ed.previewLoop(id) }.getOrNull() } }
    Box(Modifier.fillMaxSize().background(Color(0xFF0D1419))) {
        camera()
        val tapUi = rememberUpdatedState(ui)
        Canvas(
            Modifier.fillMaxSize().pointerInput(Unit) {
                // Không có thao tác chụm: camera luôn ở trường nhìn gốc.
                detectTapGestures { o ->
                    val hit = tapUi.value.points.minByOrNull { (it.value - Vec2(o.x.toDouble(), o.y.toDouble())).length }?.takeIf { (it.value - Vec2(o.x.toDouble(), o.y.toDouble())).length < 32.dp.toPx() }?.key ?: return@detectTapGestures
                    when (pick) { Pick.CONTINUE -> { s.act { continueFrom(hit) }; pick = null }; Pick.CLOSE -> closeTo = hit; Pick.CLOSURE -> { task = AimTask.Closure(hit); pick = null }; Pick.RELOCATE -> { task = AimTask.Relocate(hit); pick = null }; null -> item = hit }
                }
            },
        ) {
            val prims = overlay(p, ui, tail?.id, snap?.id, objectId, loop, with(density) { 1.dp.toPx().toDouble() })
            drawIntoCanvas { PrimPainter.draw(it.nativeCanvas, prims) }
            val c = Offset(size.width / 2, size.height / 2)
            val target = snap?.let { ui.points[it.id] } ?: ui.aimScreen
            val tone = when { snap != null -> Tone.Yellow; ui.level == QualityLevel.STABLE -> Color(0xFF4ADE80); ui.level == QualityLevel.CHECK -> Color(0xFFFFB74D); else -> Color(0xFFEF5350) }
            // Đường xem trước từ điểm cuối tới đúng vị trí sẽ được chốt.
            val from = tail?.let { ui.points[it.id] }
            if (from != null && target != null && (aim != null || snap != null) && task == AimTask.Normal) drawLine(tone, Offset(from.x.toFloat(), from.y.toFloat()), Offset(target.x.toFloat(), target.y.toFloat()), 3.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(14.dp.toPx(), 8.dp.toPx())))
            if (target != null && (aim != null || snap != null)) drawCircle(tone, 6.dp.toPx(), Offset(target.x.toFloat(), target.y.toFloat()))
            for (w in listOf(5.dp.toPx() to Color(0x99000000), 2.5.dp.toPx() to tone)) {
                drawCircle(w.second, 18.dp.toPx(), c, style = Stroke(w.first))
                for (d in listOf(Offset(1f, 0f), Offset(-1f, 0f), Offset(0f, 1f), Offset(0f, -1f))) drawLine(w.second, c + d * 24.dp.toPx(), c + d * 34.dp.toPx(), w.first)
            }
        }

        // Trạng thái và số đo tạm thời
        Column(Modifier.fillMaxWidth().statusBarsPadding().padding(10.dp), Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Glass("‹ Xem mô hình") { leave(s) }
                Box(Modifier.weight(1f))
                Glass(if (paused) "Đo tiếp" else "Tạm dừng") { onPause() }
            }
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Tone.Glass).padding(12.dp), Arrangement.spacedBy(2.dp)) {
                val tone = when (ui.level) { QualityLevel.STABLE -> Color(0xFF6EE7A0); QualityLevel.CHECK -> Color(0xFFFFCC80); else -> Color(0xFFFF8A80) }
                Text("${ui.level.text} · ${ui.reason}", color = tone, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                if (ui.action.isNotBlank()) Text(ui.action, color = Color.White, fontSize = 14.sp)
                val target = snap?.pos ?: aim?.pos
                if (task != AimTask.Normal) Text(taskText(p, task), color = Tone.Yellow, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                else if (tail != null && target != null) {
                    val seg = Segment(tail.pos, target)
                    Text("${tail.name} → ${snap?.name ?: "điểm mới"}: ${kind.short.lowercase()} ${Fmt.length(kind.value(seg), p.unit)}", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    Text("Tạm thời, chưa chốt · 3D ${Fmt.length(seg.length3d, p.unit)} · ngang ${Fmt.length(seg.lengthHorizontal, p.unit)} · cao ${Fmt.signedLength(seg.dz, p.unit)}", color = Color(0xFFCBD5DF), fontSize = 13.sp)
                } else Text(if (tail == null) "Ngắm vào mốc rồi đặt điểm đầu" else "Từ điểm ${tail.name}", color = Color.White, fontSize = 16.sp)
                if (s.liveFrame == null && p.points.isNotEmpty()) Text("Phiên đo mới: điểm kế tiếp mở một khu vực riêng, chưa căn chỉnh với phần đã đo", color = Color(0xFFFFCC80), fontSize = 13.sp)
                if (!ui.depth && ui.tracking) Text("Máy không có Depth: chỉ dùng mặt phẳng và điểm đặc trưng, khó bắt mép và đỉnh cột", color = Color(0xFFCBD5DF), fontSize = 13.sp)
            }
            if (p.simulated) Text("DỮ LIỆU GIẢ LẬP", Modifier.background(Tone.Bad).padding(horizontal = 8.dp, vertical = 2.dp), color = Color.White, fontSize = 13.sp)
        }

        Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding(), Arrangement.spacedBy(8.dp)) {
            lastPhoto?.takeIf { x -> p.photo(x.id) != null }?.let { ph ->
                Row(Modifier.padding(horizontal = 10.dp).clip(RoundedCornerShape(14.dp)).background(Color.White).padding(8.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
                    Thumb(s, p.id, ph, 56) { s.go(Screen.PhotoView(ph.id)) }
                    Column(Modifier.weight(1f)) {
                        Text(if (ph.reference) "Đã lưu làm ảnh tham khảo" else "Đã gắn ${ph.dims.size} kích thước", fontWeight = FontWeight.Bold)
                        Note(PhotoLinker.hint(ph.notices) ?: ph.notices.firstOrNull() ?: "Chạm ảnh để xem, ghi chú hoặc xóa")
                    }
                    SideButton("Chụp lại") { s.deletePhoto(ph.id); lastPhoto = null; shoot() }
                    SideButton("Ẩn") { lastPhoto = null }
                }
            }
            if (ui.needsRecheck && !paused) Column(Modifier.padding(horizontal = 10.dp).clip(RoundedCornerShape(14.dp)).background(Color.White).padding(12.dp), Arrangement.spacedBy(8.dp)) {
                Text("Các điểm cũ có nằm đúng chỗ không?", fontSize = 17.sp, fontWeight = FontWeight.Bold)
                Note("Hướng camera về ít nhất ba mốc đã đo. Nếu thấy lệch, đừng đo nối.")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { MainButton("Đúng chỗ, đo tiếp", Modifier.weight(1f), enabled = ui.points.isNotEmpty()) { onRecheck() }; SideButton("Lệch, mở khu vực mới") { onNewFrame() } }
            }
            pick?.let { k ->
                Column(Modifier.fillMaxWidth().padding(horizontal = 10.dp).clip(RoundedCornerShape(14.dp)).background(Color.White).padding(12.dp), Arrangement.spacedBy(8.dp)) {
                    Text(k.title, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    Note(if (k == Pick.CLOSE) loop?.let { l -> loopText(p, l) } ?: "Chạm đỉnh trên màn hình hoặc chọn tên. Đường bao dự kiến sẽ hiện để bạn xác nhận." else "Chạm điểm trên màn hình hoặc chọn tên bên dưới.")
                    Row(Modifier.horizontalScroll(rememberScrollState()), Arrangement.spacedBy(8.dp)) {
                        here.reversed().filter { k != Pick.CLOSE || it.id != tail?.id }.forEach { pt ->
                            SideButton((if (closeTo == pt.id) "● " else "") + pt.name) {
                                when (k) {
                                    Pick.CONTINUE -> { s.act { continueFrom(pt.id) }; pick = null }
                                    Pick.CLOSE -> { closeTo = pt.id; runCatching { s.editor!!.previewLoop(pt.id) }.onFailure { s.message = it.message } }
                                    Pick.CLOSURE -> { task = AimTask.Closure(pt.id); pick = null }
                                    Pick.RELOCATE -> { task = AimTask.Relocate(pt.id); pick = null }
                                }
                            }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SideButton("Hủy") { pick = null; closeTo = null }
                        if (k == Pick.CLOSE) MainButton("Khép mặt", Modifier.weight(1f), enabled = loop != null) { closeTo?.let { id -> if (s.act { closeFace(id, objectId) }) { view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); pick = null }; closeTo = null } }
                    }
                }
            }
            if (task != AimTask.Normal) Box(Modifier.padding(horizontal = 10.dp)) { Glass("Hủy ${if (task is AimTask.Repeat) "đo lặp" else "kiểm tra"}") { task = AimTask.Normal } }
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 10.dp), Arrangement.spacedBy(8.dp)) {
                Glass("Công cụ") { sheet = "tools" }
                Glass(mode.text) { sheet = "mode" }
                Glass(kind.text) { sheet = "kind" }
                Glass(p.obj(objectId)?.let { "${it.type.text} ${it.code}" } ?: "Chưa chọn đối tượng") { sheet = "object" }
                Glass("Ảnh: ${scope.text}") { sheet = "scope" }
            }
            Row(Modifier.fillMaxWidth().background(Tone.Glass).padding(horizontal = 8.dp, vertical = 12.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Control("Hoàn\ntác", s.editor?.canUndo == true, Modifier.weight(1f)) { s.act { undo() } }
                val can = !paused && !working && !ui.needsRecheck && (aim != null || snap != null)
                Column(
                    Modifier.size(112.dp, 88.dp).clip(RoundedCornerShape(28.dp)).background(if (can) Tone.Yellow else Color(0xFF59636D)).clickable(enabled = can) { place() }.semantics { contentDescription = "Đặt điểm" },
                    Arrangement.Center, Alignment.CenterHorizontally,
                ) {
                    val c = if (can) Tone.Ink else Color(0xFFB8C1CA)
                    Text(if (snap != null && task == AimTask.Normal) snap.name else "+", color = c, fontSize = 30.sp, lineHeight = 32.sp, fontWeight = FontWeight.Bold)
                    Text(if (snap != null && task == AimTask.Normal) (if (tail == null) "Nối từ đây" else "Nối vào") else if (task != AimTask.Normal) "Ghi vị trí" else if (tail == null) "Đặt điểm đầu" else "Đặt điểm", color = c, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }
                Column(
                    Modifier.padding(start = 8.dp).size(68.dp).clip(CircleShape).background(Color.White).clickable(enabled = !paused && !working) { shoot() }.semantics { contentDescription = "Chụp kèm số đo" },
                    Arrangement.Center, Alignment.CenterHorizontally,
                ) { CameraGlyph(Tone.Navy); Text("Chụp", color = Tone.Navy, fontSize = 13.sp, fontWeight = FontWeight.Bold) }
                Control("Ngắt\nnét", tail != null, Modifier.weight(1f)) { s.act { breakLine() } }
            }
        }
    }

    when (sheet) {
        "mode" -> Sheet("Cách lấy điểm", { sheet = null }) {
            AimMode.entries.forEach { m -> Card({ mode = m; sheet = null; if (m == AimMode.PLANE && plane == null) { plane = ui.planeUnderAim; if (plane == null) s.message = "Ngắm vào một mặt phẳng đã nhận ra, rồi khóa trong Công cụ" } }, mode == m) { Text(m.text, fontWeight = FontWeight.Bold); Note(m.hint) } }
            Note("Vị trí luôn hiện trước khi chốt. Điểm lấy theo ràng buộc được ghi rõ nguồn. App không tự ép cột nghiêng thành thẳng.")
        }
        "kind" -> Sheet("Đoạn kế tiếp là kích thước gì?", { sheet = null }) {
            Choices(DimKind.entries, kind, { it.text }) { kind = it; sheet = null }
            Note("Thông thủy đo giữa hai mép trong. Phủ bì đo giữa hai mép ngoài. Chiều cao lấy chênh cao độ, chiều rộng lấy khoảng cách ngang.")
        }
        "scope" -> Sheet("Ảnh chụp gắn kích thước nào?", { sheet = null }) { Choices(PhotoScope.entries, scope, { it.text }) { scope = it; sheet = null }; Note("“Đối tượng đang đo” gắn các đoạn của đối tượng đang chọn, hoặc đoạn vừa đo. Chỉ ghi kích thước đã chốt.") }
        "object" -> Sheet("Đang đo đối tượng nào?", { sheet = null }) {
            Choices(listOf<vn.donha3d.core.MObject?>(null) + p.objects, p.obj(objectId), { it?.title ?: "Không gắn" }) { objectId = it?.id; sheet = null }
            SideButton("+ Đối tượng mới") { sheet = "newobj" }
        }
        "newobj" -> ObjectSheet(s, null, { sheet = null }) { objectId = it.id }
        "manual" -> ManualSheet(s, objectId) { sheet = null }
        "newframe" -> Confirm("Mở khu vực mới?", "Điểm kế tiếp là gốc mới. Khu vực này chưa căn chỉnh với phần cũ, nên không nối được đoạn giữa hai bên.", "Mở khu vực mới", false, { sheet = null }) { sheet = null; onNewFrame() }
        "tools" -> Sheet("Công cụ", { sheet = null }) {
            fun open(k: Pick) { sheet = null; if (here.isEmpty()) s.message = "Khu vực này chưa có điểm nào" else { closeTo = null; pick = k } }
            SideButton("Khép mặt", Modifier.fillMaxWidth(), enabled = tail != null) { open(Pick.CLOSE) }
            SideButton("Nối từ điểm cũ (rẽ nhánh)", Modifier.fillMaxWidth()) { open(Pick.CONTINUE) }
            SideButton("Làm lại thao tác vừa hoàn tác", Modifier.fillMaxWidth(), enabled = s.editor?.canRedo == true) { s.act { redo() } }
            SideButton("Kiểm tra khép vòng: đo lại một mốc cũ", Modifier.fillMaxWidth()) { open(Pick.CLOSURE) }
            SideButton("Đo lại và dịch một điểm", Modifier.fillMaxWidth()) { open(Pick.RELOCATE) }
            SideButton("Khóa mặt phẳng dưới tâm ngắm", Modifier.fillMaxWidth(), enabled = ui.planeUnderAim != null) { plane = ui.planeUnderAim; mode = AimMode.PLANE; sheet = null; s.message = "Đã khóa mặt phẳng" }
            SideButton(if (snapOn) "Tắt bắt dính vào đỉnh cũ" else "Bật bắt dính vào đỉnh cũ", Modifier.fillMaxWidth()) { snapOn = !snapOn; sheet = null }
            SideButton("Nhập điểm bằng tay", Modifier.fillMaxWidth()) { sheet = "manual" }
            SideButton("Mở khu vực mới", Modifier.fillMaxWidth(), enabled = s.liveFrame != null) { sheet = "newframe" }
            if (p.edges.isNotEmpty()) { Text("Đoạn vừa đo"); p.edges.takeLast(4).reversed().forEach { e -> Card({ sheet = null; item = e.id }) { Text("${e.id} · ${p.label(e)}") } } }
        }
    }
    item?.let { id -> ItemSheet(s, id, { task = AimTask.Repeat(it) }) { item = null } }
    relocated?.let { (id, a) -> MoveConfirm(s, id, a.pos, { relocated = null }) { relocated = null; s.act { movePoint(id, a.pos, a.source, a.surface, a.quality, "Đo lại điểm") } } }
}

private fun taskText(p: Project, t: AimTask) = when (t) {
    AimTask.Normal -> ""
    is AimTask.Repeat -> "Đo lặp ${t.edgeId}: ngắm ${if (t.first == null) "đầu thứ nhất" else "đầu thứ hai"} rồi bấm Ghi vị trí"
    is AimTask.Closure -> "Kiểm tra mốc ${p.point(t.pointId)?.name}: ngắm đúng mốc thật, không nhìn chấm cũ, rồi bấm Ghi vị trí"
    is AimTask.Relocate -> "Đo lại điểm ${p.point(t.pointId)?.name}: ngắm vị trí đúng rồi bấm Ghi vị trí"
}

private fun loopText(p: Project, loop: List<String>): String {
    val r = vn.donha3d.core.FaceMath.analyze(loop.map { p.point(it)!!.pos })
    val head = "Mặt ${loop.joinToString("") { p.point(it)!!.name }}: "
    return head + if (r.valid) "${Fmt.area(r.grossArea!!)}, đỉnh lệch khỏi mặt phẳng tối đa ${Fmt.length(r.maxDeviation, p.unit)}" else r.issues.joinToString { it.text }
}

/** Lớp nét đo trên camera. Chỉ vẽ những gì đã chốt. */
private fun overlay(p: Project, ui: ArUi, tail: String?, snap: String?, objectId: String?, loop: List<String>?, dp: Double): List<Prim> {
    val out = mutableListOf<Prim>()
    fun at(id: String) = ui.points[id]
    for (f in p.faces) { val pts = f.loop.mapNotNull(::at); if (pts.size == f.loop.size) out += Prim.Poly(pts, emptyList(), 0x3340C4FF) }
    loop?.mapNotNull(::at)?.takeIf { it.size == loop.size }?.let { l ->
        out += Prim.Poly(l, emptyList(), 0x55FFC400)
        l.indices.forEach { out += Prim.Line(l[it], l[(it + 1) % l.size], Ink.DIM, 3 * dp, dashed = true) }
    }
    val labels = mutableListOf<Prim>()
    val taken = mutableListOf<Prim.Label>()
    for (e in p.edges.reversed()) {
        val a = at(e.a) ?: continue; val b = at(e.b) ?: continue
        val col = if (p.edgeWarnings(e).isNotEmpty()) 0xFFFFAB91.toInt() else if (e.objectId != null && e.objectId == objectId) Ink.DIM else Ink.WHITE
        out += Prim.Line(a, b, 0x99000000.toInt(), 5 * dp); out += Prim.Line(a, b, col, 2.5 * dp)
        val t = "${e.kind.short} ${Fmt.length(p.value(e), p.unit)}"
        val l = Prim.Label((a + b) * 0.5, t, 14 * dp, col, Ink.LABEL_BG, PrimPainter.measure(t, 14 * dp) + 12 * dp, 22 * dp)
        // Bỏ nhãn cũ nếu đè lên nhãn mới hơn, để không che camera.
        if (taken.none { kotlin.math.abs(it.c.x - l.c.x) * 2 < it.w + l.w && kotlin.math.abs(it.c.y - l.c.y) * 2 < it.h + l.h }) { taken += l; labels += l }
    }
    for ((id, c) in ui.points) {
        val name = p.point(id)?.name ?: continue
        val hot = id == tail || id == snap
        out += Prim.Dot(c, (if (hot) 9 else 6) * dp, 0xCC000000.toInt()); out += Prim.Dot(c, (if (hot) 7.0 else 4.5) * dp, if (hot) Ink.DIM else Ink.WHITE)
        labels += Prim.Label(c + Vec2(14 * dp, -14 * dp), name, 13 * dp, Ink.WHITE, Ink.LABEL_BG, PrimPainter.measure(name, 13 * dp) + 8 * dp, 19 * dp)
    }
    return out + labels
}

@Composable
private fun Glass(text: String, onClick: () -> Unit) = Text(
    text, Modifier.clip(RoundedCornerShape(22.dp)).background(Tone.Glass).clickable(onClick = onClick).heightIn(min = 44.dp).padding(horizontal = 14.dp, vertical = 12.dp),
    color = Color.White, fontSize = 15.sp, maxLines = 1,
)

@Composable
private fun Control(text: String, enabled: Boolean, modifier: Modifier, onClick: () -> Unit) = Text(
    text, modifier.clip(RoundedCornerShape(16.dp)).clickable(enabled = enabled, onClick = onClick).padding(vertical = 14.dp),
    color = if (enabled) Color.White else Color(0xFF7C8791), fontSize = 16.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
)
