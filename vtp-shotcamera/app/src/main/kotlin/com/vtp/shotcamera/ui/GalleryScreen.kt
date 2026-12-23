package com.vtp.shotcamera.ui

import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vtp.shotcamera.data.MediaItem
import com.vtp.shotcamera.data.Source
import com.vtp.shotcamera.data.StampState
import com.vtp.shotcamera.data.Storage
import com.vtp.shotcamera.data.TimeSource
import com.vtp.shotcamera.imaging.ExifFacts
import com.vtp.shotcamera.imaging.Values
import com.vtp.shotcamera.jpeg.JpegInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
@Composable
fun GalleryScreen(vm: MainViewModel, go: (String) -> Unit) {
    val ctx = LocalContext.current
    val all by vm.media.collectAsStateWithLifecycle()
    val sel by vm.selection.collectAsStateWithLifecycle()
    val pending by vm.pending.collectAsStateWithLifecycle()
    val s = vm.settings.collectAsStateWithLifecycle().value ?: return
    var q by rememberSaveable { mutableStateOf("") }
    var filter by rememberSaveable { mutableStateOf("all") }
    var share by remember { mutableStateOf(false) }
    var del by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(100)) { if (it.isNotEmpty()) vm.ingestUris(Source.IMPORTED, it) }
    val list = remember(all, q, filter) {
        // Bỏ dấu để gõ "ben mau" vẫn ra "Bến Mẫu"
        fun norm(t: String) = java.text.Normalizer.normalize(t, java.text.Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").replace('đ', 'd').replace('Đ', 'D').lowercase()
        val words = norm(q).split(' ').filter { it.isNotBlank() }
        all.filter { m ->
            when (filter) { "fav" -> m.favorite; "video" -> m.video; "err" -> m.state == StampState.FAILED || m.state == StampState.CANCELLED; "orig" -> m.watermarkUri == null; else -> true } && (words.isEmpty() || run {
                val hay = norm(listOfNotNull(m.code, m.name, m.project, m.site, m.workItem, m.area, m.device, m.task, m.note, m.person, m.address, m.takenAt?.let(Values::date)).joinToString(" "))
                words.all { it in hay }
            })
        }
    }
    val chosen = all.filter { it.id in sel }
    BackHandler(sel.isNotEmpty()) { vm.selection.value = emptySet() }

    Column(Modifier.fillMaxSize()) {
        if (sel.isEmpty()) TopAppBar({ Text("Thư viện") }, actions = {
            TextButton({ pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) { Icon(Icons.Default.AddPhotoAlternate, null); Text(" Nhập ảnh") }
        }, windowInsets = WindowInsets(0)) else TopAppBar({ Text("Đã chọn ${sel.size}") }, navigationIcon = { IconButton({ vm.selection.value = emptySet() }) { Icon(Icons.Default.Close, "Bỏ chọn") } }, actions = {
            IconButton({ share = true }) { Icon(Icons.Default.Share, "Chia sẻ") }
            IconButton({ go("report") }) { Icon(Icons.Default.Assessment, "Lập báo cáo") }
            if (chosen.count { !it.video } in 2..9) IconButton({ go("collage") }) { Icon(Icons.Default.GridView, "Ghép ảnh") }
            IconButton({ vm.restampAll(chosen); vm.selection.value = emptySet() }) { Icon(Icons.Default.Style, "Đóng dấu lại theo mẫu hiện tại") }
            IconButton({ del = true }) { Icon(Icons.Default.Delete, "Xóa") }
        }, windowInsets = WindowInsets(0))
        OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth().padding(horizontal = 14.dp), placeholder = { Text("Tìm công trình, hạng mục, ngày, mã…") }, leadingIcon = { Icon(Icons.Default.Search, null) }, singleLine = true, shape = RoundedCornerShape(14.dp))
        Row(Modifier.padding(horizontal = 14.dp)) { ChipRow(listOf("all" to "Tất cả", "fav" to "Yêu thích", "video" to "Video", "orig" to "Chưa đóng dấu", "err" to "Lỗi"), filter) { filter = it } }
        if (pending > 0) Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Đang đóng dấu, còn $pending", Modifier.weight(1f), color = Yellow, style = MaterialTheme.typography.bodyMedium)
            TextButton({ scope.launch { vm.pipeline.cancelAll() } }) { Text("Dừng") }
        }
        if (list.isEmpty()) Column(Modifier.fillMaxSize().padding(32.dp), Arrangement.Center, Alignment.CenterHorizontally) {
            Text(if (all.isEmpty()) "Chưa có ảnh nào" else "Không có ảnh khớp", style = MaterialTheme.typography.titleMedium)
            if (all.isEmpty()) Text("Chụp ảnh đầu tiên, hoặc nhập ảnh có sẵn để đóng dấu.", Modifier.padding(8.dp), color = Silver, textAlign = TextAlign.Center)
        }
        val groups = list.groupBy { m -> m.takenAt?.let(Values::date) ?: "Không có thời gian chụp" }
        LazyVerticalGrid(GridCells.Fixed(3), Modifier.fillMaxSize(), contentPadding = PaddingValues(4.dp), horizontalArrangement = Arrangement.spacedBy(3.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            for ((day, items) in groups) {
                item(key = "h$day", span = { GridItemSpan(maxLineSpan) }) { Text("$day · ${items.size}", Modifier.padding(10.dp), color = Silver, style = MaterialTheme.typography.labelLarge) }
                items(items, key = { it.id }) { m ->
                    val on = m.id in sel
                    Box(Modifier.aspectRatio(1f).background(Panel).combinedClickable(
                        onClick = { if (sel.isEmpty()) go("detail/${m.id}") else vm.selection.value = if (on) sel - m.id else sel + m.id },
                        onLongClick = { vm.selection.value = if (on) sel - m.id else sel + m.id },
                    )) {
                        rememberThumb(vm, m, 360)?.let { Image(it.asImageBitmap(), m.code, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
                        if (m.video) Icon(Icons.Default.PlayCircle, "Video", Modifier.align(Alignment.Center).size(34.dp), Color.White)
                        when (m.state) {
                            StampState.PENDING -> CircularProgressIndicator(Modifier.align(Alignment.BottomEnd).padding(6.dp).size(16.dp), strokeWidth = 2.dp)
                            StampState.FAILED, StampState.CANCELLED -> Icon(Icons.Default.Error, "Chưa đóng dấu được", Modifier.align(Alignment.BottomEnd).padding(4.dp), Danger)
                        }
                        if (m.favorite) Icon(Icons.Default.Star, "Yêu thích", Modifier.align(Alignment.TopEnd).padding(4.dp).size(18.dp), Yellow)
                        if (on) Box(Modifier.fillMaxSize().background(Orange.copy(alpha = 0.35f))) { Icon(Icons.Default.CheckCircle, "Đã chọn", Modifier.padding(6.dp), Color.White) }
                    }
                }
            }
        }
    }
    if (share) ShareSheet(vm, chosen, s.stripGpsOnShare) { share = false }
    if (del) DeleteDialog(chosen, { del = false }) { orig -> vm.delete(chosen, orig); vm.selection.value = emptySet(); del = false }
}

@Composable
fun DeleteDialog(items: List<MediaItem>, close: () -> Unit, go: (Boolean) -> Unit) {
    var orig by remember { mutableStateOf(false) }
    val honor = items.count { !it.ownsOriginal }
    AlertDialog(close, { TextButton({ go(orig) }) { Text("Xóa", color = Danger) } }, dismissButton = { TextButton(close) { Text("Giữ lại") } },
        title = { Text("Xóa ${items.size} mục khỏi VTP?") },
        text = { Column {
            Text("Bản watermark sẽ bị xóa và không khôi phục được.")
            if (items.any { it.ownsOriginal }) Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(orig, { orig = it }); Text("Xóa luôn ảnh gốc") }
            if (honor > 0) Text("$honor ảnh gốc nằm trong thư mục camera HONOR sẽ được giữ nguyên.", color = Silver, style = MaterialTheme.typography.bodySmall)
        } })
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ShareSheet(vm: MainViewModel, items: List<MediaItem>, strip: Boolean, close: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var noGps by remember { mutableStateOf(strip) }
    fun send(original: Boolean, file: Boolean) {
        scope.launch {
            runCatching { ctx.startActivity(withContext(Dispatchers.IO) { vm.shareIntent(items, original, file, noGps) }) }.onFailure { vm.say("Không chia sẻ được: ${it.message}") }
            close()
        }
    }
    ModalBottomSheet(close, containerColor = Carbon) {
        Column(Modifier.padding(bottom = 24.dp)) {
            Section("Chia sẻ ${items.size} mục") {
                ToggleRow("Xóa GPS trong thông tin file", noGps, "Chỉ xóa trên bản gửi đi. Địa chỉ đã in lên ảnh vẫn còn.") { noGps = it }
                Button({ send(false, true) }, Modifier.fillMaxWidth().padding(top = 6.dp)) { Text("Gửi dạng file, giữ nguyên độ nét") }
                Text("Zalo và Viber nén ảnh khi gửi dạng ảnh. Gửi dạng file thì không.", color = Silver, style = MaterialTheme.typography.bodySmall)
                OutlinedButton({ send(false, false) }, Modifier.fillMaxWidth().padding(top = 8.dp)) { Text("Gửi dạng ảnh") }
                TextButton({ send(true, true) }, Modifier.fillMaxWidth()) { Text("Gửi ảnh gốc, không watermark") }
            }
        }
    }
}

@Composable
fun DetailScreen(vm: MainViewModel, id: Long, go: (String) -> Unit, back: () -> Unit) {
    val ctx = LocalContext.current
    val m = vm.media.collectAsStateWithLifecycle().value.firstOrNull { it.id == id } ?: return
    val s = vm.settings.collectAsStateWithLifecycle().value ?: return
    var original by rememberSaveable { mutableStateOf(false) }
    var share by remember { mutableStateOf(false) }
    var del by remember { mutableStateOf(false) }
    var checks by remember { mutableStateOf<List<MainViewModel.Check>?>(null) }
    val scope = rememberCoroutineScope()
    val img by produceState<Bitmap?>(null, m.id, m.watermarkUri, original) { value = if (m.video) vm.thumbnail(m, 1200, original) else vm.bitmap(m, 3000, original) }
    val facts by produceState<Pair<ExifFacts?, JpegInfo?>?>(null, m.id) {
        if (!m.video) value = withContext(Dispatchers.IO) {
            runCatching {
                val f = vm.storage.toTemp(Uri.parse(m.originalUri))
                try { ExifFacts.read(f) to f.inputStream().use { JpegInfo.read(it) } } finally { f.delete() }
            }.getOrNull()
        }
    }
    Column(Modifier.fillMaxSize().background(DeepBlack).statusBarsPadding().navigationBarsPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(back) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Quay lại", tint = Color.White) }
            Text(m.code, Modifier.weight(1f), color = Color.White, style = MaterialTheme.typography.titleMedium)
            IconButton({ vm.toggleFavorite(m) }) { Icon(if (m.favorite) Icons.Default.Star else Icons.Default.StarBorder, "Yêu thích", tint = Yellow) }
            IconButton({ share = true }) { Icon(Icons.Default.Share, "Chia sẻ", tint = Color.White) }
            IconButton({ del = true }) { Icon(Icons.Default.Delete, "Xóa", tint = Color.White) }
        }
        Box(Modifier.weight(0.56f).fillMaxWidth()) {
            ZoomImage(img)
            if (m.video) FilledIconButton({
                val u = Uri.parse(if (original) m.originalUri else m.watermarkUri ?: m.originalUri)
                runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(u, "video/mp4").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) }.onFailure { vm.say("Không có ứng dụng phát video") }
            }, Modifier.align(Alignment.Center).size(64.dp)) { Icon(Icons.Default.PlayArrow, "Phát video", Modifier.size(36.dp)) }
            if (m.watermarkUri != null) Row(Modifier.align(Alignment.BottomCenter).padding(8.dp).clip(RoundedCornerShape(18.dp)).background(Color2.scrim).padding(horizontal = 8.dp)) {
                ChipRow(listOf(false to "Watermark", true to "Ảnh gốc"), original) { original = it }
            }
        }
        Column(Modifier.weight(0.44f).background(Carbon).verticalScroll(rememberScrollState()).padding(bottom = 16.dp)) {
            if (m.state == StampState.PENDING) Text("Đang chờ đóng dấu…", Modifier.padding(16.dp), color = Yellow)
            if (m.state == StampState.FAILED || m.state == StampState.CANCELLED) Column(Modifier.padding(16.dp)) {
                Text(if (m.state == StampState.CANCELLED) "Đã dừng đóng dấu." else "Chưa đóng dấu được: ${m.error}", color = Danger)
                Text("Ảnh gốc vẫn được giữ nguyên.", color = Silver)
            }
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 10.dp), Arrangement.spacedBy(8.dp)) {
                Button({ go("editor?media=${m.id}") }) { Text("Sửa watermark") }
                if (!m.video) OutlinedButton({ go("markup/${m.id}") }) { Text("Vẽ chú thích") }
                if (m.state != StampState.PENDING) OutlinedButton({ vm.restamp(m) }) { Text("Đóng dấu lại") }
                if (m.lat != null) OutlinedButton({ openMap(ctx, m.lat, m.lng!!) }) { Text("Bản đồ") }
            }
            Section("Chất lượng") {
                Info("Kích thước", "${m.width} × ${m.height} (${"%.1f".format(m.width.toLong() * m.height / 1e6)} MP)")
                Info("Ảnh gốc", mb(m.sizeOriginal) + (facts?.second?.let { " · JPEG ~${it.estimatedQuality}, ${it.subsampling}" + if (it.hasGainMap) ", Ultra HDR" else "" } ?: ""))
                if (m.watermarkUri != null) { Info("Watermark", "${mb(m.sizeWatermark)} · xử lý ${"%.1f".format(m.stampMillis / 1000f)} giây"); m.stampMethod?.let { Info("Cách đóng dấu", it) } }
                facts?.first?.summary()?.forEach { (k, v) -> Info(k, v) }
            }
            Section("Thông tin chụp") {
                Info("Nguồn", Source.valueOf(m.source).label)
                Info("Thời gian", m.takenAt?.let(Values::dateTime) ?: "Không có")
                Info("Nguồn thời gian", TimeSource.valueOf(m.timeSource).label)
                if (m.lat != null) {
                    Info("Tọa độ", Values.decimal(m.lat, m.lng!!) + (m.accuracy?.let { " (±%.0f m)".format(it) } ?: "") + if (m.locationFromExif) " · từ EXIF ảnh" else " · GPS lúc chụp")
                    m.address?.let { Info("Địa chỉ", it) }
                    if (m.mockLocation) Text("Android báo vị trí GIẢ LẬP lúc chụp", color = Danger)
                } else Info("Vị trí", "Không có dữ liệu")
                for ((k, v) in listOf("Dự án" to m.project, "Công trình" to m.site, "Hạng mục" to m.workItem, "Khu vực" to m.area, "Thiết bị" to m.device, "Công việc" to m.task, "Ghi chú" to m.note, "Người chụp" to m.person)) if (v.isNotBlank()) Info(k, v)
            }
            Section("Tính toàn vẹn") {
                TextButton({ checks = null; scope.launch { checks = vm.verify(m) } }) { Text("Kiểm tra file có bị thay đổi") }
                checks?.forEach { Text((when (it.ok) { true -> "✓ "; false -> "✕ "; null -> "? " }) + it.label, color = when (it.ok) { true -> Color(0xFF5CD66B); false -> Danger; null -> Yellow }) }
                Info("SHA-256 ảnh gốc", m.shaOriginal)
                m.shaWatermark?.let { Info("SHA-256 watermark", it) }
                Info("Lịch sử", m.history)
                Text("Kiểm tra này phát hiện file bị sửa sau khi lưu. Nó không chứng minh nội dung cảnh chụp.", color = Silver, style = MaterialTheme.typography.bodySmall)
            }
        }
    }
    if (share) ShareSheet(vm, listOf(m), s.stripGpsOnShare) { share = false }
    if (del) DeleteDialog(listOf(m), { del = false }) { o -> del = false; back(); vm.delete(listOf(m), o) }
}

