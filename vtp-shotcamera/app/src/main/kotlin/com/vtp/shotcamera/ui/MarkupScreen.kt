package com.vtp.shotcamera.ui

import android.graphics.Bitmap
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vtp.shotcamera.data.AppJson
import com.vtp.shotcamera.watermark.Mark
import com.vtp.shotcamera.watermark.MarkKind
import com.vtp.shotcamera.watermark.WatermarkConfig
import com.vtp.shotcamera.watermark.WatermarkValues

private val markColors = listOf(0xFFE53935 to "Đỏ", 0xFFFFC400 to "Vàng", 0xFF00C853 to "Xanh lá", 0xFF2979FF to "Xanh dương", 0xFFFFFFFF to "Trắng", 0xFF000000 to "Đen")

/** Vẽ chú thích lên một ảnh. Lưu xong ảnh được đóng dấu lại từ ảnh gốc, nên sửa bao nhiêu lần cũng không giảm chất lượng. */
@Composable
fun MarkupScreen(vm: MainViewModel, id: Long, back: () -> Unit) {
    val m = vm.media.collectAsStateWithLifecycle().value.firstOrNull { it.id == id } ?: return
    val cfg = remember(id) { AppJson.decodeFromString<WatermarkConfig>(m.configJson) }
    val values = remember(id) { AppJson.decodeFromString<WatermarkValues>(m.valuesJson) }
    var marks by remember(id) { mutableStateOf(cfg.marks) }
    var draft by remember { mutableStateOf<Mark?>(null) }
    var kind by remember { mutableStateOf(MarkKind.ARROW) }
    var color by remember { mutableLongStateOf(markColors.first().first) }
    var width by remember { mutableFloatStateOf(7f) }
    var textAt by remember { mutableStateOf<Offset?>(null) }
    var text by remember { mutableStateOf("") }
    var leave by remember { mutableStateOf(false) }
    val bg by produceState<Bitmap?>(null, id) { value = vm.bitmap(m, 1800, true) }
    fun exit() { if (marks != cfg.marks) leave = true else back() }
    BackHandler { exit() }

    Page("Vẽ chú thích", ::exit, {
        IconButton({ marks = marks.dropLast(1) }, enabled = marks.isNotEmpty()) { Icon(Icons.AutoMirrored.Filled.Undo, "Bỏ nét cuối") }
        Button({ vm.restamp(m, cfg.copy(marks = marks)); back() }, Modifier.padding(end = 10.dp), enabled = marks != cfg.marks) { Text("Lưu") }
    }) { mod ->
        Column(mod.fillMaxSize()) {
            Box(Modifier.weight(1f).fillMaxWidth().background(DeepBlack), Alignment.Center) {
                val b = bg
                if (b == null) CircularProgressIndicator()
                else Box(Modifier.padding(6.dp).aspectRatio(b.width.toFloat() / b.height, matchHeightConstraintsFirst = b.height > b.width).semantics { contentDescription = "Vùng vẽ" }) {
                    Image(b.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds)
                    Canvas(Modifier.fillMaxSize().pointerInput(kind, color, width) {
                        fun n(p: Offset) = listOf((p.x / size.width).coerceIn(0f, 1f), (p.y / size.height).coerceIn(0f, 1f))
                        if (kind == MarkKind.TEXT) detectTapGestures { text = ""; textAt = n(it).let { (x, y) -> Offset(x, y) } }
                        else detectDragGestures(
                            onDragStart = { draft = Mark(kind, n(it) + n(it), color, width) },
                            onDragCancel = { draft = null },
                            onDragEnd = { draft?.let { marks = marks + it }; draft = null },
                        ) { c, _ -> draft = draft?.let { d -> d.copy(pts = (if (kind == MarkKind.PEN) d.pts else d.pts.take(2)) + n(c.position)) } }
                    }) {
                        val s = vm.renderer.layout(cfg.copy(marks = marks + listOfNotNull(draft)), values, size.width.toInt(), size.height.toInt())
                        drawIntoCanvas { s.draw(it.nativeCanvas) }
                    }
                }
            }
            Column(Modifier.background(Carbon).padding(horizontal = 14.dp, vertical = 8.dp)) {
                ChipRow(MarkKind.entries.map { it to it.label }, kind) { kind = it }
                if (kind == MarkKind.COVER) Text("Tô đen kín trên bản watermark. Ảnh gốc vẫn còn nguyên nội dung, đừng gửi kèm nếu cần giữ kín.", Modifier.padding(vertical = 8.dp), color = Yellow, style = MaterialTheme.typography.bodySmall)
                else {
                    Row(Modifier.padding(vertical = 6.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
                        for ((c, name) in markColors) Box(Modifier.size(34.dp).clip(CircleShape).background(Color(c)).border(if (c == color) 3.dp else 1.dp, if (c == color) Orange else Color(0xFF565B66), CircleShape)
                            .clickable { color = c }.semantics { contentDescription = name })
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(if (kind == MarkKind.TEXT) "Cỡ chữ" else "Độ dày", Modifier.width(80.dp), style = MaterialTheme.typography.bodyMedium)
                        Slider(width, { width = it }, Modifier.weight(1f), valueRange = 2f..20f)
                    }
                }
                Text(if (kind == MarkKind.TEXT) "Chạm vào ảnh để đặt chữ." else "Kéo trên ảnh để vẽ.", color = Silver, style = MaterialTheme.typography.bodySmall)
            }
        }
    }
    textAt?.let { p ->
        AlertDialog({ textAt = null }, { Button({ marks = marks + Mark(MarkKind.TEXT, listOf(p.x, p.y), color, width, text.trim()); textAt = null }, enabled = text.isNotBlank()) { Text("Đặt chữ") } },
            dismissButton = { TextButton({ textAt = null }) { Text("Hủy") } }, title = { Text("Chú thích") }, text = { Field("Nội dung", text, single = false) { text = it } })
    }
    if (leave) AlertDialog({ leave = false }, { TextButton({ leave = false; back() }) { Text("Bỏ thay đổi") } }, dismissButton = { TextButton({ leave = false }) { Text("Tiếp tục vẽ") } }, title = { Text("Chưa lưu chú thích") })
}
