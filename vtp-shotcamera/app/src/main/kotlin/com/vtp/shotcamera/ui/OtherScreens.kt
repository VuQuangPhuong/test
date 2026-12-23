package com.vtp.shotcamera.ui

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.biometric.BiometricManager
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vtp.shotcamera.BuildConfig
import com.vtp.shotcamera.camera.CameraController
import com.vtp.shotcamera.camera.BindSpec
import com.vtp.shotcamera.camera.CameraDiagnostic
import com.vtp.shotcamera.camera.CaptureTest
import com.vtp.shotcamera.camera.DeviceReport
import com.vtp.shotcamera.camera.MaxResCamera
import com.vtp.shotcamera.camera.MaxResOption
import com.vtp.shotcamera.data.Folder
import com.vtp.shotcamera.data.Project
import com.vtp.shotcamera.imaging.Values
import com.vtp.shotcamera.jpeg.JpegInfo
import com.vtp.shotcamera.report.Format
import com.vtp.shotcamera.report.ReportSpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import java.io.File

// ===================== Dự án =====================
@Composable
fun ProjectsScreen(vm: MainViewModel) {
    val list by vm.projects.collectAsStateWithLifecycle()
    val media by vm.media.collectAsStateWithLifecycle()
    val s = vm.settings.collectAsStateWithLifecycle().value ?: return
    var edit by remember { mutableStateOf<Project?>(null) }
    Page("Dự án", actions = { TextButton({ edit = Project(name = "", sort = list.size) }) { Icon(Icons.Default.Add, null); Text(" Thêm") } }) { mod ->
        LazyColumn(mod.fillMaxSize(), contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(list, key = { it.id }) { p ->
                val on = p.id == s.job.projectId
                Surface(Modifier.fillMaxWidth().clickable { vm.editJob { it.copy(projectId = p.id, workItem = if (it.projectId == p.id) it.workItem else "") }; vm.say("Ảnh chụp tiếp theo thuộc ${p.display}") }, RoundedCornerShape(14.dp), Panel,
                    border = if (on) androidx.compose.foundation.BorderStroke(1.5.dp, Orange) else null) {
                    Row(Modifier.padding(start = 14.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(p.site.ifBlank { p.name }, style = MaterialTheme.typography.titleMedium)
                            Text(listOfNotNull(p.name.takeIf { p.site.isNotBlank() }, "${media.count { it.projectId == p.id }} ảnh", if (p.lat != null) "có vị trí" else null, if (on) "đang chọn" else null).joinToString(" · "), color = if (on) Orange else Silver, style = MaterialTheme.typography.bodySmall)
                        }
                        IconButton({ edit = p }) { Icon(Icons.Default.Edit, "Sửa") }
                    }
                }
            }
        }
    }
    edit?.let { p0 ->
        var p by remember(p0) { mutableStateOf(p0) }
        var sure by remember { mutableStateOf(false) }
        AlertDialog({ edit = null }, { Button({ vm.saveProject(p); edit = null }, enabled = p.name.isNotBlank()) { Text("Lưu") } },
            dismissButton = { Row { if (p.id != 0L) TextButton({ if (sure) { vm.deleteProject(p); edit = null } else sure = true }) { Text(if (sure) "Bấm lần nữa để xóa" else "Xóa", color = Danger) }; TextButton({ edit = null }) { Text("Hủy") } } },
            title = { Text(if (p.id == 0L) "Dự án mới" else "Sửa dự án") },
            text = { Column(Modifier.verticalScroll(rememberScrollState())) {
                Field("Tên dự án", p.name) { p = p.copy(name = it) }
                Field("Công trình / nhà máy", p.site) { p = p.copy(site = it) }
                Field("Chủ đầu tư", p.investor) { p = p.copy(investor = it) }
                Field("Tổng thầu", p.contractor) { p = p.copy(contractor = it) }
                Field("Nhà thầu", p.subcontractor) { p = p.copy(subcontractor = it) }
                Field("Tư vấn giám sát", p.consultant) { p = p.copy(consultant = it) }
                Field("Hạng mục (mỗi dòng một mục)", p.items, single = false) { p = p.copy(items = it) }
                if (sure) Text("Ảnh đã chụp của dự án vẫn được giữ lại.", color = Silver)
            } })
    }
}

