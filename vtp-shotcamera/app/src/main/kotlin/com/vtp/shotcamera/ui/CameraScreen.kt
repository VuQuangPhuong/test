package com.vtp.shotcamera.ui

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.view.OrientationEventListener
import android.view.Surface as ViewSurface
import android.view.WindowManager
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.ImageCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vtp.shotcamera.MainActivity
import com.vtp.shotcamera.camera.*
import com.vtp.shotcamera.data.Source
import com.vtp.shotcamera.location.GeoFix
import com.vtp.shotcamera.watermark.WatermarkConfig
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File
import kotlin.math.abs
import kotlin.math.roundToInt

enum class Mode(val label: String) { HONOR("HONOR"), PHOTO("ẢNH"), PRO("PRO"), MAX("200MP"), VIDEO("VIDEO"), KCS("KCS") }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CameraScreen(vm: MainViewModel, tab: (String) -> Unit, go: (String) -> Unit) {
    val ctx = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val settings = vm.settings.collectAsStateWithLifecycle().value ?: return
    val projects by vm.projects.collectAsStateWithLifecycle()
    val fix by vm.location.fix.collectAsStateWithLifecycle()
    val heading by vm.orientation.heading.collectAsStateWithLifecycle()
    val media by vm.media.collectAsStateWithLifecycle()
    val pending by vm.pending.collectAsStateWithLifecycle()
    val progress by vm.pipeline.progress.collectAsStateWithLifecycle()