private fun mb(b: Long) = "%.2f MB".format(b / 1_048_576.0)

@Composable
fun Info(k: String, v: String) {
    if (v.isBlank()) return
    Row(Modifier.padding(vertical = 4.dp)) {
        Text(k, Modifier.width(118.dp), color = Silver, style = MaterialTheme.typography.bodySmall)
        Text(v, Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
fun ZoomImage(b: Bitmap?) {
    var k by remember(b?.width) { mutableFloatStateOf(1f) }
    var o by remember(b?.width) { mutableStateOf(Offset.Zero) }
    Box(Modifier.fillMaxSize().clipToBounds().pointerInput(Unit) { detectTapGestures(onDoubleTap = { if (k > 1f) { k = 1f; o = Offset.Zero } else k = 4f }) }
        .pointerInput(Unit) { detectTransformGestures { _, pan, z, _ -> k = (k * z).coerceIn(1f, 12f); o = if (k == 1f) Offset.Zero else o + pan } }, Alignment.Center) {
        if (b == null) CircularProgressIndicator()
        else Image(b.asImageBitmap(), "Ảnh", Modifier.fillMaxSize().graphicsLayer(scaleX = k, scaleY = k, translationX = o.x, translationY = o.y))
    }
}

/** Ghép 2–9 ảnh hoặc so sánh hai ảnh bằng thanh trượt. */
@Composable
fun CollageScreen(vm: MainViewModel, back: () -> Unit) {
    val sel by vm.selection.collectAsStateWithLifecycle()
    val items = vm.media.collectAsStateWithLifecycle().value.filter { it.id in sel && !it.video }.sortedBy { it.takenAt ?: it.createdAt }
    if (items.size < 2) { LaunchedEffect(Unit) { back() }; return }
    var cols by remember { mutableIntStateOf(if (items.size <= 2) items.size else if (items.size == 4) 2 else 3) }
    var labels by remember { mutableStateOf(when (items.size) { 2 -> listOf("TRƯỚC", "SAU"); 3 -> listOf("TRƯỚC", "TRONG", "SAU"); else -> items.indices.map { "" } }) }
    var split by remember { mutableFloatStateOf(0.5f) }
    val thumbs = items.map { m -> produceState<Bitmap?>(null, m.id) { value = vm.bitmap(m, 1200, false) }.value }
    Page("Ghép và so sánh", back, { Button({ vm.collage(items, cols, labels); vm.selection.value = emptySet(); back() }, Modifier.padding(end = 10.dp)) { Text("Lưu ảnh ghép") } }) { mod ->
        Column(mod.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(16.dp)) {
            if (items.size == 2 && thumbs.all { it != null }) {
                Text("Kéo để so sánh", color = Silver)
                BoxWithConstraints(Modifier.fillMaxWidth().height(320.dp).clipToBounds()) {
                    Image(thumbs[1]!!.asImageBitmap(), "Ảnh sau", Modifier.fillMaxSize())
                    Box(Modifier.fillMaxHeight().width(maxWidth * split).clipToBounds()) {
                        Image(thumbs[0]!!.asImageBitmap(), "Ảnh trước", Modifier.requiredWidth(this@BoxWithConstraints.maxWidth).fillMaxHeight().align(Alignment.CenterStart).offset(x = (this@BoxWithConstraints.maxWidth - this@BoxWithConstraints.maxWidth * split) / 2))
                    }
                    Box(Modifier.offset(x = maxWidth * split).width(2.dp).fillMaxHeight().background(Orange))
                }
                Slider(split, { split = it })
            }
            Text("Số cột", color = Silver)
            ChipRow((1..minOf(3, items.size)).map { it to "$it" }, cols) { cols = it }
            items.chunked(cols).forEachIndexed { r, line ->
                Row(Modifier.padding(top = 8.dp), Arrangement.spacedBy(8.dp)) {
                    line.forEachIndexed { c, _ ->
                        val i = r * cols + c
                        Column(Modifier.weight(1f)) {
                            Box(Modifier.fillMaxWidth().aspectRatio(1f).background(Panel)) { thumbs[i]?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize()) } }
                            Field("Nhãn", labels[i]) { t -> labels = labels.mapIndexed { k, o -> if (k == i) t else o } }
                        }
                    }
                    repeat(cols - line.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}