// ===================== Báo cáo =====================
@Composable
fun ReportScreen(vm: MainViewModel, pick: () -> Unit) {
    val ctx = LocalContext.current
    val s = vm.settings.collectAsStateWithLifecycle().value ?: return
    val media by vm.media.collectAsStateWithLifecycle()
    val sel by vm.selection.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    var spec by remember { mutableStateOf(ReportSpec(logo = s.active.logos.firstOrNull()?.file)) }
    var scopeKey by remember { mutableStateOf("today") }
    var last by remember { mutableStateOf<Pair<Uri, String>?>(null) }
    val today = Values.date(System.currentTimeMillis())
    val items = when {
        sel.isNotEmpty() -> media.filter { it.id in sel }
        scopeKey == "today" -> media.filter { m -> m.takenAt?.let(Values::date) == today }
        scopeKey == "project" -> media.filter { it.projectId == s.job.projectId && s.job.projectId != 0L }
        else -> media
    }
    Page("Báo cáo") { mod ->
        Column(mod.fillMaxSize().imePadding().verticalScroll(rememberScrollState())) {
            Section("Ảnh đưa vào báo cáo") {
                if (sel.isNotEmpty()) Row(verticalAlignment = Alignment.CenterVertically) { Text("${sel.size} mục đã chọn trong thư viện", Modifier.weight(1f)); TextButton({ vm.selection.value = emptySet() }) { Text("Bỏ chọn") } }
                else {
                    ChipRow(listOf("today" to "Hôm nay", "project" to "Dự án đang chọn", "all" to "Tất cả"), scopeKey) { scopeKey = it }
                    Text("${items.size} mục", color = if (items.isEmpty()) Yellow else Silver)
                    TextButton(pick) { Text("Tự chọn trong thư viện") }
                }
            }
            Section("Định dạng") { ChipRow(Format.entries.map { it to it.label }, spec.format) { spec = spec.copy(format = it); last = null } }
            if (spec.format == Format.PDF || spec.format == Format.DOCX) {
                Section("Trình bày") {
                    Field("Tiêu đề", spec.title) { spec = spec.copy(title = it) }
                    Text("Số ảnh mỗi trang", color = Silver); ChipRow(listOf(1, 2, 4, 6, 8).map { it to "$it" }, spec.perPage) { spec = spec.copy(perPage = it) }
                    ToggleRow("Trang ngang", spec.landscape) { spec = spec.copy(landscape = it) }
                    ToggleRow("Dùng ảnh có watermark", spec.useWatermarked) { spec = spec.copy(useWatermarked = it) }
                    ToggleRow("Ngày giờ", spec.showTime) { spec = spec.copy(showTime = it) }
                    ToggleRow("Tọa độ, địa chỉ", spec.showCoords) { spec = spec.copy(showCoords = it) }
                    ToggleRow("Ghi chú", spec.showNote) { spec = spec.copy(showNote = it) }
                    Field("Ô ký tên (cách nhau bằng dấu phẩy)", spec.signers.joinToString(",")) { t -> spec = spec.copy(signers = t.split(",").map { it.trimStart() }) }
                }
            }
            Row(Modifier.padding(16.dp), Arrangement.spacedBy(10.dp)) {
                Button({ vm.export(spec, items) { u, m -> last = u to m } }, enabled = items.isNotEmpty() && busy == null) { Text("Xuất ${spec.format.label}") }
                last?.let { (u, m) ->
                    OutlinedButton({ runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(u, m).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) }.onFailure { vm.say("Máy chưa có ứng dụng mở loại file này") } }) { Text("Mở") }
                    OutlinedButton({ ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType(m).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null)) }) { Text("Gửi") }
                }
            }
        }
    }
}

