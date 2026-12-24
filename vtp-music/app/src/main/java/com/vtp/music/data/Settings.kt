package com.vtp.music.data

import android.content.Context
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.vtp.music.domain.OutputFormat
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

enum class ThemeMode { SYSTEM, LIGHT, DARK, AMOLED }

@Serializable
data class AppSettings(
    val theme: ThemeMode = ThemeMode.AMOLED,
    val format: OutputFormat = OutputFormat.MP3_320,
    val cleanTitle: Boolean = false,
    val autoDownload: Boolean = true,
    val wifiOnly: Boolean = false,
    val parallel: Int = 2,
    val keepTemp: Boolean = false,
    /** Thư mục con bên trong Music/. */
    val folder: String = "VTP Music",
    val crossfadeSec: Int = 0,
    val normalize: Boolean = false,
    val speed: Float = 1f,
)

/** Hàng đợi phát được lưu để mở lại đúng bài, đúng vị trí. */
@Serializable
data class SavedQueue(
    val ids: List<Long> = emptyList(), val index: Int = 0, val positionMs: Long = 0,
    val shuffle: Boolean = false, val repeat: Int = 0,
)

private val Context.store by preferencesDataStore("settings", corruptionHandler = ReplaceFileCorruptionHandler { emptyPreferences() })

@Singleton
class SettingsRepository @Inject constructor(@ApplicationContext private val context: Context, scope: CoroutineScope) {
    private object K {
        val theme = stringPreferencesKey("theme"); val format = stringPreferencesKey("format")
        val clean = booleanPreferencesKey("clean"); val auto = booleanPreferencesKey("auto")
        val wifi = booleanPreferencesKey("wifi"); val parallel = intPreferencesKey("parallel")
        val keep = booleanPreferencesKey("keep"); val folder = stringPreferencesKey("folder")
        val fade = intPreferencesKey("crossfade"); val norm = booleanPreferencesKey("normalize")
        val speed = floatPreferencesKey("speed"); val queue = stringPreferencesKey("queue")
        val lang = booleanPreferencesKey("lang_set")
    }

    private fun Preferences.toSettings(): AppSettings {
        val d = AppSettings()
        return AppSettings(
            this[K.theme]?.let { v -> ThemeMode.entries.find { it.name == v } } ?: d.theme,
            this[K.format]?.let { v -> OutputFormat.entries.find { it.name == v } } ?: d.format,
            this[K.clean] ?: d.cleanTitle, this[K.auto] ?: d.autoDownload, this[K.wifi] ?: d.wifiOnly,
            (this[K.parallel] ?: d.parallel).coerceIn(1, 3), this[K.keep] ?: d.keepTemp, this[K.folder] ?: d.folder,
            (this[K.fade] ?: d.crossfadeSec).coerceIn(0, 12), this[K.norm] ?: d.normalize, (this[K.speed] ?: d.speed).coerceIn(0.5f, 2f),
        )
    }

    val flow = context.store.data.map { it.toSettings() }
    val state = flow.stateIn(scope, SharingStarted.Eagerly, null)

    suspend fun now() = flow.first()

    suspend fun update(change: (AppSettings) -> AppSettings) {
        context.store.edit { p ->
            val s = change(p.toSettings())
            p[K.theme] = s.theme.name; p[K.format] = s.format.name; p[K.clean] = s.cleanTitle; p[K.auto] = s.autoDownload
            p[K.wifi] = s.wifiOnly; p[K.parallel] = s.parallel; p[K.keep] = s.keepTemp; p[K.folder] = s.folder
            p[K.fade] = s.crossfadeSec; p[K.norm] = s.normalize; p[K.speed] = s.speed
        }
    }

    suspend fun queue(): SavedQueue =
        context.store.data.first()[K.queue]?.let { runCatching { Json.decodeFromString<SavedQueue>(it) }.getOrNull() } ?: SavedQueue()

    suspend fun saveQueue(q: SavedQueue) { context.store.edit { it[K.queue] = Json.encodeToString(SavedQueue.serializer(), q) } }

    /** true đúng một lần: lần chạy đầu tiên đặt giao diện tiếng Việt. */
    suspend fun consumeFirstLanguage(): Boolean {
        var first = false
        context.store.edit { first = it[K.lang] != true; it[K.lang] = true }
        return first
    }
}
