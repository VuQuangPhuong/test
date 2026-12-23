package com.vtp.shotcamera.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.vtp.shotcamera.R

val Carbon = Color(0xFF101114)
val DeepBlack = Color(0xFF08090B)
val Orange = Color(0xFFFF8A00)
val Silver = Color(0xFFB8BDC7)
val Green = Color(0xFF00AA13)
val Yellow = Color(0xFFFFC400)
val Panel = Color(0xFF1B1D22)
val Danger = Color(0xFFFF6B5E)

private val scheme = darkColorScheme(
    primary = Orange, onPrimary = Color.Black, secondary = Yellow, onSecondary = Color.Black,
    primaryContainer = Color(0xFF4A2B05), onPrimaryContainer = Color(0xFFFFD9AE),
    secondaryContainer = Color(0xFF33363E), onSecondaryContainer = Color.White,
    background = Carbon, onBackground = Color.White, surface = Carbon, onSurface = Color.White,
    surfaceVariant = Panel, onSurfaceVariant = Silver, surfaceContainer = Panel, surfaceContainerHigh = Color(0xFF24272D),
    surfaceContainerHighest = Color(0xFF2B2E35), surfaceContainerLow = Color(0xFF16181C), outline = Color(0xFF565B66), outlineVariant = Color(0xFF33363E), error = Danger,
)
private val family = FontFamily(Font(R.font.bevietnam_regular), Font(R.font.bevietnam_semibold, FontWeight.SemiBold))
val Condensed = FontFamily(Font(R.font.barlowcondensed_semibold))

@Composable
fun VtpTheme(content: @Composable () -> Unit) {
    val t = Typography()
    fun androidx.compose.ui.text.TextStyle.f(w: FontWeight = FontWeight.Normal) = copy(fontFamily = family, fontWeight = w)
    MaterialTheme(
        scheme,
        typography = Typography(
            titleLarge = t.titleLarge.f(FontWeight.SemiBold), titleMedium = t.titleMedium.f(FontWeight.SemiBold), titleSmall = t.titleSmall.f(FontWeight.SemiBold),
            bodyLarge = t.bodyLarge.f(), bodyMedium = t.bodyMedium.f(), bodySmall = t.bodySmall.f(),
            labelLarge = t.labelLarge.f(FontWeight.SemiBold), labelMedium = t.labelMedium.f(FontWeight.SemiBold), labelSmall = t.labelSmall.f(),
            headlineSmall = t.headlineSmall.f(FontWeight.SemiBold),
        ),
        content = content,
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Page(title: String, back: (() -> Unit)? = null, actions: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit = {}, content: @Composable (Modifier) -> Unit) {
    Scaffold(
        contentWindowInsets = WindowInsets(0),
        topBar = {
            TopAppBar(
                title = { Text(title, maxLines = 1) },
                navigationIcon = { if (back != null) IconButton(back) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Quay lại") } },
                actions = actions,
            )
        },
    ) { content(Modifier.padding(it)) }
}

@Composable
fun Section(title: String, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
        Text(title, style = MaterialTheme.typography.titleSmall, color = Orange)
        Spacer(Modifier.height(8.dp))
        Surface(shape = RoundedCornerShape(14.dp), color = Panel) { Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp), content = content) }
    }
}

@Composable
fun ToggleRow(title: String, on: Boolean, detail: String? = null, enabled: Boolean = true, change: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            if (detail != null) Text(detail, style = MaterialTheme.typography.bodySmall, color = Silver)
        }
        Switch(on, change, enabled = enabled)
    }
}

@Composable
fun Field(label: String, value: String, modifier: Modifier = Modifier, single: Boolean = true, change: (String) -> Unit) {
    OutlinedTextField(value, change, modifier.fillMaxWidth().padding(vertical = 4.dp), label = { Text(label) }, singleLine = single, shape = RoundedCornerShape(12.dp))
}