// ===================== Cài đặt =====================
@Composable
fun SettingsScreen(vm: MainViewModel, go: (String) -> Unit) {
    val s = vm.settings.collectAsStateWithLifecycle().value ?: return
    val ctx = LocalContext.current
    var confirm by remember { mutableStateOf<Uri?>(null) }
    val restore = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { confirm = it }
    var prof by remember { mutableStateOf(s.profile) }
    val lockOk = remember { BiometricManager.from(ctx).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL) == BiometricManager.BIOMETRIC_SUCCESS }
    Page("Cài đặt") { mod ->
        Column(mod.fillMaxSize().imePadding().verticalScroll(rememberScrollState())) {
            Section("Watermark") {
                LinkRow("Thiết kế mẫu, thêm logo", "Mẫu đang dùng: ${s.active.name}") { go("editor") }
                ToggleRow("Chế độ cá nhân", s.personalMode, "Ẩn công ty, công trình và GPS") { v -> vm.edit { it.copy(personalMode = v) } }
            }
            Section("Người chụp") {
                Field("Họ tên", prof.name) { prof = prof.copy(name = it) }
                Field("Công ty", prof.company) { prof = prof.copy(company = it) }
                Field("Ban", prof.department) { prof = prof.copy(department = it) }
                Field("Phòng", prof.room) { prof = prof.copy(room = it) }
                Field("Chức vụ", prof.title) { prof = prof.copy(title = it) }
                Button({ vm.edit { it.copy(profile = prof) }; vm.say("Đã lưu hồ sơ") }, enabled = prof != s.profile) { Text("Lưu hồ sơ") }
            }
            Section("Chụp ảnh") {
                ToggleRow("Chụp bằng phím âm lượng", s.volumeShutter) { v -> vm.edit { it.copy(volumeShutter = v) } }
                ToggleRow("Âm thanh màn trập", s.shutterSound) { v -> vm.edit { it.copy(shutterSound = v) } }
                ToggleRow("Lưới 3×3", s.grid) { v -> vm.edit { it.copy(grid = v) } }
                ToggleRow("Thước cân bằng", s.level) { v -> vm.edit { it.copy(level = v) } }
                LinkRow("Kiểm tra phần cứng camera", "Xem máy cho ứng dụng ngoài dùng tới mức nào, chụp thử, xuất JSON") { go("diagnostic") }
            }
            Section("Lưu ảnh") {
                Text("Ảnh gốc luôn được lưu nguyên vẹn. Bản watermark giữ đúng số pixel của ảnh gốc.", color = Silver, style = MaterialTheme.typography.bodySmall)
                ToggleRow("Tạo bản có watermark", s.stampPhotos) { v -> vm.edit { it.copy(stampPhotos = v) } }
                ToggleRow("Tạo thêm bản nhẹ 2048 px", s.lightCopy, "Để gửi tin nhắn khi mạng yếu") { v -> vm.edit { it.copy(lightCopy = v) } }
            }
            Section("Riêng tư") {
                ToggleRow("Khóa ứng dụng", s.appLock, if (lockOk) "Mở bằng vân tay, khuôn mặt hoặc mã khóa máy" else "Máy chưa đặt khóa màn hình", enabled = lockOk) { v -> vm.edit { it.copy(appLock = v) } }
                ToggleRow("Mặc định xóa GPS khi chia sẻ", s.stripGpsOnShare) { v -> vm.edit { it.copy(stripGpsOnShare = v) } }
                Text("Ứng dụng không có quảng cáo, không theo dõi, không tải ảnh lên mạng.", color = Silver, style = MaterialTheme.typography.bodySmall)
            }
            Section("Sao lưu") {
                LinkRow("Sao lưu ngay", "Cấu hình, mẫu, logo, dự án, danh sách ảnh. File ảnh nằm trong thư viện máy.") { vm.backupNow() }
                LinkRow("Khôi phục từ file sao lưu", null) { restore.open(vm, arrayOf("application/zip", "application/octet-stream")) }
            }
            Section("Giới thiệu") {
                Text("VTP ShotCamera ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.titleMedium)
                Text("Capture Every Detail", color = Orange)
                Text("Phát triển: ${s.developer}\n© 2026 VTP\nPhông chữ: Roboto Condensed, Barlow Condensed, Be Vietnam Pro (giấy phép OFL).", color = Silver, style = MaterialTheme.typography.bodySmall)
            }
            Spacer(Modifier.height(24.dp))
        }
    }
    confirm?.let { u -> AlertDialog({ confirm = null }, { TextButton({ vm.restore(u); confirm = null }) { Text("Khôi phục") } }, dismissButton = { TextButton({ confirm = null }) { Text("Hủy") } },
        title = { Text("Khôi phục từ file này?") }, text = { Text("Cấu hình, mẫu và dự án hiện tại sẽ được thay bằng bản sao lưu. Ảnh trên máy không bị xóa.") }) }
}

