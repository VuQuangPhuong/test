package com.vtp.music.ui.screens

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import com.vtp.music.BuildConfig
import com.vtp.music.R
import com.vtp.music.VtpApp
import com.vtp.music.audio.Tags
import com.vtp.music.data.Song
import com.vtp.music.data.ThemeMode
import com.vtp.music.domain.EqSettings
import com.vtp.music.playback.OutputKind
import com.vtp.music.ui.App
import com.vtp.music.ui.CardBox
import com.vtp.music.ui.Cover
import com.vtp.music.ui.ScreenHeader
import com.vtp.music.ui.TextPrompt
import com.vtp.music.ui.VtpLogo
import com.vtp.music.ui.cover
import com.vtp.music.ui.s
import java.util.Locale

@Composable
private fun Group(title: String, content: @Composable () -> Unit) = Column(Modifier.padding(top = 12.dp)) {
    Text(title, Modifier.padding(horizontal = 20.dp, vertical = 6.dp), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary); content()
}

@Composable
private fun Toggle(title: String, note: String?, on: Boolean, set: (Boolean) -> Unit) = Row(Modifier.fillMaxWidth().clickable { set(!on) }.padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
    Column(Modifier.weight(1f).padding(end = 12.dp)) { Text(title, style = MaterialTheme.typography.bodyLarge); if (note != null) Text(note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
    Switch(on, set)
}

@Composable
private fun Link(title: String, note: String? = null, onClick: () -> Unit) = Column(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 20.dp, vertical = 12.dp)) {
    Text(title, style = MaterialTheme.typography.bodyLarge); if (note != null) Text(note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun <T> Chips(title: String, options: List<Pair<T, String>>, value: T, set: (T) -> Unit) = Column(Modifier.padding(vertical = 6.dp)) {
    Text(title, Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.bodyLarge)
    LazyRow(contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) { items(options) { (v, l) -> FilterChip(v == value, { set(v) }, { Text(l) }) } }
}

@Composable
fun SettingsScreen(app: App) {
    val p = app.prefs
    val set = app.settings::update
    val context = LocalContext.current
    var folder by remember { mutableStateOf(false) }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { it?.let(app.library::exportBackup) }
    val import = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let(app.library::restoreBackup) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
        ScreenHeader(s(R.string.tab_settings))
        Group(s(R.string.g_display)) {
            Chips(s(R.string.theme), listOf(ThemeMode.AMOLED to s(R.string.theme_amoled), ThemeMode.DARK to s(R.string.theme_dark), ThemeMode.LIGHT to s(R.string.theme_light), ThemeMode.SYSTEM to s(R.string.theme_system)), p.theme) { v -> set { it.copy(theme = v) } }
            val lang = context.resources.configuration.locales[0].language
            Chips(s(R.string.language), listOf("vi" to "Tiếng Việt", "en" to "English"), if (lang == "en") "en" else "vi") { VtpApp.setLanguage(it) }
        }
        Group(s(R.string.g_download)) {
            FormatPicker(app, Modifier.padding(horizontal = 20.dp, vertical = 6.dp))
            Toggle(s(R.string.auto_download), s(R.string.auto_download_note), p.autoDownload) { v -> set { it.copy(autoDownload = v) } }
            Chips(s(R.string.network_rule), listOf(false to s(R.string.net_any), true to s(R.string.net_wifi)), p.wifiOnly) { v -> set { it.copy(wifiOnly = v) } }
            Chips(s(R.string.parallel), listOf(1 to "1", 2 to "2", 3 to "3"), p.parallel) { v -> set { it.copy(parallel = v) } }
            Toggle(s(R.string.clean_title), s(R.string.clean_title_note), p.cleanTitle) { v -> set { it.copy(cleanTitle = v) } }
            Toggle(s(R.string.keep_temp), s(R.string.keep_temp_note), p.keepTemp) { v -> set { it.copy(keepTemp = v) } }
            Link(s(R.string.save_folder), "Music/${p.folder}") { folder = true }
        }
        Group(s(R.string.g_playback)) {
            Link(s(R.string.equalizer), s(R.string.equalizer_note)) { app.nav.navigate("eq") }
            var fade by remember(p.crossfadeSec) { mutableFloatStateOf(p.crossfadeSec.toFloat()) }
            Column(Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                Text(if (fade.toInt() == 0) s(R.string.crossfade_off) else s(R.string.crossfade_on, fade.toInt()), style = MaterialTheme.typography.bodyLarge)
                Slider(fade, { fade = it }, valueRange = 0f..12f, steps = 11, onValueChangeFinished = { set { it.copy(crossfadeSec = Math.round(fade)) } })
            }
            Toggle(s(R.string.normalize), s(R.string.normalize_note), p.normalize) { v -> set { it.copy(normalize = v) } }
        }
        Group(s(R.string.g_library)) {
            Link(s(R.string.scan_device), s(R.string.scan_note)) { app.requestScan() }
            Link(s(R.string.duplicates)) { app.nav.navigate("duplicates") }
            Link(s(R.string.backup), s(R.string.backup_note)) { export.launch("VTP-Music-backup.json") }
            Link(s(R.string.restore)) { import.launch(arrayOf("application/json", "application/octet-stream", "text/plain")) }
        }
        Group(s(R.string.g_system)) {
            Link(s(R.string.magic_title), s(R.string.magic_note)) { app.nav.navigate("guide") }
            Link(s(R.string.about), "VTP Music ${BuildConfig.VERSION_NAME}") { app.nav.navigate("about") }
        }
    }
    if (folder) TextPrompt(s(R.string.save_folder_prompt), p.folder, s(R.string.save), { folder = false }) { v ->
        val clean = v.split('/').map { it.replace(Regex("""[\\:*?"<>|\p{Cntrl}]"""), "").trim().trim('.') }.filter { it.isNotEmpty() }.joinToString("/")
        set { it.copy(folder = clean.ifEmpty { "VTP Music" }) }
    }
}

// ---------------- Equalizer ----------------

@Composable
fun EqualizerScreen(app: App, onBack: () -> Unit) {
    val e by app.player.eq.collectAsState()
    val d by app.player.device.collectAsState()
    fun set(x: EqSettings) = app.player.setEq(x)
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
        ScreenHeader(s(R.string.equalizer), onBack) { Switch(e.enabled, { set(e.copy(enabled = it)) }); Spacer(Modifier.width(12.dp)) }
        val name = when (d.kind) { OutputKind.SPEAKER -> s(R.string.out_speaker); OutputKind.WIRED -> s(R.string.out_wired); OutputKind.BLUETOOTH -> d.name }
        Text(s(R.string.eq_device, name), Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        LazyRow(Modifier.padding(vertical = 10.dp), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(EqSettings.PRESETS.keys.toList() + EqSettings.CUSTOM) { n ->
                FilterChip(n == e.preset, { set(e.copy(preset = n, bands = EqSettings.PRESETS[n] ?: e.bands, enabled = true)) }, { Text(if (n == EqSettings.CUSTOM) s(R.string.preset_custom) else n) })
            }
        }
        Row(Modifier.fillMaxWidth().height(230.dp).padding(horizontal = 12.dp)) {
            EqSettings.FREQS.forEachIndexed { i, f ->
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    val v = e.bands[i]
                    Text(if (v == 0f) "0" else "%+.0f".format(v), style = MaterialTheme.typography.labelSmall)
                    Band(v, e.enabled, if (f >= 1000) "${f / 1000} kHz" else "$f Hz", Modifier.weight(1f).fillMaxWidth()) { nv -> set(e.copy(preset = EqSettings.CUSTOM, bands = e.bands.toMutableList().also { it[i] = nv })) }
                    Text(if (f >= 1000) "${f / 1000}k" else "$f", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        Labeled(s(R.string.bass_boost), "%.0f dB".format(e.bass), e.bass, 0f..12f) { set(e.copy(bass = it)) }
        Labeled(s(R.string.treble), "%+.0f dB".format(e.treble), e.treble, -12f..12f) { set(e.copy(treble = it)) }
        Labeled(s(R.string.virtualizer), "${(e.virtualizer * 100).toInt()}%", e.virtualizer, 0f..1f) { set(e.copy(virtualizer = it)) }
        val b = (e.balance * 100).toInt()
        Labeled(s(R.string.balance), if (b == 0) s(R.string.balance_center) else if (b < 0) s(R.string.balance_left, -b) else s(R.string.balance_right, b), e.balance, -1f..1f) { set(e.copy(balance = if (it in -0.04f..0.04f) 0f else it)) }
        TextButton({ set(EqSettings()) }, Modifier.padding(horizontal = 12.dp)) { Text(s(R.string.eq_reset)) }
        HorizontalDivider(Modifier.padding(vertical = 8.dp))
        var speed by remember(app.prefs.speed) { mutableFloatStateOf(app.prefs.speed) }
        Labeled(s(R.string.speed), "%.2fx".format(Locale.US, speed), speed, 0.5f..2f, { v -> app.settings.update { it.copy(speed = Math.round(speed * 20) / 20f) } }) { speed = Math.round(it * 20) / 20f }
        Toggle(s(R.string.normalize), s(R.string.normalize_note), app.prefs.normalize) { v -> app.settings.update { it.copy(normalize = v) } }
        Text(s(R.string.limiter_note), Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun Labeled(title: String, value: String, v: Float, range: ClosedFloatingPointRange<Float>, done: (Float) -> Unit = {}, set: (Float) -> Unit) = Column(Modifier.padding(horizontal = 20.dp, vertical = 4.dp)) {
    Row { Text(title, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge); Text(value, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary) }
    Slider(v, set, valueRange = range, onValueChangeFinished = { done(v) })
}

/** Thanh trượt dọc ±12 dB. */
@Composable
private fun Band(value: Float, enabled: Boolean, label: String, modifier: Modifier, onChange: (Float) -> Unit) {
    val c = MaterialTheme.colorScheme
    val change by rememberUpdatedState(onChange)
    fun snap(v: Float) = (Math.round(v * 2) / 2f).coerceIn(-12f, 12f)
    Canvas(modifier.padding(vertical = 6.dp).semantics {
        contentDescription = label; progressBarRangeInfo = ProgressBarRangeInfo(value, -12f..12f, 47); setProgress { change(snap(it)); true }
    }.pointerInput(Unit) { detectTapGestures { change(snap(12f - 24f * it.y / size.height)) } }
        .pointerInput(Unit) { detectVerticalDragGestures { e, _ -> e.consume(); change(snap(12f - 24f * e.position.y / size.height)) } }) {
        val w = 5.dp.toPx(); val x = size.width / 2; val y = size.height * (12f - value) / 24f; val mid = size.height / 2
        val on = if (enabled) c.primary else c.outline
        drawRoundRect(c.surfaceContainerHighest, Offset(x - w / 2, 0f), Size(w, size.height), CornerRadius(w / 2))
        drawRoundRect(on, Offset(x - w / 2, minOf(y, mid)), Size(w, kotlin.math.abs(y - mid)), CornerRadius(w / 2))
        drawCircle(on, 9.dp.toPx(), Offset(x, y.coerceIn(9.dp.toPx(), size.height - 9.dp.toPx())))
    }
}

// ---------------- Sửa thông tin bài hát ----------------

@Composable
fun EditSongScreen(app: App, song: Song, onBack: () -> Unit) {
    var title by rememberSaveable { mutableStateOf(song.title) }; var artist by rememberSaveable { mutableStateOf(song.artist) }
    var album by rememberSaveable { mutableStateOf(song.album) }; var albumArtist by rememberSaveable { mutableStateOf(song.albumArtist) }
    var year by rememberSaveable { mutableStateOf(song.year) }; var genre by rememberSaveable { mutableStateOf(song.genre) }
    var cover by rememberSaveable { mutableStateOf<String?>(null) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { if (it != null) cover = it.toString() }
    val context = LocalContext.current
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
        ScreenHeader(s(R.string.edit_info), onBack)
        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Cover(cover?.toUri() ?: song.cover(), 112.dp, icon = 40.dp); Spacer(Modifier.width(16.dp))
                OutlinedButton({ pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) { Text(s(R.string.change_cover)) }
            }
            @Composable fun f(label: Int, v: String, set: (String) -> Unit) = OutlinedTextField(v, set, Modifier.fillMaxWidth(), label = { Text(s(label)) }, singleLine = true)
            f(R.string.t_title, title) { title = it }; f(R.string.t_artist, artist) { artist = it }; f(R.string.t_album, album) { album = it }
            f(R.string.t_album_artist, albumArtist) { albumArtist = it }; f(R.string.t_year, year) { year = it.filter(Char::isDigit).take(4) }; f(R.string.t_genre, genre) { genre = it }
            Button({ app.library.edit(song, Tags(title.trim().ifEmpty { song.title }, artist.trim(), album.trim(), albumArtist.trim(), year, genre.trim()), cover?.toUri()); onBack() }, Modifier.fillMaxWidth(), enabled = title.isNotBlank()) { Text(s(R.string.save)) }
            Text("${song.folder}/${song.fileName}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            song.sourceUrl?.let { u -> TextButton({ openUrl(context, u) }) { Text(s(R.string.open_source)) } }
        }
    }
}

// ---------------- Hướng dẫn MagicOS ----------------

private fun open(context: Context, vararg intents: Intent) { for (i in intents) if (runCatching { context.startActivity(i) }.isSuccess) return }

@Composable
fun GuideScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${context.packageName}".toUri())
    val exempt = context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
        ScreenHeader(s(R.string.magic_title), onBack)
        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(s(R.string.magic_intro))
            CardBox {
                Text(s(R.string.magic_1_title), style = MaterialTheme.typography.titleMedium); Text(s(R.string.magic_1_body))
                Button({
                    fun hn(p: String, c: String) = Intent().setComponent(ComponentName(p, c)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    open(context, hn("com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"), hn("com.hihonor.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"), hn("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"), details)
                }) { Text(s(R.string.magic_1_btn)) }
            }
            CardBox {
                Text(s(R.string.magic_2_title), style = MaterialTheme.typography.titleMedium); Text(s(R.string.magic_2_body))
                Text(s(if (exempt) R.string.battery_ok else R.string.battery_limited), color = if (exempt) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
                Button({ open(context, Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS), details) }) { Text(s(R.string.magic_2_btn)) }
            }
            CardBox { Text(s(R.string.magic_3_title), style = MaterialTheme.typography.titleMedium); Text(s(R.string.magic_3_body)) }
            CardBox {
                Text(s(R.string.magic_4_title), style = MaterialTheme.typography.titleMedium); Text(s(R.string.magic_4_body))
                Button({ open(context, Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName), details) }) { Text(s(R.string.magic_4_btn)) }
            }
            Text(s(R.string.magic_foot), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
fun AboutScreen(onBack: () -> Unit) = Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
    ScreenHeader(s(R.string.about), onBack)
    Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        VtpLogo(); Text(s(R.string.version, BuildConfig.VERSION_NAME)); Text(s(R.string.about_privacy)); Text(s(R.string.about_youtube))
        Text(s(R.string.licenses), style = MaterialTheme.typography.titleMedium)
        Text("LAME 3.100 – LGPL v2\njaudiotagger – LGPL v2.1\nAndroidX, Media3, Compose, Room, WorkManager, Hilt, Kotlin, OkHttp, Coil, Reorderable – Apache 2.0\nBe Vietnam Pro – SIL OFL 1.1", style = MaterialTheme.typography.bodySmall)
    }
}
