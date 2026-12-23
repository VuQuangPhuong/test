package com.vtp.shotcamera.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.vtp.shotcamera.data.AppSettings
import com.vtp.shotcamera.data.JobInfo
import com.vtp.shotcamera.data.MediaItem
import com.vtp.shotcamera.data.Project
import com.vtp.shotcamera.imaging.Values
import com.vtp.shotcamera.location.GeoFix
import com.vtp.shotcamera.watermark.FieldItem
import com.vtp.shotcamera.watermark.FieldKey
import com.vtp.shotcamera.watermark.WatermarkConfig
import com.vtp.shotcamera.watermark.WatermarkValues
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun rememberThumb(vm: MainViewModel, m: MediaItem, side: Int, original: Boolean = false): Bitmap? {
    val b by produceState<Bitmap?>(null, m.id, m.watermarkUri, original) { value = vm.thumbnail(m, side, original) ?: value }
    return b
}

/** Dữ liệu mẫu chỉ dùng để vẽ hình minh họa mẫu trong bảng chọn, không bao giờ ghi vào ảnh. */
fun sampleValues(real: WatermarkValues): WatermarkValues {
    val demo = mapOf(
        FieldKey.PROJECT to "Tên dự án", FieldKey.SITE to "Tên công trình", FieldKey.WORK_ITEM to "Hạng mục", FieldKey.DEVICE to "Mã thiết bị", FieldKey.TASK to "Nội dung công việc",
        FieldKey.STATUS to "Tình trạng", FieldKey.QUANTITY to "Khối lượng", FieldKey.ADDRESS to "Địa chỉ từ GPS", FieldKey.COORDS to "Tọa độ từ GPS", FieldKey.PERSON to "Người chụp",
        FieldKey.NOTE to "Ghi chú", FieldKey.AREA to "Khu vực", FieldKey.CONTRACTOR to "Tổng thầu", FieldKey.SUBCONTRACTOR to "Nhà thầu", FieldKey.CONSULTANT to "Tư vấn giám sát",
        FieldKey.ACCURACY to "±5 m", FieldKey.ALTITUDE to "3 m", FieldKey.HEADING to "90° Đông", FieldKey.UNIT_NAME to "Đơn vị",
    )
    return real.copy(fields = demo + real.fields)
}

@Composable
fun TemplateSheet(vm: MainViewModel, s: AppSettings, close: () -> Unit, edit: () -> Unit) {
    val real = remember { vm.previewValues(s, vm.projects.value.firstOrNull { it.id == s.job.projectId }, vm.location.fix.value, null, System.currentTimeMillis()) }
    Column(Modifier.fillMaxHeight(0.86f).padding(horizontal = 14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Mẫu watermark", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
            Button(edit) { Text("Chỉnh mẫu, logo") }
        }
        Text("Hình minh họa dùng chữ mẫu cho dòng đang trống. Ảnh chụp chỉ in dòng có nội dung.", color = Silver, style = MaterialTheme.typography.bodySmall)
        ToggleRow("Đóng dấu lên ảnh", s.stampPhotos, "Tắt thì chỉ lưu ảnh gốc") { v -> vm.edit { it.copy(stampPhotos = v) } }
        LazyVerticalGrid(GridCells.Fixed(2), Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(vertical = 10.dp)) {
            items(s.templates, key = { it.id }) { t ->
                val on = t.id == s.active.id
                // Dòng người dùng đã tự đặt chữ thì minh họa đúng như sẽ in, không chèn chữ mẫu
                val own = t.fields.filter { it.label.isNotBlank() || it.value.isNotBlank() }.map { it.key }.toSet()
                val values = remember(t, real) { sampleValues(real).let { d -> d.copy(fields = d.fields.filterKeys { it !in own } + real.fields) } }
                TemplateCard(vm, t, values, on) { vm.edit { if (it.personalMode) it.copy(personalTemplate = t.id) else it.copy(activeTemplate = t.id) }; close() }
            }
        }
    }
}