    var mode by rememberSaveable { mutableStateOf(Mode.PHOTO) }
    var front by rememberSaveable { mutableStateOf(false) }
    var lensId by rememberSaveable { mutableStateOf<String?>(null) }
    var enhance by rememberSaveable { mutableStateOf(Enhance.NONE) }
    var flash by rememberSaveable { mutableIntStateOf(ImageCapture.FLASH_MODE_OFF) }
    var torch by remember { mutableStateOf(false) }
    var quality by remember { mutableStateOf(androidx.camera.video.Quality.UHD) }
    var fps by rememberSaveable { mutableIntStateOf(30) }
    var audio by rememberSaveable { mutableStateOf(true) }
    var pro by remember { mutableStateOf(ProParams()) }
    var info by remember { mutableStateOf<BoundInfo?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var zoom by remember { mutableFloatStateOf(1f) }
    var rotation by remember { mutableIntStateOf(0) } // góc xoay giao diện theo tay cầm máy
    var focusAt by remember { mutableStateOf<Offset?>(null) }
    var countdown by remember { mutableIntStateOf(0) }
    var shooting by remember { mutableStateOf(false) }
    // Đang chờ camera trả ảnh: nối lại camera hoặc rời màn hình lúc này sẽ làm mất tấm đang chụp, nên phải đợi
    var capturing by remember { mutableStateOf(false) }
    fun leave(to: () -> Unit) { scope.launch { snapshotFlow { capturing }.first { !it }; to() } }
    var flashFrame by remember { mutableStateOf(false) }
    var sheet by remember { mutableStateOf<String?>(null) }
    var recordStart by remember { mutableLongStateOf(0L) }
    var recordFix by remember { mutableStateOf<GeoFix?>(null) }
    var recordNs by remember { mutableLongStateOf(0L) }
    var paused by remember { mutableStateOf(false) }
    var maxBusy by remember { mutableStateOf(false) }
    var rebind by remember { mutableIntStateOf(0) }
    val recording = recordStart > 0

    val controller = remember { CameraController(ctx) }
    val previewView = remember { PreviewView(ctx).apply { scaleType = PreviewView.ScaleType.FIT_CENTER } }
    fun has(p: String) = ContextCompat.checkSelfPermission(ctx, p) == PackageManager.PERMISSION_GRANTED
    var granted by remember { mutableStateOf(has(Manifest.permission.CAMERA)) }

    val project = projects.firstOrNull { it.id == settings.job.projectId }
    val config: WatermarkConfig = if (mode == Mode.KCS && !settings.personalMode) settings.templates.firstOrNull { it.id == "kcs" } ?: settings.active else settings.active
    val maxOptions = remember(granted) { if (granted) runCatching { MaxResCamera.options(ctx) }.getOrDefault(emptyList()) else emptyList() }

    // --- Quyền ---
    val askMain = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        granted = has(Manifest.permission.CAMERA)
        if (vm.location.permitted()) vm.location.start()
    }
    val askMic = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (!ok) { audio = false; vm.say("Không có quyền micro: video sẽ không có tiếng") } }
    LaunchedEffect(Unit) {
        val need = buildList {
            if (!has(Manifest.permission.CAMERA)) add(Manifest.permission.CAMERA)
            if (settings.gps && !vm.location.permitted()) { add(Manifest.permission.ACCESS_FINE_LOCATION); add(Manifest.permission.ACCESS_COARSE_LOCATION) }
        }
        if (need.isNotEmpty()) askMain.launch(need.toTypedArray())
    }
    LaunchedEffect(mode) { if (mode == Mode.VIDEO && audio && !has(Manifest.permission.RECORD_AUDIO)) askMic.launch(Manifest.permission.RECORD_AUDIO) }

    // --- Camera mặc định của HONOR ---
    var honorPath by rememberSaveable { mutableStateOf<String?>(null) } // giữ được khi camera HONOR chiếm RAM và hệ thống tắt ứng dụng
    val honorShot = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        vm.leavingForCamera = false
        val f = honorPath?.let(::File)
        honorPath = null
        if (f != null && f.length() > 0) vm.ingestShot(Source.HONOR, f, vm.pipeline.snapshot(settings)) else f?.delete()
    }
    fun openHonorSingle() {
        val f = File(File(ctx.cacheDir, "capture").apply { mkdirs() }, "honor_${System.currentTimeMillis()}.jpg")
        honorPath = f.path
        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.files", f)
        vm.leavingForCamera = true
        runCatching {
            honorShot.launch(Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, uri)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION))
        }.onFailure { vm.leavingForCamera = false; vm.say("Không mở được ứng dụng camera mặc định") }
    }
    fun openHonorSession() {
        vm.leavingForCamera = true
        vm.edit { it.copy(honorSessionStart = System.currentTimeMillis()) }
        runCatching { ctx.startActivity(Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA)) }
            .onFailure { vm.leavingForCamera = false; vm.edit { it.copy(honorSessionStart = 0) }; vm.say("Không mở được ứng dụng camera mặc định") }
    }
    val mediaPerms = when {
        Build.VERSION.SDK_INT >= 34 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED, Manifest.permission.ACCESS_MEDIA_LOCATION)
        Build.VERSION.SDK_INT >= 33 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.ACCESS_MEDIA_LOCATION)
        else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.ACCESS_MEDIA_LOCATION)
    }
    val askMedia = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        if (it[mediaPerms[0]] == true) openHonorSession()
        else vm.say("Cần quyền Ảnh “Cho phép tất cả” để tự nhận ảnh HIGH-RES. Bạn vẫn có thể chụp rồi dùng Chia sẻ → VTP ShotCamera.")
    }
    fun honorHighRes() { if (has(mediaPerms[0])) openHonorSession() else askMedia.launch(mediaPerms) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        granted = has(Manifest.permission.CAMERA)
        if ((vm.settings.value?.honorSessionStart ?: 0) > 0) vm.collectHonorSession()
        vm.leavingForCamera = false
    }

    // --- Cảm biến & vòng đời ---
    LifecycleEventEffect(Lifecycle.Event.ON_START) { vm.orientation.start(); if (settings.gps) vm.location.start() }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { vm.orientation.stop(); vm.location.stop() }
    LaunchedEffect(settings.gps) { if (settings.gps) vm.location.start() else vm.location.stop() }
    DisposableEffect(Unit) {
        MainActivity.shutterActive = true
        val l = object : OrientationEventListener(ctx) {
            override fun onOrientationChanged(o: Int) {
                if (o == ORIENTATION_UNKNOWN) return
                // Vùng trễ 15° để giao diện không giật khi cầm nghiêng
                val near = ((o + 45) / 90 * 90) % 360
                val d = abs(((o - near + 540) % 360) - 180)
                if (d > 30) return
                rotation = (360 - near) % 360
                controller.targetRotation = when (near) { 90 -> ViewSurface.ROTATION_270; 180 -> ViewSurface.ROTATION_180; 270 -> ViewSurface.ROTATION_90; else -> ViewSurface.ROTATION_0 }
            }
        }
        l.enable()
        onDispose { MainActivity.shutterActive = false; l.disable(); controller.stopVideo(); controller.unbind(); vm.orientation.stop(); vm.location.stop() }
    }
    val window = LocalActivity.current?.window
    DisposableEffect(recording) {
        if (recording) window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose { window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }

    LaunchedEffect(granted, mode == Mode.HONOR, mode == Mode.VIDEO, front, lensId, enhance, settings.wide16x9, settings.ultraHdr, quality, fps, rebind) {
        if (!granted) return@LaunchedEffect
        snapshotFlow { capturing }.first { !it }
        if (mode == Mode.HONOR) { controller.unbind(); info = null; return@LaunchedEffect }
        try {
            val i = controller.bind(owner, previewView.surfaceProvider, BindSpec(mode == Mode.VIDEO, lensId, front, settings.wide16x9, settings.ultraHdr, enhance, quality, fps))
            info = i; error = null; zoom = 1f; torch = false
            controller.flash(flash)
            controller.applyPro(if (mode == Mode.PRO) pro else ProParams())
            i.note?.let(vm::say)
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) {
            error = e.message ?: "Không mở được camera"
        }
    }
    // Camera bị ứng dụng khác giữ hoặc mở quá chậm thì CameraX có thể bỏ cuộc mà không báo; tự nối lại tối đa 3 lần
    var retries by remember { mutableIntStateOf(0) }
    LaunchedEffect(info, rebind) {
        if (info == null) return@LaunchedEffect
        while (retries < 3) {
            delay(10_000)
            if (!owner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) || maxBusy || recording || capturing) continue
            if (previewView.previewStreamState.value == PreviewView.StreamState.STREAMING) { retries = 0; return@LaunchedEffect }
            retries++; rebind++
        }
        vm.say("Camera không phản hồi. Đóng ứng dụng khác đang dùng camera rồi mở lại VTP.")
    }
    LaunchedEffect(flash) { controller.flash(flash) }
    LaunchedEffect(pro, mode) { if (info != null && mode != Mode.HONOR) controller.applyPro(if (mode == Mode.PRO) pro else ProParams()) }

    // --- Chụp ---
    fun captureFile() = File(File(ctx.cacheDir, "capture").apply { mkdirs() }, "shot_${System.nanoTime()}.jpg")

    suspend fun shootOnce() {
        val shot = vm.pipeline.snapshot(settings)
        try {
            capturing = true
            val f = withTimeoutOrNull(30_000) { controller.takePhoto(captureFile(), shot.second, settings.shutterSound) { vm.ingestShot(Source.CAMERAX, it, shot, config) } }
            if (f == null) { rebind++; vm.say("Camera không phản hồi, đang kết nối lại. Hãy chụp lại."); return }
            flashFrame = true
            vm.ingestShot(Source.CAMERAX, f, shot, config)
        } catch (e: Exception) { if (e is kotlinx.coroutines.CancellationException) throw e; vm.say("Chụp lỗi: ${e.message}") } finally { capturing = false }
    }

    suspend fun shootMax() {
        val o = maxOptions.first()
        val shot = vm.pipeline.snapshot(settings)
        maxBusy = true
        controller.unbind()
        try {
            delay(250) // chờ HAL giải phóng camera
            val deg = when (controller.targetRotation) { ViewSurface.ROTATION_90 -> 270; ViewSurface.ROTATION_180 -> 180; ViewSurface.ROTATION_270 -> 90; else -> 0 }
            val f = MaxResCamera(ctx).capture(o, deg, captureFile()) { flashFrame = true }
            vm.ingestShot(Source.CAMERA2, f, shot, config)
        } catch (e: Exception) { if (e is kotlinx.coroutines.CancellationException) throw e; vm.say("Máy không chụp được ${o.size}: ${e.message}. Hãy dùng camera HONOR chế độ HIGH-RES.") }
        finally { maxBusy = false; rebind++ }
    }

    fun shutter() {
        when {
            mode == Mode.HONOR -> openHonorSingle()
            mode == Mode.MAX && maxOptions.isEmpty() -> honorHighRes()
            mode == Mode.VIDEO && recording -> controller.stopVideo()
            mode == Mode.VIDEO -> {
                if (vm.storage.freeBytes() < 500_000_000L) { vm.say("Bộ nhớ còn dưới 500 MB, không thể quay"); return }
                val f = File(File(ctx.cacheDir, "capture").apply { mkdirs() }, "video_${System.nanoTime()}.mp4")
                val shot = vm.pipeline.snapshot(settings)
                recordFix = shot.second
                runCatching {
                    controller.startVideo(f, audio && has(Manifest.permission.RECORD_AUDIO)) { e ->
                        when (e) {
                            is VideoRecordEvent.Start -> { recordStart = System.currentTimeMillis(); paused = false }
                            is VideoRecordEvent.Status -> recordNs = e.recordingStats.recordedDurationNanos
                            is VideoRecordEvent.Pause -> paused = true
                            is VideoRecordEvent.Resume -> paused = false
                            is VideoRecordEvent.Finalize -> {
                                val t = recordStart; recordStart = 0; recordNs = 0
                                if (f.length() > 0 && e.error != VideoRecordEvent.Finalize.ERROR_NO_VALID_DATA) vm.finishVideo(f, if (t > 0) t else shot.first, shot.second)
                                else { f.delete(); vm.say("Quay video lỗi (mã ${e.error})") }
                            }
                        }
                    }
                }.onFailure { vm.say("Không quay được: ${it.message}") }
            }
            shooting -> Unit
            else -> scope.launch {
                shooting = true
                try {
                    for (i in settings.timer downTo 1) { countdown = i; delay(1000) }
                    countdown = 0
                    if (mode == Mode.MAX) shootMax() else shootOnce()
                } finally { countdown = 0; shooting = false }
            }
        }
    }
    val latestShutter by rememberUpdatedState(::shutter)
    LaunchedEffect(Unit) { MainActivity.shutterKeys.collect { latestShutter() } }
    LaunchedEffect(flashFrame) { if (flashFrame) { delay(90); flashFrame = false } }
    LaunchedEffect(focusAt) { if (focusAt != null) { delay(1800); focusAt = null } }

    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) { while (isActive) { now = System.currentTimeMillis(); delay(1000 - now % 1000) } }

    // ======================= Giao diện =======================
    val iconTurn by animateFloatAsState(if (rotation > 180) rotation - 360f else rotation.toFloat(), label = "xoay")
    Column(Modifier.fillMaxSize().background(DeepBlack).statusBarsPadding().navigationBarsPadding()) {
        // Thanh trên
        Row(Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 4.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
            if (mode == Mode.VIDEO) TopIcon(if (torch) Icons.Default.FlashlightOn else Icons.Default.FlashlightOff, "Đèn pin", torch, iconTurn) { torch = !torch; controller.torch(torch) }
            else TopIcon(
                when { torch -> Icons.Default.FlashlightOn; flash == ImageCapture.FLASH_MODE_ON -> Icons.Default.FlashOn; flash == ImageCapture.FLASH_MODE_AUTO -> Icons.Default.FlashAuto; else -> Icons.Default.FlashOff },
                "Đèn flash", torch || flash != ImageCapture.FLASH_MODE_OFF, iconTurn,
            ) {
                when { // Tắt → Tự động → Bật → Đèn pin → Tắt
                    torch -> { torch = false; controller.torch(false); flash = ImageCapture.FLASH_MODE_OFF }
                    flash == ImageCapture.FLASH_MODE_OFF -> flash = ImageCapture.FLASH_MODE_AUTO
                    flash == ImageCapture.FLASH_MODE_AUTO -> flash = ImageCapture.FLASH_MODE_ON
                    else -> { flash = ImageCapture.FLASH_MODE_OFF; torch = true; controller.torch(true) }
                }
            }
            TopIcon(Icons.Default.Timer, "Hẹn giờ", settings.timer > 0, iconTurn, settings.timer.takeIf { it > 0 }?.toString()) { vm.edit { s -> s.copy(timer = when (s.timer) { 0 -> 3; 3 -> 5; 5 -> 10; else -> 0 }) } }
            val size = if (mode == Mode.MAX && maxOptions.isNotEmpty()) maxOptions.first().size else info?.captureSize
            Text(
                when { mode == Mode.HONOR -> "Camera máy"; mode == Mode.VIDEO -> "${info?.quality?.label ?: "–"} · $fps"; size == null -> "–"; else -> size.megapixels() + if (settings.wide16x9) " · 16:9" else " · 4:3" },
                Modifier.clip(RoundedCornerShape(16.dp)).background(Panel).clickable { sheet = "options" }.padding(horizontal = 12.dp, vertical = 7.dp), color = Color.White, style = MaterialTheme.typography.labelMedium,
            )
            GpsChip(settings.gps && !settings.personalMode, fix, now, vm) { sheet = "gps" }
            TopIcon(Icons.Default.Settings, "Cài đặt", false, iconTurn) { leave { tab("settings") } }
        }

        // Khung ngắm
        Box(Modifier.weight(1f).fillMaxWidth(), Alignment.Center) {
            val ratio = if (mode == Mode.VIDEO || settings.wide16x9) 9f / 16 else 3f / 4
            Box(Modifier.aspectRatio(ratio).clip(RoundedCornerShape(6.dp)).background(Carbon)) {
                if (mode == Mode.HONOR) HonorPanel(::openHonorSingle, ::honorHighRes)
                else if (!granted) PermissionPanel { askMain.launch(arrayOf(Manifest.permission.CAMERA)) }
                else {
                    AndroidView({ previewView }, Modifier.fillMaxSize().semantics { contentDescription = "Khung ngắm" }.pointerInput(info) {
                        detectTransformGestures { _, _, z, _ ->
                            val i = info ?: return@detectTransformGestures
                            zoom = (zoom * z).coerceIn(i.minZoom, i.maxZoom); controller.zoom(zoom)
                        }
                    }.pointerInput(info) {
                        detectTapGestures(
                            onTap = { focusAt = it; controller.focus(previewView.meteringPointFactory.createPoint(it.x, it.y), false) },
                            onLongPress = { focusAt = it; controller.focus(previewView.meteringPointFactory.createPoint(it.x, it.y), true); vm.say("Đã khóa nét và sáng tại điểm chọn") },
                        )
                    })
                    if (settings.stampPhotos) {
                        val values = remember(now, settings, project, fix, heading, config) { vm.previewValues(settings, project, fix, heading, now) }
                        Canvas(Modifier.fillMaxSize()) {
                            // Cầm ngang thì watermark cũng dàn theo khung ngang, đúng như ảnh sẽ lưu
                            val side = rotation % 180 != 0
                            val w = (if (side) size.height else size.width).toInt()
                            val h = (if (side) size.width else size.height).toInt()
                            if (w > 0 && h > 0) drawIntoCanvas {
                                val c = it.nativeCanvas
                                c.save()
                                c.translate(size.width / 2, size.height / 2); c.rotate(rotation.toFloat()); c.translate(-w / 2f, -h / 2f)
                                vm.renderer.layout(config, values, w, h).draw(c)
                                c.restore()
                            }
                        }
                    }
                    if (settings.grid) Canvas(Modifier.fillMaxSize()) {
                        val c = Color.White.copy(alpha = 0.28f)
                        for (k in 1..2) {
                            drawLine(c, Offset(size.width * k / 3, 0f), Offset(size.width * k / 3, size.height), 1f)
                            drawLine(c, Offset(0f, size.height * k / 3), Offset(size.width, size.height * k / 3), 1f)
                        }
                    }
                    if (settings.level) LevelLine(vm)
                    focusAt?.let { p -> Canvas(Modifier.fillMaxSize()) { drawCircle(Yellow, 34.dp.toPx(), p, style = Stroke(1.5.dp.toPx())) } }
                    if (countdown > 0) Text("$countdown", Modifier.align(Alignment.Center), color = Color.White, fontSize = 110.sp, fontFamily = Condensed)
                    if (flashFrame) Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.6f)))
                    if (maxBusy) Box(Modifier.fillMaxSize().background(DeepBlack), Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) { CircularProgressIndicator(); Text("Giữ yên máy, đang chụp độ phân giải tối đa…", Modifier.padding(16.dp), color = Color.White, textAlign = TextAlign.Center) }
                    }
                    if (mode == Mode.MAX && maxOptions.isEmpty()) MaxHint(::honorHighRes)
                    error?.let { Text(it, Modifier.align(Alignment.Center).padding(24.dp), color = Danger, textAlign = TextAlign.Center) }
                }
                if (recording) Row(Modifier.align(Alignment.TopCenter).padding(10.dp).clip(RoundedCornerShape(14.dp)).background(Color(0xCCB3261E)).padding(horizontal = 12.dp, vertical = 5.dp)) {
                    val s = recordNs / 1_000_000_000
                    Text((if (paused) "Tạm dừng " else "● ") + "%02d:%02d".format(s / 60, s % 60), color = Color.White, style = MaterialTheme.typography.labelLarge)
                }
                if (pending > 0) Row(
                    Modifier.align(Alignment.TopStart).padding(8.dp).clip(RoundedCornerShape(12.dp)).background(Color2.scrim).padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    CircularProgressIndicator({ progress ?: 0f }, Modifier.size(14.dp), strokeWidth = 2.dp)
                    Text("  Đóng dấu: còn $pending", color = Color.White, style = MaterialTheme.typography.labelMedium)
                }
            }
        }

        if (mode == Mode.PRO) info?.let { ProBar(pro, it.limits) { p -> pro = p } }

        // Zoom
        val i = info
        if (i != null && mode != Mode.HONOR) Row(Modifier.fillMaxWidth().padding(top = 6.dp).horizontalScroll(rememberScrollState()), Arrangement.Center, Alignment.CenterVertically) {
            Spacer(Modifier.width(12.dp))
            val steps = (listOf(i.minZoom).filter { it < 0.95f } + listOf(1f, 2f, 3f, 5f, 10f)).filter { it in i.minZoom..i.maxZoom }
            val near = steps.minByOrNull { abs(it - zoom) }
            for (z in steps) {
                val on = z == near
                val label = if (on && abs(zoom - z) > 0.05f) "%.1f".format(zoom) else if (z < 1) "%.1f".format(z) else "${z.roundToInt()}"
                Box(Modifier.padding(3.dp).size(width = if (on) 44.dp else 38.dp, height = 34.dp).clip(RoundedCornerShape(17.dp)).background(if (on) Color(0xFF33363E) else Color.Transparent)
                    .clickable { zoom = z; controller.zoom(z) }, Alignment.Center) { Text(label + if (on) "×" else "", color = if (on) Orange else Color.White, style = MaterialTheme.typography.labelMedium) }
            }
            // Chỉ hiện khi máy tách các ống kính sau thành camera riêng
            val back = controller.lenses.filter { it.front == front }
            if (back.size > 1) for (l in back) Box(Modifier.padding(3.dp).height(34.dp).clip(RoundedCornerShape(17.dp)).background(if (l.id == i.lens?.id) Color(0xFF33363E) else Panel).clickable { lensId = l.id }.padding(horizontal = 12.dp), Alignment.Center) {
                Text("${l.label} ${l.eqFocal?.roundToInt()?.let { "$it mm" } ?: l.id}", color = if (l.id == i.lens?.id) Orange else Silver, style = MaterialTheme.typography.labelSmall)
            }
            Spacer(Modifier.width(12.dp))
        }

        // Nút nhanh: watermark + dự án
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp), Arrangement.spacedBy(8.dp)) {
            QuickChip(Icons.Default.Style, config.name, Modifier.weight(0.42f)) { sheet = "templates" }
            QuickChip(Icons.Default.EditNote, if (settings.personalMode) "Chế độ cá nhân" else project?.display ?: "Chọn dự án, nhập nội dung", Modifier.weight(0.58f)) { sheet = "job" }
        }

        // Chế độ
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), Arrangement.Center) {
            Mode.entries.forEach { m ->
                Text(m.label, Modifier.clip(RoundedCornerShape(12.dp)).clickable(enabled = !recording && !maxBusy) { mode = m }.padding(horizontal = 13.dp, vertical = 9.dp),
                    color = if (m == mode) Orange else Silver, style = MaterialTheme.typography.labelLarge)
            }
        }

        // Nút chụp
        Row(Modifier.fillMaxWidth().padding(start = 28.dp, end = 28.dp, top = 4.dp, bottom = 14.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
            val last = media.firstOrNull()
            Box(Modifier.size(54.dp).clip(RoundedCornerShape(14.dp)).background(Panel).border(1.dp, Color(0xFF33363E), RoundedCornerShape(14.dp)).clickable(enabled = !recording) { leave { tab("gallery") } }.semantics { contentDescription = "Thư viện" }, Alignment.Center) {
                if (last == null) Icon(Icons.Default.PhotoLibrary, null, tint = Silver)
                else rememberThumb(vm, last, 200)?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
            }
            Box(
                Modifier.size(78.dp).border(4.dp, Color.White, CircleShape).padding(8.dp).clip(CircleShape)
                    .background(if (mode == Mode.VIDEO) Color(0xFFE53935) else if (mode == Mode.HONOR || mode == Mode.MAX) Orange else Color.White)
                    .semantics { contentDescription = "Chụp" }
                    .pointerInput(mode) {
                        detectTapGestures(
                            onPress = {
                                val burst = if (mode == Mode.PHOTO || mode == Mode.PRO || mode == Mode.KCS) scope.launch {
                                    delay(450) // giữ nút: chụp liên tiếp cho tới khi thả tay
                                    if (shooting) return@launch
                                    shooting = true
                                    try { while (isActive) shootOnce() } finally { shooting = false }
                                } else null
                                tryAwaitRelease(); burst?.cancel()
                            },
                            onLongPress = {}, onTap = { latestShutter() },
                        )
                    },
                Alignment.Center,
            ) { if (recording) Box(Modifier.size(26.dp).clip(RoundedCornerShape(5.dp)).background(Color.White)) }
            if (recording) RoundIcon(if (paused) Icons.Default.PlayArrow else Icons.Default.Pause, "Tạm dừng", iconTurn) { if (paused) controller.resumeVideo() else controller.pauseVideo() }
            else RoundIcon(Icons.Default.Cameraswitch, "Đổi camera", iconTurn) { front = !front; lensId = null }
        }
    }

    // ======================= Bảng chọn =======================
    if (sheet != null) ModalBottomSheet({ sheet = null }, containerColor = Carbon, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        when (sheet) {
            "templates" -> TemplateSheet(vm, settings, { sheet = null }) { sheet = null; leave { go("editor") } }
            "job" -> JobSheet(vm, settings, projects) { sheet = null }
            "gps" -> GpsSheet(vm, settings, fix, heading, now)
            "options" -> Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
                if (mode == Mode.VIDEO) Section("Video") {
                    Text("Độ phân giải", color = Silver)
                    ChipRow(info?.qualities.orEmpty().map { it to it.label }, info?.quality) { quality = it }
                    Text("Khung hình/giây", color = Silver)
                    ChipRow(info?.fps.orEmpty().map { it to "$it" }, fps) { fps = it }
                    ToggleRow("Ghi âm", audio) { audio = it; if (it && !has(Manifest.permission.RECORD_AUDIO)) askMic.launch(Manifest.permission.RECORD_AUDIO) }
                } else Section("Ảnh") {
                    Text("Tỉ lệ", color = Silver)
                    ChipRow(listOf(false to "4:3 (đầy đủ cảm biến)", true to "16:9"), settings.wide16x9) { v -> vm.edit { it.copy(wide16x9 = v) } }
                    val modes = info?.enhanceModes.orEmpty()
                    Text("Xử lý của hãng (HDR/Đêm)", color = Silver)
                    if (modes.size > 1) ChipRow(modes.map { it to it.label }, enhance) { enhance = it }
                    else Text("Máy không mở tính năng này cho ứng dụng ngoài. Cần HDR/Đêm thì dùng chế độ HONOR.", style = MaterialTheme.typography.bodySmall, color = Silver)
                    if (info?.ultraHdrAvailable == true) ToggleRow("Ultra HDR", settings.ultraHdr, "Lưu thêm dữ liệu dải sáng rộng trong JPEG") { v -> vm.edit { it.copy(ultraHdr = v) } }
                }
                Section("Hỗ trợ khung ngắm") {
                    ToggleRow("Lưới 3×3", settings.grid) { v -> vm.edit { it.copy(grid = v) } }
                    ToggleRow("Thước cân bằng", settings.level) { v -> vm.edit { it.copy(level = v) } }
                }
            }
        }
    }
}

