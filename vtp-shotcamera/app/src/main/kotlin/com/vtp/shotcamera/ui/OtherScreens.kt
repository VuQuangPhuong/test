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
import com.vtp.shotcamera.data.Folder
import com.vtp.shotcamera.data.Project
import com.vtp.shotcamera.imaging.ExifFacts
import com.vtp.shotcamera.imaging.Values
import com.vtp.shotcamera.jpeg.JpegInfo
import com.vtp.shotcamera.report.Format
import com.vtp.shotcamera.report.ReportSpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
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
            }
            Section("Lưu ảnh") {
                Text("Mỗi lần chụp, thư viện máy có một ảnh watermark đủ số pixel. Ảnh gốc cất riêng trong VTP để sửa lại watermark khi cần.", color = Silver, style = MaterialTheme.typography.bodySmall)
                ToggleRow("Tạo bản có watermark", s.stampPhotos) { v -> vm.edit { it.copy(stampPhotos = v) } }
                ToggleRow("Hiện cả ảnh gốc trong thư viện máy", s.showOriginals, "Bật thì mỗi lần chụp sẽ có hai ảnh, áp dụng cho ảnh chụp từ lúc bật") { v -> vm.setShowOriginals(v) }
                val used by produceState(0 to 0L, s.showOriginals) { value = withContext(Dispatchers.IO) { vm.storage.hiddenUsage() } }
                if (used.first > 0) Text("Đang cất ${used.first} ảnh gốc, ${"%.0f".format(used.second / 1e6)} MB. Nếu gỡ ứng dụng, chọn “Giữ dữ liệu ứng dụng” để không mất.", color = Silver, style = MaterialTheme.typography.bodySmall)
                ToggleRow("Tạo thêm bản nhẹ 2048 px", s.lightCopy, "Để gửi tin nhắn khi mạng yếu") { v -> vm.edit { it.copy(lightCopy = v) } }
            }
            Section("Riêng tư") {
                ToggleRow("Khóa ứng dụng", s.appLock, if (lockOk) "Mở bằng vân tay, khuôn mặt hoặc mã khóa máy" else "Máy chưa đặt khóa màn hình", enabled = lockOk) { v -> vm.edit { it.copy(appLock = v) } }
                ToggleRow("Mặc định xóa GPS khi chia sẻ", s.stripGpsOnShare) { v -> vm.edit { it.copy(stripGpsOnShare = v) } }
                Text("Ứng dụng không có quảng cáo, không theo dõi, không tải ảnh lên mạng.", color = Silver, style = MaterialTheme.typography.bodySmall)
            }
            Section("Sao lưu") {
                LinkRow("Sao lưu ngay", "Cấu hình, mẫu, logo, dự án, danh sách ảnh. Không gồm file ảnh.") { vm.backupNow() }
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


/** Máy không có trình chọn file (hiếm gặp) thì báo cho người dùng, không để ứng dụng sập. */
internal fun <I> androidx.activity.result.ActivityResultLauncher<I>.open(vm: MainViewModel, input: I) {
    try { launch(input) } catch (_: android.content.ActivityNotFoundException) { vm.say("Máy không có ứng dụng chọn file phù hợp") }
}