@Composable
private fun LinkRow(t: String, d: String?, click: () -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(onClick = click).padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) { Text(t, style = MaterialTheme.typography.bodyLarge); if (d != null) Text(d, color = Silver, style = MaterialTheme.typography.bodySmall) }
        Icon(Icons.Default.ChevronRight, null, tint = Silver)
    }
}

// ===================== Kiểm tra phần cứng =====================
@Composable
fun DiagnosticScreen(vm: MainViewModel, back: () -> Unit) {
    val ctx = LocalContext.current
    val owner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    var tests by remember { mutableStateOf(emptyList<CaptureTest>()) }
    var running by remember { mutableStateOf<String?>(null) }
    val pv = remember { androidx.camera.view.PreviewView(ctx) }
    val report by produceState<Result<DeviceReport>?>(null, tests) {
        value = withContext(Dispatchers.IO) { runCatching { CameraDiagnostic(ctx).report(tests, BuildConfig.VERSION_NAME, Values.dateTime(System.currentTimeMillis())) } }
    }
    suspend fun test(id: String, engine: String, requested: String, run: suspend (File) -> Unit): CaptureTest {
        running = "Camera $id · $engine · $requested"
        val f = vm.storage.temp("jpg")
        val t = System.currentTimeMillis()
        return try {
            run(f)
            val i = f.inputStream().use { JpegInfo.read(it) } ?: error("File trả về không phải JPEG")
            CaptureTest(id, engine, requested, "${i.width}x${i.height}", f.length(), System.currentTimeMillis() - t, true)
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) {
            CaptureTest(id, engine, requested, null, 0, System.currentTimeMillis() - t, false, e.message ?: e.javaClass.simpleName)
        } finally { f.delete() }
    }
    Page("Phần cứng camera", back) { mod ->
        Column(mod.fillMaxSize().verticalScroll(rememberScrollState())) {
            // CameraX cần khung xem trước để đo sáng khi chụp thử
            androidx.compose.ui.viewinterop.AndroidView({ pv }, Modifier.size(1.dp))
            Section("Chụp thử") {
                Text("Chụp bằng từng camera và từng cách, rồi đo kích thước file thật nhận được. Mất khoảng 30–60 giây, giữ yên máy.", color = Silver, style = MaterialTheme.typography.bodySmall)
                Row(Modifier.padding(top = 8.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                    Button({
                        scope.launch {
                            tests = emptyList()
                            val c = CameraController(ctx)
                            try {
                                c.bind(owner, pv.surfaceProvider, BindSpec())
                                val lenses = c.lenses
                                for (l in lenses) {
                                    val r = test(l.id, "CameraX", "cao nhất") { f -> c.bind(owner, pv.surfaceProvider, BindSpec(lensId = l.id, front = l.front)); delay(1200); c.takePhoto(f, null, false) { late -> late.delete() } }
                                    tests = tests + r
                                }
                                c.unbind(); delay(400)
                                for (l in lenses) l.maxJpeg?.let { m -> tests = tests + test(l.id, "Camera2", "$m") { f -> MaxResCamera(ctx).capture(MaxResOption(l.id, m, false), 0, f) } }
                                for (o in MaxResCamera.options(ctx).take(3)) tests = tests + test(o.cameraId, if (o.maximumMode) "Camera2 pixel tối đa" else "Camera2 cỡ lớn", "${o.size}") { f -> MaxResCamera(ctx).capture(o, 0, f) }
                            } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { vm.say("Không kiểm tra được: ${e.message}") } finally { c.unbind(); running = null }
                        }
                    }, enabled = running == null) { Text("Bắt đầu chụp thử") }
                    OutlinedButton({
                        val r = report?.getOrNull() ?: return@OutlinedButton
                        scope.launch(Dispatchers.IO) {
                            runCatching {
                                val u = vm.storage.save(Folder.REPORT, "VTP_Camera_Diagnostic.json", "application/json") { it.write(Json { prettyPrint = true; encodeDefaults = true }.encodeToString(DeviceReport.serializer(), r).toByteArray()) }
                                withContext(Dispatchers.Main) { ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("application/json").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null)) }
                            }.onFailure { vm.say("Không xuất được: ${it.message}") }
                        }
                    }, enabled = running == null && report?.isSuccess == true) { Text("Xuất JSON") }
                }
                running?.let { Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) { CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp); Text("  $it", color = Yellow, style = MaterialTheme.typography.bodySmall) } }
                for (t in tests) Info("${t.engine} #${t.cameraId}", if (t.ok) "✓ ${t.actual} · ${"%.1f".format(t.bytes / 1e6)} MB · ${t.millis} ms" else "✕ ${t.requested}: ${t.error}")
            }
            report?.onFailure { Text("Không đọc được thông tin camera: ${it.message}", Modifier.padding(16.dp), color = Danger) }
            val r = report?.getOrNull()
            if (r != null) {
                Section("Thiết bị") {
                    Info("Máy", "${r.manufacturer} ${r.model}"); Info("Android", "${r.android} (SDK ${r.sdk})"); Info("RAM", "${r.ramAvailableMb} / ${r.ramTotalMb} MB trống"); Info("Bộ nhớ trống", "${r.storageFreeMb / 1024} GB")
                    r.referenceHardware.forEach { Info("Hãng công bố", it) }
                }
                for (c in r.declaredByApi) Section("Camera ${c.id} · ${c.role}" + (c.physicalOf?.let { " (vật lý của $it)" } ?: "")) {
                    Info("Tiêu cự", c.equivalentFocalMm?.let { "≈ %.0f mm".format(it) } ?: "?"); Info("Khẩu độ", c.apertures.joinToString { "f/$it" }); Info("Mức hỗ trợ", c.hardwareLevel)
                    Info("Cảm biến", c.pixelArray.orEmpty() + (c.pixelArrayMaximum?.let { " · tối đa $it" } ?: "")); Info("JPEG lớn nhất", c.jpegSizes.firstOrNull().orEmpty()); Info("JPEG cỡ lớn", c.jpegHighResolutionSizes.joinToString().ifEmpty { "không công bố" })
                    Info("Pixel tối đa", c.jpegMaximumResolutionSizes.joinToString().ifEmpty { "không công bố" }); Info("Zoom", c.zoomRatio.orEmpty()); Info("Chống rung", listOfNotNull("OIS".takeIf { c.opticalStabilization }, "EIS".takeIf { c.videoStabilization }).joinToString().ifEmpty { "không công bố" })
                    Info("RAW", if (c.raw) "có" else "không"); Info("Chỉnh tay", if (c.manualSensor) "có" else "không"); Info("HDR/Đêm hãng", c.vendorExtensions.joinToString().ifEmpty { "không mở" }); Info("Camera vật lý", c.physicalIds.joinToString())
                }
                if (r.notSupported.isNotEmpty()) Section("Không được hỗ trợ") { r.notSupported.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall) } }
                if (r.notTested.isNotEmpty()) Section("Chưa kiểm thử") { r.notTested.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall) } }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}

/** Máy không có trình chọn file (hiếm gặp) thì báo cho người dùng, không để ứng dụng sập. */
internal fun <I> androidx.activity.result.ActivityResultLauncher<I>.open(vm: MainViewModel, input: I) {
    try { launch(input) } catch (_: android.content.ActivityNotFoundException) { vm.say("Máy không có ứng dụng chọn file phù hợp") }
}