@Composable
private fun TopIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, name: String, on: Boolean, turn: Float, badge: String? = null, click: () -> Unit) {
    IconButton(click) {
        Icon(icon, name, Modifier.rotate(turn), tint = if (on) Yellow else Color.White)
        if (badge != null) Text(badge, Modifier.padding(start = 24.dp, bottom = 22.dp), color = Yellow, fontSize = 11.sp)
    }
}

@Composable
private fun RoundIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, name: String, turn: Float, click: () -> Unit) {
    Box(Modifier.size(54.dp).clip(CircleShape).background(Panel).clickable(onClick = click), Alignment.Center) { Icon(icon, name, Modifier.rotate(turn), tint = Color.White) }
}

@Composable
private fun QuickChip(icon: androidx.compose.ui.graphics.vector.ImageVector, text: String, modifier: Modifier, click: () -> Unit) {
    Row(modifier.clip(RoundedCornerShape(12.dp)).background(Panel).clickable(onClick = click).padding(horizontal = 10.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, Modifier.size(18.dp), Orange)
        Text(text, Modifier.padding(start = 8.dp), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun GpsChip(on: Boolean, fix: GeoFix?, now: Long, vm: MainViewModel, click: () -> Unit) {
    val (t, c) = when {
        !on -> "GPS tắt" to Silver
        !vm.location.permitted() || !vm.location.enabled() -> "GPS ✕" to Danger
        fix == null -> "GPS…" to Yellow
        now - fix.time > 60_000 -> "GPS cũ" to Yellow
        else -> "±${fix.accuracy?.roundToInt() ?: "?"} m" to if ((fix.accuracy ?: 99f) <= 20) Color(0xFF5CD66B) else Yellow
    }
    Row(Modifier.clip(RoundedCornerShape(16.dp)).background(Panel).clickable(onClick = click).padding(horizontal = 10.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Default.LocationOn, null, Modifier.size(14.dp), c)
        Text(" $t", color = c, style = MaterialTheme.typography.labelMedium)
    }
}

@Composable
private fun BoxScope.LevelLine(vm: MainViewModel) {
    val roll by vm.orientation.roll.collectAsStateWithLifecycle()
    val near = (roll / 90f).roundToInt() * 90f
    val off = roll - near
    Canvas(Modifier.fillMaxSize()) {
        val c = if (abs(off) < 1f) Color(0xFF5CD66B) else Yellow
        val r = size.width * 0.22f
        val a = Math.toRadians(-roll.toDouble())
        val d = Offset((r * Math.cos(a)).toFloat(), (r * Math.sin(a)).toFloat())
        drawLine(c, center - d, center + d, 2.dp.toPx())
    }
    if (abs(off) >= 1f) Text("%.0f°".format(off), Modifier.align(Alignment.Center).padding(top = 28.dp), color = Yellow, style = MaterialTheme.typography.labelMedium)
}

@Composable
private fun HonorPanel(single: () -> Unit, high: () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), Arrangement.Center) {
        Text("Chụp bằng camera của máy", style = MaterialTheme.typography.titleLarge, color = Color.White)
        Text("Ảnh giữ nguyên thuật toán xử lý của HONOR. VTP chỉ đóng dấu lên bản sao.", Modifier.padding(top = 6.dp, bottom = 18.dp), color = Silver, style = MaterialTheme.typography.bodyMedium)
        Button(high, Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), contentPadding = PaddingValues(16.dp)) {
            Column { Text("Mở camera, chụp nhiều ảnh"); Text("Dùng được HIGH-RES 200MP, zoom, Đêm. Quay lại đây là ảnh tự được đóng dấu.", style = MaterialTheme.typography.bodySmall) }
        }
        Spacer(Modifier.height(10.dp))
        FilledTonalButton(single, Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp), contentPadding = PaddingValues(16.dp)) {
            Column { Text("Chụp nhanh 1 ảnh"); Text("Camera máy trả ảnh thẳng về VTP. Một số máy không cho HIGH-RES ở cách này.", style = MaterialTheme.typography.bodySmall) }
        }
    }
}

