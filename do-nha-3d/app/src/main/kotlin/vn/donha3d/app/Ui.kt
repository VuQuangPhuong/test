package vn.donha3d.app

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.lightColorScheme
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object Tone {
    val Navy = Color(0xFF0B2E4F)
    val Yellow = Color(0xFFFFC400)
    val Ink = Color(0xFF16202A)
    val Muted = Color(0xFF52606D)
    val Page = Color(0xFFF4F6F8)
    val Ok = Color(0xFF1B7F4B)
    val Warn = Color(0xFFB45309)
    val Bad = Color(0xFFC62828)
    val Glass = Color(0xD9101820)
}

@Composable
fun DoNhaTheme(content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = lightColorScheme(
        primary = Tone.Navy, onPrimary = Color.White, secondary = Tone.Yellow, onSecondary = Tone.Ink, background = Tone.Page,
        surface = Color.White, onSurface = Tone.Ink, onBackground = Tone.Ink, error = Tone.Bad, outline = Color(0xFF9AA5B1),
        surfaceContainerLow = Color.White, surfaceContainerHigh = Color.White, secondaryContainer = Color(0xFFFFE9A8), onSecondaryContainer = Tone.Ink,
    ),
    content = content,
)

@Composable
fun TopBar(title: String, onBack: (() -> Unit)?, actions: @Composable () -> Unit = {}) {
    Row(
        Modifier.fillMaxWidth().background(Tone.Navy).statusBarsPadding().padding(horizontal = 4.dp).heightIn(min = 56.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) TextButton(onBack) { Text("‹ Lùi", color = Color.White, fontSize = 17.sp) }
        Text(title, Modifier.weight(1f).padding(horizontal = 8.dp), color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        actions()
    }
}

@Composable
fun BarAction(text: String, onClick: () -> Unit) = TextButton(onClick) { Text(text, color = Tone.Yellow, fontWeight = FontWeight.Bold) }

@Composable
fun MainButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) = Button(
    onClick, modifier.heightIn(min = 56.dp), enabled, shape = RoundedCornerShape(14.dp),
    colors = ButtonDefaults.buttonColors(containerColor = Tone.Yellow, contentColor = Tone.Ink),
) { Text(text, fontSize = 17.sp, fontWeight = FontWeight.Bold) }

@Composable
fun SideButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, danger: Boolean = false, onClick: () -> Unit) = OutlinedButton(
    onClick, modifier.heightIn(min = 48.dp), enabled, shape = RoundedCornerShape(12.dp), contentPadding = PaddingValues(horizontal = 14.dp),
    border = BorderStroke(1.dp, if (danger) Tone.Bad else Color(0xFF9AA5B1)),
) { Text(text, color = if (!enabled) Color.Gray else if (danger) Tone.Bad else Tone.Navy, fontSize = 15.sp) }

@Composable
fun Card(onClick: (() -> Unit)? = null, highlight: Boolean = false, content: @Composable ColumnScope.() -> Unit) = Surface(
    Modifier.fillMaxWidth(), RoundedCornerShape(14.dp), if (highlight) Color(0xFFFFF4D1) else Color.White, border = BorderStroke(if (highlight) 2.dp else 1.dp, if (highlight) Tone.Yellow else Color(0xFFDDE3E9)),
) { Column((if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier).padding(14.dp), Arrangement.spacedBy(4.dp), content = content) }

@Composable
fun Note(text: String, color: Color = Tone.Muted, modifier: Modifier = Modifier) = Text(text, modifier, color = color, fontSize = 14.sp, lineHeight = 20.sp)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun <T> Choices(items: List<T>, selected: T?, label: (T) -> String, onPick: (T) -> Unit) = FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    items.forEach { FilterChip(it == selected, { onPick(it) }, { Text(label(it), fontSize = 15.sp) }, Modifier.heightIn(min = 44.dp)) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Sheet(title: String, onClose: () -> Unit, content: @Composable ColumnScope.() -> Unit) = ModalBottomSheet(onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Color.White) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 16.dp).navigationBarsPadding(), Arrangement.spacedBy(10.dp)) {
        Text(title, fontSize = 19.sp, fontWeight = FontWeight.Bold)
        content()
    }
}

@Composable
fun Confirm(title: String, text: String, yes: String, danger: Boolean = false, onNo: () -> Unit, onYes: () -> Unit) = AlertDialog(
    onNo, { TextButton({ onYes() }) { Text(yes, color = if (danger) Tone.Bad else Tone.Navy, fontWeight = FontWeight.Bold) } },
    dismissButton = { TextButton(onNo) { Text("Không") } }, title = { Text(title) }, text = { Text(text) },
)

@Composable
fun Field(label: String, value: String, number: Boolean = false, modifier: Modifier = Modifier.fillMaxWidth(), onChange: (String) -> Unit) = OutlinedTextField(
    value, onChange, modifier, label = { Text(label) }, singleLine = true,
    keyboardOptions = if (number) KeyboardOptions(keyboardType = KeyboardType.Text) else KeyboardOptions.Default,
)

/** Hỏi một dòng chữ. */
@Composable
fun Ask(title: String, label: String, initial: String, number: Boolean = false, onNo: () -> Unit, onYes: (String) -> Unit) {
    var v by remember { mutableStateOf(initial) }
    AlertDialog(onNo, { TextButton({ onYes(v) }) { Text("Lưu", fontWeight = FontWeight.Bold) } }, dismissButton = { TextButton(onNo) { Text("Hủy") } }, title = { Text(title) }, text = { Field(label, v, number) { v = it } })
}

@Composable
fun CameraGlyph(color: Color, modifier: Modifier = Modifier.size(28.dp)) = Canvas(modifier) {
    val s = Stroke(size.width * 0.09f)
    val body = Path().apply {
        moveTo(size.width * 0.06f, size.height * 0.28f); lineTo(size.width * 0.3f, size.height * 0.28f); lineTo(size.width * 0.38f, size.height * 0.14f)
        lineTo(size.width * 0.62f, size.height * 0.14f); lineTo(size.width * 0.7f, size.height * 0.28f); lineTo(size.width * 0.94f, size.height * 0.28f)
        lineTo(size.width * 0.94f, size.height * 0.86f); lineTo(size.width * 0.06f, size.height * 0.86f); close()
    }
    drawPath(body, color, style = s)
    drawCircle(color, size.width * 0.18f, Offset(size.width / 2, size.height * 0.56f), style = s)
}

@Composable
fun Busy(text: String) = Box(Modifier.background(Color(0x88000000)).size(9999.dp).clickable(enabled = false) {}, Alignment.Center) {
    Surface(shape = RoundedCornerShape(14.dp), color = Color.White) { Text(text, Modifier.padding(24.dp), fontSize = 16.sp) }
}

