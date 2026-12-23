package com.vtp.shotcamera.ui

import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vtp.shotcamera.data.AppJson
import com.vtp.shotcamera.watermark.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.math.max
import kotlin.math.min

/** Thiết kế watermark. [mediaId] ≠ 0: chỉnh riêng cho một ảnh rồi xuất lại từ ảnh gốc. */
@Composable
fun EditorScreen(vm: MainViewModel, mediaId: Long, back: () -> Unit) {
    val settings = vm.settings.collectAsStateWithLifecycle().value ?: return
    val media = vm.media.collectAsStateWithLifecycle().value
    val target = if (mediaId != 0L) media.firstOrNull { it.id == mediaId } ?: return else null
    var cfg by remember { mutableStateOf(target?.let { AppJson.decodeFromString<WatermarkConfig>(it.configJson) } ?: settings.active) }
    val start = remember { cfg }
    val baseValues = remember {
        target?.let { AppJson.decodeFromString<WatermarkValues>(it.valuesJson) }
            ?: vm.previewValues(settings, vm.projects.value.firstOrNull { it.id == settings.job.projectId }, vm.location.fix.value, null, System.currentTimeMillis())
    }
    var values by remember { mutableStateOf(baseValues) }
    var tab by remember { mutableIntStateOf(0) }
    var selected by remember { mutableIntStateOf(-1) } // -1 = khối chữ, 0.. = logo
    var logoSource by remember { mutableStateOf<Uri?>(null) }
    var confirmExit by remember { mutableStateOf(false) }
    val sample = target ?: media.firstOrNull { !it.video }
    val bg by produceState<Bitmap?>(null, sample?.id) { value = sample?.let { vm.bitmap(it, 1400, true) } }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { logoSource = it }
    val exporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { u ->
        if (u != null) runCatching { vm.context.contentResolver.openOutputStream(u)!!.use { it.write(AppJson.encodeToString(WatermarkConfig.serializer(), cfg.copy(logos = emptyList())).toByteArray()) } }
            .onSuccess { vm.say("Đã xuất mẫu (không kèm logo)") }.onFailure { vm.say("Xuất mẫu lỗi: ${it.message}") }
    }
    val importer = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { u ->
        if (u != null) runCatching { AppJson.decodeFromString<WatermarkConfig>(vm.context.contentResolver.openInputStream(u)!!.use { it.readBytes().decodeToString() }) }
            .onSuccess { cfg = it.copy(id = "u${System.currentTimeMillis()}", logos = emptyList()); vm.say("Đã nhập mẫu “${it.name}”, bấm Lưu để giữ lại") }.onFailure { vm.say("File này không phải mẫu watermark") }
    }

    fun save(asNew: Boolean = false) {
        if (target != null) { vm.restamp(target, cfg, values); back(); return }
        val c = if (asNew) cfg.copy(id = "u${System.currentTimeMillis()}", name = cfg.name + " (bản sao)") else cfg
        vm.edit { s ->
            val list = if (s.templates.any { it.id == c.id }) s.templates.map { if (it.id == c.id) c else it } else s.templates + c
            if (s.personalMode) s.copy(templates = list, personalTemplate = c.id) else s.copy(templates = list, activeTemplate = c.id)
        }
        vm.say("Đã lưu mẫu “${c.name}”")
        back()
    }
    BackHandler(cfg != start || values != baseValues) { confirmExit = true }

    Page(if (target != null) "Sửa watermark" else "Thiết kế mẫu", { if (cfg != start || values != baseValues) confirmExit = true else back() }, {
        Button({ save() }, Modifier.padding(end = 10.dp)) { Text(if (target != null) "Xuất lại" else "Lưu") }
    }) { mod ->
        Column(mod.fillMaxSize()) {
            // Xem trước: kéo để di chuyển, chụm để phóng to thu nhỏ
            Box(Modifier.fillMaxWidth().weight(0.46f).background(DeepBlack), Alignment.Center) {
                val b = bg
                val ratio = if (b != null) b.width.toFloat() / b.height else 3f / 4
                Box(Modifier.padding(6.dp).aspectRatio(ratio).semantics { contentDescription = "Xem trước watermark" }) {
                    if (b != null) Image(b.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds) else Box(Modifier.fillMaxSize().background(Color(0xFF5E6672)))
                    val cur by rememberUpdatedState(cfg)
                    val curValues by rememberUpdatedState(values)
                    Canvas(Modifier.fillMaxSize().pointerInput(Unit) {
                        detectTapGestures { p ->
                            val s = vm.renderer.layout(cur, curValues, size.width, size.height)
                            val hit = s.logos.indexOfLast { it.contains(p.x, p.y) }
                            selected = if (hit >= 0) hit else -1
                            tab = if (hit >= 0) 2 else if (tab == 2) 1 else tab
                        }
                    }.pointerInput(Unit) {
                        detectTransformGestures { at, pan, zoom, _ ->
                            val s = vm.renderer.layout(cur, curValues, size.width, size.height)
                            val hit = s.logos.indexOfLast { it.contains(at.x, at.y) }
                            if (zoom == 1f) { if (hit >= 0) selected = hit else if (s.panel?.contains(at.x, at.y) == true) selected = -1 }
                            val m = min(size.width, size.height) * 0.028f * 2
                            val r = if (selected in s.logos.indices) s.logos[selected] else s.panel ?: return@detectTransformGestures
                            // Vị trí lưu theo tỉ lệ khoảng trống còn lại để đúng với mọi khổ ảnh
                            val fx = size.width - m - r.width()
                            val fy = size.height - m - r.height()
                            val dx = if (fx > 1) pan.x / fx else 0f
                            val dy = if (fy > 1) pan.y / fy else 0f
                            cfg = if (selected in cur.logos.indices) cur.copy(logos = cur.logos.mapIndexed { i, l ->
                                if (i != selected) l else l.copy(x = (l.x + dx).coerceIn(0f, 1f), y = (l.y + dy).coerceIn(0f, 1f), size = (l.size * zoom).coerceIn(0.04f, 0.95f))
                            }) else cur.copy(x = (cur.x + dx).coerceIn(0f, 1f), y = (cur.y + dy).coerceIn(0f, 1f), scale = (cur.scale * zoom).coerceIn(0.4f, 2.5f))
                        }
                    }) {
                        val s = vm.renderer.layout(cfg, values, size.width.toInt(), size.height.toInt())
                        drawIntoCanvas { s.draw(it.nativeCanvas) }
                        val r = if (selected in s.logos.indices) s.logos[selected] else s.panel
                        if (r != null && !r.isEmpty) drawRect(Orange, Offset(r.left - 6, r.top - 6), Size(r.width() + 12, r.height() + 12), style = Stroke(1.5.dp.toPx()))
                    }
                }
            }
            PrimaryTabRow(tab, containerColor = Carbon) { listOf("Nội dung", "Kiểu chữ", "Logo", "Vị trí").forEachIndexed { i, t -> Tab(tab == i, { tab = i }, text = { Text(t, maxLines = 1) }) } }
            Column(Modifier.weight(0.54f).fillMaxWidth().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp)) {
                when (tab) {
                    0 -> ContentTab(cfg, values, target != null, { cfg = it }) { values = it }
                    1 -> StyleTab(cfg) { cfg = it }
                    2 -> LogoTab(vm, cfg, selected, { selected = it }, { cfg = it }, if (target != null) null else ({
                        val l = cfg.logos
                        vm.edit { s -> s.copy(templates = s.templates.map { it.copy(logos = l) }) }
                        vm.say("Mọi mẫu đã dùng logo này")
                    })) { pick.open(vm, PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
                    3 -> PositionTab(cfg, selected) { cfg = it }
                }
                if (target == null) {
                    HorizontalDivider(Modifier.padding(vertical = 12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        TextButton({ save(true) }) { Text("Lưu thành mẫu mới") }
                        TextButton({ exporter.open(vm, "Mau_${cfg.name}.json") }) { Text("Xuất JSON") }
                        TextButton({ importer.open(vm, arrayOf("application/json", "text/plain", "application/octet-stream")) }) { Text("Nhập JSON") }
                    }
                    if (settings.templates.size > 1 && cfg.id.startsWith("u")) TextButton({
                        vm.edit { s -> s.copy(templates = s.templates.filter { it.id != cfg.id }, activeTemplate = if (s.activeTemplate == cfg.id) "site" else s.activeTemplate) }; back()
                    }) { Text("Xóa mẫu này", color = Danger) }
                    Templates.all.firstOrNull { it.id == cfg.id }?.let { d -> TextButton({ cfg = d.copy(logos = cfg.logos) }) { Text("Trả mẫu về mặc định") } }
                }
            }
        }
    }
    logoSource?.let { u -> LogoDialog(vm, u, { logoSource = null }) { file ->
        logoSource = null
        cfg = cfg.copy(logos = cfg.logos + LogoItem(file, x = 0f, y = 0f))
        selected = cfg.logos.lastIndex
    } }
    if (confirmExit) AlertDialog({ confirmExit = false }, { TextButton({ confirmExit = false; back() }) { Text("Bỏ thay đổi") } }, dismissButton = { TextButton({ confirmExit = false }) { Text("Tiếp tục sửa") } }, title = { Text("Chưa lưu thay đổi") })
}

@Composable
private fun ContentTab(c: WatermarkConfig, v: WatermarkValues, editValues: Boolean, set: (WatermarkConfig) -> Unit, setValues: (WatermarkValues) -> Unit) {
    if (!editValues) Field("Tên mẫu", c.name) { set(c.copy(name = it)) }
    Field("Tiêu đề (để trống nếu không cần)", c.heading) { set(c.copy(heading = it)) }
    Text("Dùng {COMPANY}, {DEPARTMENT}, {STATUS}… để lấy dữ liệu tự động.", color = Silver, style = MaterialTheme.typography.bodySmall)
    if (c.layout == Layout.CLOCK) Field("Dòng phụ", c.subheading) { set(c.copy(subheading = it)) }
    ToggleRow("Giờ", c.showTime) { set(c.copy(showTime = it)) }
    ToggleRow("Giây", c.showSeconds) { set(c.copy(showSeconds = it)) }
    ToggleRow("Ngày", c.showDate) { set(c.copy(showDate = it)) }
    ToggleRow("Thứ", c.showWeekday) { set(c.copy(showWeekday = it)) }
    ToggleRow("Mã QR (mã ảnh, thời gian, tọa độ)", c.showQr) { set(c.copy(showQr = it)) }
    ToggleRow("Bản đồ thu nhỏ", c.showMap, "Cần mạng; gửi tọa độ tới OpenStreetMap để tải bản đồ") { set(c.copy(showMap = it)) }
    if (editValues) Text("Thời gian và GPS của ảnh không sửa được. Chỉ nội dung mô tả bên dưới sửa được.", Modifier.padding(vertical = 6.dp), color = Yellow, style = MaterialTheme.typography.bodySmall)

    Text("Các dòng thông tin", Modifier.padding(top = 10.dp), color = Orange, style = MaterialTheme.typography.titleSmall)
    Text("Chạm vào một dòng để gõ nội dung. Khung xem trước là đúng những gì sẽ in lên ảnh.", color = Silver, style = MaterialTheme.typography.bodySmall)
    c.fields.forEachIndexed { i, f ->
        fun put(n: FieldItem) = set(c.copy(fields = c.fields.mapIndexed { k, o -> if (k == i) n else o }))
        fun move(d: Int) { val l = c.fields.toMutableList(); l.add(i + d, l.removeAt(i)); set(c.copy(fields = l)) }
        val auto = v.fields[f.key].orEmpty()
        val line = f.content(v)
        var open by remember(f.key, f.uid) { mutableStateOf(f.key == FieldKey.CUSTOM && f.label.isBlank() && f.value.isBlank()) }
        Surface(Modifier.padding(vertical = 4.dp), RoundedCornerShape(12.dp), Panel) {
            Column(Modifier.padding(horizontal = 10.dp, vertical = 2.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(f.on, { put(f.copy(on = it)) })
                    Column(Modifier.weight(1f).clickable { open = !open }.padding(vertical = 6.dp)) {
                        Text(f.label.ifBlank { f.key.label }, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            when {
                                !f.on -> "Đang tắt"
                                line != null -> "In: " + listOf(line.prefix, line.text).filter { it.isNotBlank() }.joinToString(": ")
                                f.key.editable -> "Đang trống, chưa in lên ảnh. Chạm để gõ nội dung"
                                else -> "Chưa có dữ liệu GPS"
                            },
                            color = if (f.on && line == null) Yellow else Silver, style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis,
                        )
                    }
                    IconButton({ move(-1) }, enabled = i > 0) { Icon(Icons.Default.ArrowUpward, "Lên") }
                    IconButton({ move(1) }, enabled = i < c.fields.lastIndex) { Icon(Icons.Default.ArrowDownward, "Xuống") }
                    IconButton({ open = !open }) { Icon(Icons.Default.Tune, "Tùy chọn dòng") }
                }
                if (open) {
                    if (f.key.editable) {
                        // Ảnh đã chụp: sửa thẳng dữ liệu của ảnh đó; mẫu: gõ chữ cố định cho mọi ảnh
                        val own = editValues && f.key != FieldKey.CUSTOM && f.value.isBlank()
                        Field("Nội dung in lên ảnh", if (own) auto else f.value) { t -> if (own) setValues(v.copy(fields = v.fields + (f.key to t))) else put(f.copy(value = t)) }
                        if (!editValues && f.key != FieldKey.CUSTOM) Text(
                            "Để trống thì lấy “${f.key.label}” nhập ở màn hình chụp" + (if (auto.isNotBlank()) " (đang là: $auto)" else "") + ". Gõ vào đây thì mọi ảnh dùng mẫu này đều in chữ đó.",
                            color = Silver, style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    Field("Nhãn đứng trước (không bắt buộc)", f.label) { put(f.copy(label = it)) }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        FilterChip(f.showLabel, { put(f.copy(showLabel = !f.showLabel)) }, { Text("Hiện nhãn") }); Spacer(Modifier.width(8.dp))
                        FilterChip(f.highlight, { put(f.copy(highlight = !f.highlight)) }, { Text("Tô màu nổi bật") }); Spacer(Modifier.weight(1f))
                        TextButton({ set(c.copy(fields = c.fields.filterIndexed { k, _ -> k != i })) }) { Text("Bỏ", color = Danger) }
                    }
                }
            }
        }
    }
    var menu by remember { mutableStateOf(false) }
    Box {
        Row {
            TextButton({ set(c.copy(fields = c.fields + FieldItem(FieldKey.CUSTOM, uid = (c.fields.maxOfOrNull { it.uid } ?: 0) + 1))) }) { Icon(Icons.Default.Add, null); Text(" Dòng tự gõ") }
            TextButton({ menu = true }) { Icon(Icons.Default.PlaylistAdd, null); Text(" Dòng có sẵn") }
        }
        DropdownMenu(menu, { menu = false }) {
            FieldKey.entries.filter { k -> k != FieldKey.CUSTOM && c.fields.none { it.key == k } }.forEach { k ->
                DropdownMenuItem({ Text("${k.group} · ${k.label}") }, { menu = false; set(c.copy(fields = c.fields + FieldItem(k, uid = (c.fields.maxOfOrNull { it.uid } ?: 0) + 1))) })
            }
        }
    }
}

private val palette = listOf(0xFFFFFFFF, 0xFFFFC400, 0xFFFF8A00, 0xFFE53935, 0xFF00AA13, 0xFF1B6FC2, 0xFF003865, 0xFF6A4BC3, 0xFF00788A, 0xFF795548, 0xFFB8BDC7, 0xFF101114)

@Composable
private fun ColorRow(title: String, v: Long, set: (Long) -> Unit) {
    Text(title, Modifier.padding(top = 10.dp), color = Silver, style = MaterialTheme.typography.labelMedium)
    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(vertical = 8.dp)) {
        items(palette) { c -> Box(Modifier.size(34.dp).clip(CircleShape).background(Color(c)).border(if (c == v) 3.dp else 1.dp, if (c == v) Orange else Color(0xFF565B66), CircleShape).clickable { set(c) }) }
    }
}

@Composable
private fun Knob(title: String, v: Float, r: ClosedFloatingPointRange<Float>, text: String, set: (Float) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(title, Modifier.width(118.dp), style = MaterialTheme.typography.bodyMedium)
        Slider(v, set, Modifier.weight(1f), valueRange = r)
        Text(text, Modifier.width(48.dp).padding(start = 8.dp), color = Silver, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun StyleTab(c: WatermarkConfig, set: (WatermarkConfig) -> Unit) {
    Text("Bố cục", color = Silver, style = MaterialTheme.typography.labelMedium)
    ChipRow(Layout.entries.map { it to it.label }, c.layout) { set(c.copy(layout = it)) }
    Text("Phông chữ", color = Silver, style = MaterialTheme.typography.labelMedium)
    ChipRow(FontChoice.entries.map { it to it.label }, c.font) { set(c.copy(font = it)) }
    Knob("Cỡ chữ", c.scale, 0.4f..2.5f, "%.0f%%".format(c.scale * 100)) { set(c.copy(scale = it)) }
    Knob("Rộng tối đa", c.maxWidth, 0.3f..1f, "%.0f%%".format(c.maxWidth * 100)) { set(c.copy(maxWidth = it)) }
    Knob("Giãn dòng", c.lineSpacing, 0.9f..1.8f, "%.2f".format(c.lineSpacing)) { set(c.copy(lineSpacing = it)) }
    Text("Căn chữ", color = Silver, style = MaterialTheme.typography.labelMedium)
    ChipRow(listOf(0 to "Trái", 1 to "Giữa", 2 to "Phải"), c.align) { set(c.copy(align = it)) }
    ToggleRow("Đổ bóng chữ", c.shadow) { set(c.copy(shadow = it)) }
    ToggleRow("Viền chữ đen", c.outline, "Dễ đọc trên nền trời sáng") { set(c.copy(outline = it)) }
    ColorRow("Màu chữ", c.textColor) { set(c.copy(textColor = it)) }
    ColorRow("Màu nổi bật", c.highlightColor) { set(c.copy(highlightColor = it)) }
    ColorRow("Màu nhấn (đường kẻ, tiêu đề)", c.accentColor) { set(c.copy(accentColor = it)) }
    ColorRow("Màu nền", c.bgColor) { set(c.copy(bgColor = it)) }
    Knob("Độ đậm nền", c.bgAlpha, 0f..1f, "%.0f%%".format(c.bgAlpha * 100)) { set(c.copy(bgAlpha = it)) }
    Knob("Bo góc", c.corner, 0f..40f, "%.0f".format(c.corner)) { set(c.copy(corner = it)) }
}

@Composable
private fun LogoTab(vm: MainViewModel, c: WatermarkConfig, sel: Int, select: (Int) -> Unit, set: (WatermarkConfig) -> Unit, forAll: (() -> Unit)?, add: () -> Unit) {
    val dir = File(vm.context.filesDir, "logos")
    val saved = remember(c.logos) { dir.listFiles()?.filter { it.extension == "png" }?.sortedByDescending { it.lastModified() }.orEmpty() }
    Button(add, Modifier.fillMaxWidth()) { Icon(Icons.Default.AddPhotoAlternate, null); Text("  Thêm logo từ ảnh (xóa nền được)") }
    if (saved.isNotEmpty()) {
        Text("Logo đã lưu – chạm để thêm", Modifier.padding(top = 10.dp), color = Silver, style = MaterialTheme.typography.labelMedium)
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(vertical = 8.dp)) {
            items(saved, key = { it.name }) { f ->
                val b = remember(f.name) { vm.renderer.image(f.path) }
                Box(Modifier.size(76.dp, 56.dp).clip(RoundedCornerShape(10.dp)).background(Color(0xFF7A828E)).clickable { set(c.copy(logos = c.logos + LogoItem(f.name))); select(c.logos.size) }.padding(6.dp)) {
                    b?.let { Image(it.asImageBitmap(), "Logo đã lưu", Modifier.fillMaxSize()) }
                }
            }
        }
    }
    c.logos.forEachIndexed { i, l ->
        fun put(n: LogoItem) = set(c.copy(logos = c.logos.mapIndexed { k, o -> if (k == i) n else o }))
        Surface(Modifier.padding(vertical = 5.dp).clickable { select(i) }, RoundedCornerShape(12.dp), Panel, border = if (sel == i) androidx.compose.foundation.BorderStroke(1.5.dp, Orange) else null) {
            Column(Modifier.padding(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Logo ${i + 1}", Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                    TextButton({ set(c.copy(logos = c.logos.filterIndexed { k, _ -> k != i })); select(-1) }) { Text("Bỏ", color = Danger) }
                }
                Knob("Kích thước", l.size, 0.04f..0.95f, "%.0f%%".format(l.size * 100)) { put(l.copy(size = it)) }
                Knob("Độ rõ", l.alpha, 0.1f..1f, "%.0f%%".format(l.alpha * 100)) { put(l.copy(alpha = it)) }
                ChipRow(listOf((0f to 0f) to "Trên trái", (0.5f to 0f) to "Trên giữa", (1f to 0f) to "Trên phải", (0f to 1f) to "Dưới trái", (1f to 1f) to "Dưới phải", (0.5f to 0.5f) to "Giữa"), l.x to l.y) { (x, y) -> put(l.copy(x = x, y = y)) }
            }
        }
    }
    if (c.logos.isNotEmpty() && forAll != null) TextButton(forAll) { Text("Dùng logo này cho mọi mẫu") }
    Text("Trên khung xem trước: kéo logo để di chuyển, chụm hai ngón để đổi cỡ.", Modifier.padding(top = 6.dp), color = Silver, style = MaterialTheme.typography.bodySmall)
}

@Composable
private fun PositionTab(c: WatermarkConfig, sel: Int, set: (WatermarkConfig) -> Unit) {
    val logo = c.logos.getOrNull(sel)
    Text(if (logo != null) "Vị trí logo ${sel + 1}" else "Vị trí khối chữ", color = Silver)
    val cx = logo?.x ?: c.x
    val cy = logo?.y ?: c.y
    Column(Modifier.padding(vertical = 10.dp), Arrangement.spacedBy(8.dp)) {
        for (y in listOf(0f, 0.5f, 1f)) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (x in listOf(0f, 0.5f, 1f)) {
                val on = cx == x && cy == y
                Box(Modifier.weight(1f).height(46.dp).clip(RoundedCornerShape(10.dp)).background(if (on) Orange else Panel).clickable {
                    set(if (logo != null) c.copy(logos = c.logos.mapIndexed { i, l -> if (i == sel) l.copy(x = x, y = y) else l }) else c.copy(x = x, y = y))
                })
            }
        }
    }
    Text("Hoặc kéo trực tiếp trên khung xem trước.", color = Silver, style = MaterialTheme.typography.bodySmall)
}

/** Nhập logo: xóa nền, chạm chọn màu nền, thêm viền trắng, xem trước trên nền ca-rô. */
@Composable
fun LogoDialog(vm: MainViewModel, uri: Uri, cancel: () -> Unit, done: (String) -> Unit) {
    val ctx = LocalContext.current
    var remove by remember { mutableStateOf(true) }
    var tol by remember { mutableFloatStateOf(18f) }
    var all by remember { mutableStateOf(false) }
    var outline by remember { mutableFloatStateOf(0f) }
    var pick by remember { mutableStateOf<Int?>(null) }
    var failed by remember { mutableStateOf(false) }
    val src by produceState<Bitmap?>(null, uri) {
        value = withContext(Dispatchers.IO) {
            runCatching {
                ImageDecoder.decodeBitmap(ImageDecoder.createSource(ctx.contentResolver, uri)) { d, i, _ ->
                    // 2000 px đủ nét cho logo chiếm trọn chiều ngang bản in
                    val k = 2000f / max(i.size.width, i.size.height)
                    if (k < 1) d.setTargetSize(max(1, (i.size.width * k).toInt()), max(1, (i.size.height * k).toInt()))
                    d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                }
            }.onFailure { failed = true }.getOrNull()
        }
    }
    var out by remember { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(src, remove, tol, all, outline, pick) {
        val s = src ?: return@LaunchedEffect
        delay(120) // gom các bước kéo thanh trượt
        out = withContext(Dispatchers.Default) { LogoTools.process(s, LogoTools.Options(tol.toInt(), all, pick, outline = outline.toInt()), remove) }
    }
    Dialog(cancel, DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxWidth(0.95f), RoundedCornerShape(20.dp), Carbon) {
            Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp)) {
                Text("Thêm logo", style = MaterialTheme.typography.titleLarge)
                Row(Modifier.padding(vertical = 10.dp), Arrangement.spacedBy(10.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text("Ảnh gốc – chạm vào màu nền", color = Silver, style = MaterialTheme.typography.bodySmall)
                        Box(Modifier.fillMaxWidth().height(130.dp).background(Color(0xFF33363E)), Alignment.Center) {
                            src?.let { s ->
                                Image(s.asImageBitmap(), "Ảnh logo gốc", Modifier.aspectRatio(s.width.toFloat() / s.height, matchHeightConstraintsFirst = s.height > s.width / 1.3f).pointerInput(s) {
                                    detectTapGestures { p -> pick = s.getPixel((p.x / size.width * s.width).toInt().coerceIn(0, s.width - 1), (p.y / size.height * s.height).toInt().coerceIn(0, s.height - 1)); remove = true }
                                }, contentScale = ContentScale.FillBounds)
                            }
                            if (failed) Text("Không mở được ảnh này", color = Danger)
                        }
                    }
                    Column(Modifier.weight(1f)) {
                        Text("Kết quả", color = Silver, style = MaterialTheme.typography.bodySmall)
                        Box(Modifier.fillMaxWidth().height(130.dp), Alignment.Center) {
                            Canvas(Modifier.fillMaxSize()) {
                                val s = 10.dp.toPx()
                                for (y in 0..(size.height / s).toInt()) for (x in 0..(size.width / s).toInt()) drawRect(if ((x + y) % 2 == 0) Color(0xFF9AA1AD) else Color(0xFF7C8490), Offset(x * s, y * s), Size(s, s))
                            }
                            out?.let { Image(it.asImageBitmap(), "Logo sau xử lý", Modifier.fillMaxSize().padding(6.dp)) }
                        }
                    }
                }
                ToggleRow("Xóa nền", remove) { remove = it }
                if (remove) {
                    Knob("Mức xóa", tol, 1f..60f, "%.0f".format(tol)) { tol = it }
                    ToggleRow("Xóa cả bên trong chữ", all, "Bật khi còn sót nền ở lỗ chữ O, A, R") { all = it }
                }
                Knob("Viền trắng", outline, 0f..40f, "%.0f".format(outline)) { outline = it }
                Row(Modifier.fillMaxWidth().padding(top = 10.dp), Arrangement.spacedBy(10.dp)) {
                    OutlinedButton(cancel, Modifier.weight(1f)) { Text("Hủy") }
                    Button({
                        val f = File(File(ctx.filesDir, "logos").apply { mkdirs() }, "logo_${System.currentTimeMillis()}.png")
                        f.outputStream().use { out!!.compress(Bitmap.CompressFormat.PNG, 100, it) }
                        done(f.name)
                    }, Modifier.weight(1f), enabled = out != null) { Text("Dùng logo") }
                }
            }
        }
    }
}