@Composable
fun TemplateCard(vm: MainViewModel, t: WatermarkConfig, v: WatermarkValues, on: Boolean, click: () -> Unit) {
    val img by produceState<Bitmap?>(null, t, v) {
        value = withContext(Dispatchers.Default) {
            Bitmap.createBitmap(480, 360, Bitmap.Config.ARGB_8888).also { b ->
                val c = android.graphics.Canvas(b)
                c.drawColor(0xFF6E7682.toInt())
                vm.renderer.layout(t.copy(maxWidth = 0.9f), v, 480, 360).draw(c)
            }
        }
    }
    Column(Modifier.clip(RoundedCornerShape(12.dp)).border(if (on) 2.dp else 1.dp, if (on) Orange else Color(0xFF33363E), RoundedCornerShape(12.dp)).clickable(onClick = click)) {
        Box(Modifier.fillMaxWidth().aspectRatio(4f / 3).background(Color(0xFF6E7682))) { img?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize()) } }
        Text(t.name, Modifier.padding(10.dp), color = if (on) Orange else Color.White, style = MaterialTheme.typography.labelLarge, maxLines = 1)
    }
}

@Composable
fun JobSheet(vm: MainViewModel, s: AppSettings, projects: List<Project>, close: () -> Unit) {
    var j by remember { mutableStateOf(s.job) }
    var personal by remember { mutableStateOf(s.personalMode) }
    var name by remember { mutableStateOf(s.profile.name) }
    val p = projects.firstOrNull { it.id == j.projectId }
    Column(Modifier.fillMaxHeight(0.9f).imePadding()) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
            Text("Nội dung ghi lên ảnh", style = MaterialTheme.typography.titleLarge)
            ToggleRow("Chế độ cá nhân", personal, "Ẩn công ty, công trình và GPS") { personal = it }
            if (!personal) {
                Text("Dự án / công trình", color = Silver, style = MaterialTheme.typography.labelMedium)
                ChipRow(listOf(0L to "Không") + projects.filter { !it.archived }.map { it.id to it.display }, j.projectId) { j = j.copy(projectId = it) }
                if (p != null && p.itemList.isNotEmpty()) {
                    Text("Hạng mục", color = Silver, style = MaterialTheme.typography.labelMedium)
                    ChipRow(p.itemList.map { it to it }, j.workItem) { j = j.copy(workItem = it) }
                }
                Field("Hạng mục", j.workItem) { j = j.copy(workItem = it) }
                Field("Công việc", j.task) { j = j.copy(task = it) }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Field("Khu vực", j.area, Modifier.weight(1f)) { j = j.copy(area = it) }
                    Field("Mã thiết bị", j.device, Modifier.weight(1f)) { j = j.copy(device = it) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Field("Đơn vị thi công", j.unitName, Modifier.weight(1f)) { j = j.copy(unitName = it) }
                    Field("Khối lượng", j.quantity, Modifier.weight(1f)) { j = j.copy(quantity = it) }
                }
                Text("Tình trạng", color = Silver, style = MaterialTheme.typography.labelMedium)
                ChipRow(listOf("", "Trước", "Trong", "Sau", "Đạt", "Không đạt", "Đã hoàn thành", "Tồn tại").map { it to it.ifEmpty { "Bỏ trống" } }, j.status) { j = j.copy(status = it) }
            }
            Field("Ghi chú", j.note, single = false) { j = j.copy(note = it) }
            Field("Người chụp", name) { name = it }
        }
        // Nhập mà mẫu không có dòng tương ứng thì chữ sẽ không lên ảnh: nói rõ và cho thêm ngay
        val shown = s.active.fields.filter { it.on }.map { it.key }.toSet()
        val missing = (if (personal) listOf(FieldKey.NOTE to j.note) else listOf(
            FieldKey.WORK_ITEM to j.workItem, FieldKey.TASK to j.task, FieldKey.AREA to j.area, FieldKey.DEVICE to j.device,
            FieldKey.UNIT_NAME to j.unitName, FieldKey.QUANTITY to j.quantity, FieldKey.STATUS to j.status, FieldKey.NOTE to j.note,
        )).filter { (k, t) -> t.isNotBlank() && k !in shown && "{${k.name}}" !in s.active.heading + s.active.subheading }.map { it.first }
        if (missing.isNotEmpty()) Column(Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
            Text("Mẫu “${s.active.name}” chưa có dòng: ${missing.joinToString { it.label }}. Các nội dung này sẽ không in lên ảnh.", color = Yellow, style = MaterialTheme.typography.bodySmall)
            TextButton({
                val id = s.active.id
                vm.edit { st -> st.copy(templates = st.templates.map { t ->
                    if (t.id != id) t else t.copy(fields = t.fields.map { if (it.key in missing) it.copy(on = true) else it } + missing.filter { k -> t.fields.none { it.key == k } }.map { FieldItem(it) })
                }) }
            }) { Text("Thêm các dòng này vào mẫu") }
        }
        Row(Modifier.fillMaxWidth().padding(16.dp), Arrangement.spacedBy(10.dp)) {
            OutlinedButton({ j = JobInfo(projectId = j.projectId) }, Modifier.weight(1f)) { Text("Xóa nội dung") }
            Button({ vm.edit { it.copy(job = j, personalMode = personal, profile = it.profile.copy(name = name)) }; close() }, Modifier.weight(1f)) { Text("Lưu") }
        }
    }
}