@Composable
private fun BoxScope.MaxHint(open: () -> Unit) {
    Column(Modifier.align(Alignment.Center).padding(18.dp).clip(RoundedCornerShape(16.dp)).background(Color2.scrim).padding(18.dp)) {
        Text("Máy không mở độ phân giải tối đa cho ứng dụng ngoài", color = Color.White, style = MaterialTheme.typography.titleMedium)
        Text("Bấm nút chụp để mở camera HONOR, chọn HIGH-RES rồi chụp. Khi quay lại, VTP tự nhận và đóng dấu đúng độ phân giải gốc.", Modifier.padding(vertical = 8.dp), color = Silver, style = MaterialTheme.typography.bodyMedium)
        Button(open) { Text("Mở camera HONOR") }
    }
}

@Composable
private fun PermissionPanel(ask: () -> Unit) {
    val ctx = LocalContext.current
    Column(Modifier.fillMaxSize().padding(24.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        Text("VTP cần quyền Camera để chụp", color = Color.White, style = MaterialTheme.typography.titleMedium)
        Spacer(Modifier.height(12.dp))
        Button(ask) { Text("Cấp quyền") }
        TextButton({ ctx.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}"))) }) { Text("Mở cài đặt ứng dụng") }
    }
}

@Composable
private fun ProBar(p: ProParams, l: ProLimits, change: (ProParams) -> Unit) {
    var tab by rememberSaveable { mutableStateOf("EV") }
    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
        Row(Modifier.horizontalScroll(rememberScrollState()), Arrangement.spacedBy(6.dp)) {
            val wb = mapOf(1 to "Tự động", 2 to "Đèn sợi đốt", 3 to "Huỳnh quang", 5 to "Nắng", 6 to "Nhiều mây", 8 to "Bóng râm")
            val items = listOfNotNull(
                "EV" to if (p.ev == 0) "0" else "%+.1f".format(p.ev * l.evStep),
                if (l.iso != null) "ISO" to (p.iso?.toString() ?: "A") else null,
                if (l.shutterNs != null) "Tốc độ" to (p.shutterNs?.let(::shutterText) ?: "A") else null,
                if (l.minFocus > 0) "Nét" to (p.focus?.let { "%.0f%%".format(it * 100) } ?: "AF") else null,
                "WB" to (wb[p.wb] ?: "?"),
            )
            for ((k, v) in items) FilterChip(tab == k, { tab = k }, { Text("$k $v") })
            FilterChip(p.lock, { change(p.copy(lock = !p.lock)) }, { Text("Khóa AE") })
            AssistChip({ change(ProParams()) }, { Text("Đặt lại") })
        }
        when (tab) {
            "EV" -> if (l.ev.upper > l.ev.lower) Slider(p.ev.toFloat(), { change(p.copy(ev = it.roundToInt())) }, valueRange = l.ev.lower.toFloat()..l.ev.upper.toFloat(), enabled = p.iso == null && p.shutterNs == null)
            "ISO" -> l.iso?.let { r -> LogSlider(p.iso?.toFloat() ?: 200f, r.lower.toFloat(), r.upper.toFloat()) { change(p.copy(iso = it.roundToInt())) } }
            "Tốc độ" -> l.shutterNs?.let { r -> LogSlider((p.shutterNs ?: 10_000_000L).toFloat(), r.lower.toFloat(), r.upper.coerceAtMost(4_000_000_000L).toFloat()) { change(p.copy(shutterNs = it.toLong())) } }
            "Nét" -> Slider(p.focus ?: 0f, { change(p.copy(focus = it)) })
            "WB" -> ChipRow(listOf(1 to "Tự động", 5 to "Nắng", 6 to "Nhiều mây", 8 to "Bóng râm", 2 to "Sợi đốt", 3 to "Huỳnh quang").filter { it.first in l.wb }, p.wb) { change(p.copy(wb = it)) }
        }
    }
}

fun shutterText(ns: Long) = if (ns < 500_000_000) "1/${(1e9 / ns).roundToInt()}" else "%.1fs".format(ns / 1e9)

@Composable
private fun LogSlider(v: Float, lo: Float, hi: Float, change: (Float) -> Unit) {
    val a = kotlin.math.ln(lo.coerceAtLeast(1f))
    val b = kotlin.math.ln(hi)
    Slider(((kotlin.math.ln(v) - a) / (b - a)).coerceIn(0f, 1f), { change(kotlin.math.exp(a + it * (b - a))) })
}

@Composable
fun <T> ChipRow(items: List<Pair<T, String>>, selected: T?, pick: (T) -> Unit) {
    Row(Modifier.horizontalScroll(rememberScrollState()), Arrangement.spacedBy(8.dp)) { for ((v, t) in items) FilterChip(v == selected, { pick(v) }, { Text(t) }) }
}
