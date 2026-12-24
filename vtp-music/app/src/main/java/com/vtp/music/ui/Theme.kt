package com.vtp.music.ui

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import com.vtp.music.R
import com.vtp.music.data.ThemeMode

val Neon = Color(0xFF00E676)
private val NeonDeep = Color(0xFF00793D)

private fun dark(bg: Color, surface: Color, card: Color, high: Color) = darkColorScheme(
    primary = Neon, onPrimary = Color.Black, primaryContainer = Color(0xFF063B21), onPrimaryContainer = Neon,
    secondary = Neon, onSecondary = Color.Black, secondaryContainer = Color(0xFF123D28), onSecondaryContainer = Color.White,
    tertiary = Color(0xFF64FFDA), background = bg, onBackground = Color.White, surface = bg, onSurface = Color.White,
    surfaceVariant = card, onSurfaceVariant = Color(0xFFB3B3B3), surfaceContainerLowest = bg, surfaceContainerLow = surface,
    surfaceContainer = surface, surfaceContainerHigh = card, surfaceContainerHighest = high, outline = Color(0xFF6E6E6E), outlineVariant = Color(0xFF2E2E2E),
    error = Color(0xFFFF8A80), onError = Color.Black,
)

private val Amoled = dark(Color.Black, Color(0xFF121212), Color(0xFF1E1E1E), Color(0xFF2A2A2A))
private val Dark = dark(Color(0xFF121212), Color(0xFF1A1A1A), Color(0xFF1E1E1E), Color(0xFF333333))
private val Light = lightColorScheme(
    primary = NeonDeep, onPrimary = Color.White, primaryContainer = Color(0xFFC8F7DC), onPrimaryContainer = Color(0xFF00391C),
    secondary = NeonDeep, secondaryContainer = Color(0xFFD5F2E0), onSecondaryContainer = Color(0xFF00391C),
    background = Color.White, onBackground = Color(0xFF121212), surface = Color.White, onSurface = Color(0xFF121212),
    surfaceVariant = Color(0xFFEEF1EF), onSurfaceVariant = Color(0xFF555B57), surfaceContainerLowest = Color.White, surfaceContainerLow = Color(0xFFF7F9F8),
    surfaceContainer = Color(0xFFF3F6F4), surfaceContainerHigh = Color(0xFFECF0ED), surfaceContainerHighest = Color(0xFFE2E7E4),
    outline = Color(0xFF7A827D), outlineVariant = Color(0xFFD8DEDA),
)

private val Vietnam = FontFamily(
    Font(R.font.be_vietnam_pro_regular, FontWeight.Normal), Font(R.font.be_vietnam_pro_medium, FontWeight.Medium),
    Font(R.font.be_vietnam_pro_semibold, FontWeight.SemiBold), Font(R.font.be_vietnam_pro_bold, FontWeight.Bold),
    Font(R.font.be_vietnam_pro_extrabold, FontWeight.ExtraBold),
)

private fun type(size: Int, line: Int, w: FontWeight) = TextStyle(fontFamily = Vietnam, fontSize = size.sp, lineHeight = line.sp, fontWeight = w)
private val VtpType = Typography(
    displaySmall = type(32, 42, FontWeight.ExtraBold), headlineLarge = type(28, 38, FontWeight.ExtraBold), headlineMedium = type(24, 34, FontWeight.Bold), headlineSmall = type(21, 30, FontWeight.Bold),
    titleLarge = type(19, 28, FontWeight.Bold), titleMedium = type(16, 24, FontWeight.SemiBold), titleSmall = type(14, 20, FontWeight.SemiBold),
    bodyLarge = type(15, 23, FontWeight.Normal), bodyMedium = type(14, 21, FontWeight.Normal), bodySmall = type(12, 18, FontWeight.Normal),
    labelLarge = type(14, 20, FontWeight.SemiBold), labelMedium = type(12, 17, FontWeight.Medium), labelSmall = type(11, 16, FontWeight.Medium),
)

@Composable
fun VtpTheme(mode: ThemeMode, content: @Composable () -> Unit) {
    val dark = when (mode) { ThemeMode.LIGHT -> false; ThemeMode.SYSTEM -> isSystemInDarkTheme(); else -> true }
    val view = LocalView.current
    if (!view.isInEditMode) SideEffect {
        (view.context as? Activity)?.window?.let { w ->
            WindowCompat.getInsetsController(w, view).apply { isAppearanceLightStatusBars = !dark; isAppearanceLightNavigationBars = !dark }
        }
    }
    MaterialTheme(colorScheme = if (!dark) Light else if (mode == ThemeMode.AMOLED) Amoled else Dark, typography = VtpType, content = content)
}