@Composable
fun GpsSheet(vm: MainViewModel, s: AppSettings, fix: GeoFix?, heading: Float?, now: Long) {
    val ctx = LocalContext.current
    Column(Modifier.padding(bottom = 24.dp).verticalScroll(rememberScrollState())) {
        Section("Vị trí") {
            ToggleRow("Dùng GPS khi chụp", s.gps) { v -> vm.edit { it.copy(gps = v) } }
            when {
                !s.gps -> Unit
                !vm.location.permitted() -> Text("Chưa cấp quyền vị trí. Mở Cài đặt ứng dụng → Quyền → Vị trí.", color = Danger)
                !vm.location.enabled() -> {
                    Text("Vị trí của máy đang tắt.", color = Danger)
                    TextButton({ ctx.startActivity(Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS)) }) { Text("Bật vị trí") }
                }
                fix == null -> Text("Đang dò vị trí. Ra chỗ thoáng để bắt vệ tinh nhanh hơn.", color = Yellow)
                else -> {
                    Text(fix.address ?: "Chưa tra được địa chỉ (cần mạng). Tọa độ vẫn dùng bình thường.")
                    Text(Values.decimal(fix.lat, fix.lng), Modifier.padding(top = 6.dp), color = Yellow)
                    Text(Values.dms(fix.lat, fix.lng), color = Silver, style = MaterialTheme.typography.bodySmall)
                    Text("Sai số ±${fix.accuracy?.toInt() ?: "?"} m · cập nhật ${((now - fix.time) / 1000).coerceAtLeast(0)} giây trước" + (heading?.let { " · hướng ${Values.direction(it)}" } ?: ""), color = Silver, style = MaterialTheme.typography.bodySmall)
                    if ((fix.accuracy ?: 0f) > 50) Text("Độ chính xác thấp, nên chờ thêm trước khi chụp.", color = Yellow)
                    if (fix.mock) Text("Android báo vị trí này là GIẢ LẬP. Ảnh sẽ bị ghi nhận như vậy.", color = Danger)
                    val p = vm.projects.collectAsState().value.firstOrNull { it.id == s.job.projectId }
                    if (p?.lat != null && p.lng != null) {
                        val d = GeoFix.distance(fix.lat, fix.lng, p.lat, p.lng)
                        Text(if (d <= s.siteRadiusM) "Trong khu vực ${p.display}" else "NGOÀI khu vực ${p.display}: cách ${"%.1f".format(d / 1000)} km", color = if (d <= s.siteRadiusM) Color(0xFF5CD66B) else Danger)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton({ ctx.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Tọa độ", Values.decimal(fix.lat, fix.lng))); vm.say("Đã chép tọa độ") }) { Text("Chép tọa độ") }
                        TextButton({ openMap(ctx, fix.lat, fix.lng) }) { Text("Mở bản đồ") }
                        if (p != null) TextButton({ vm.saveProject(p.copy(lat = fix.lat, lng = fix.lng)); vm.say("Đã đặt vị trí này cho ${p.display}") }) { Text("Đặt làm vị trí dự án") }
                    }
                }
            }
        }
    }
}

fun openMap(ctx: Context, lat: Double, lng: Double) {
    val q = "$lat,$lng"
    runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:$q?q=$q"))) }
        .onFailure { runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/maps/search/?api=1&query=$q"))) } }
}
