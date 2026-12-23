package com.vtp.shotcamera.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.vtp.shotcamera.watermark.Templates
import com.vtp.shotcamera.watermark.WatermarkConfig
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import javax.inject.Inject
import javax.inject.Singleton

val AppJson = Json { ignoreUnknownKeys = true; encodeDefaults = true; prettyPrint = false }

@Serializable
data class Profile(
    val name: String = "",
    val company: String = "",
    val department: String = "",
    val room: String = "",
    val title: String = "",
)

/** Nội dung công việc của lần chụp hiện tại, được nhớ cho lần sau. */
@Serializable
data class JobInfo(
    val projectId: Long = 0,
    val workItem: String = "",
    val area: String = "",
    val device: String = "",
    val task: String = "",
    val unitName: String = "",
    val quantity: String = "",
    val status: String = "",
    val note: String = "",
)

@Serializable
data class AppSettings(
    val initialized: Boolean = false,
    val developer: String = "VTP",
    val profile: Profile = Profile(),
    val personalMode: Boolean = false,
    val job: JobInfo = JobInfo(),
    val templates: List<WatermarkConfig> = emptyList(),
    val activeTemplate: String = "",
    val personalTemplate: String = "personal",
    // Camera
    val gps: Boolean = true,
    val grid: Boolean = true,
    val level: Boolean = false,
    val timer: Int = 0,
    val wide16x9: Boolean = false,
    val volumeShutter: Boolean = true,
    val ultraHdr: Boolean = false,
    val shutterSound: Boolean = true,
    // Lưu ảnh
    val stampPhotos: Boolean = true,
    val lightCopy: Boolean = false,
    /** false: ảnh gốc cất ẩn, thư viện máy chỉ có một ảnh cho mỗi lần chụp. */
    val showOriginals: Boolean = false,
    val stripGpsOnShare: Boolean = false,
    // Khác
    val appLock: Boolean = false,
    val siteRadiusM: Int = 300,
    /** Số thứ tự đã cấp theo từng ngày chụp (yyyyMMdd). Đếm riêng để nhập ảnh cũ không làm trùng mã của hôm nay. */
    val seqs: Map<String, Int> = emptyMap(),
) {
    val active: WatermarkConfig
        get() {
            val id = if (personalMode) personalTemplate else activeTemplate
            return templates.firstOrNull { it.id == id } ?: templates.firstOrNull() ?: Templates.all.first()
        }
}

@Serializable
data class PersonalSeed(
    val developer: String = "VTP",
    val profile: Profile = Profile(),
    val projects: List<SeedProject> = emptyList(),
)

@Serializable
data class SeedProject(val name: String, val site: String = "", val items: List<String> = emptyList())

private val Context.store by preferencesDataStore("settings")

@Singleton
class SettingsRepository @Inject constructor(
    @param:ApplicationContext private val context: Context,
    scope: CoroutineScope,
) {
    private val key = stringPreferencesKey("app")

    val flow: StateFlow<AppSettings?> = context.store.data
        .map { p -> p[key]?.let { AppJson.decodeFromString<AppSettings>(it) } ?: AppSettings() }
        .stateIn(scope, SharingStarted.Eagerly, null)

    suspend fun current(): AppSettings = flow.filterNotNull().first()

    suspend fun update(f: (AppSettings) -> AppSettings): AppSettings {
        var out = AppSettings()
        context.store.edit { p ->
            out = f(p[key]?.let { AppJson.decodeFromString<AppSettings>(it) } ?: AppSettings())
            p[key] = AppJson.encodeToString(AppSettings.serializer(), out)
        }
        return out
    }

    fun seed(): PersonalSeed {
        val names = context.assets.list("").orEmpty()
        val file = if ("personal.json" in names) "personal.json" else "personal.sample.json"
        return AppJson.decodeFromString(context.assets.open(file).bufferedReader().readText())
    }

    /** Cấp mã ảnh VTP-YYYYMMDD-0001, đếm lại từ đầu mỗi ngày. */
    suspend fun nextSequence(date: LocalDate): Pair<String, Int> {
        val d = date.format(DateTimeFormatter.BASIC_ISO_DATE)
        val n = update { it.copy(seqs = it.seqs + (d to (it.seqs[d] ?: 0) + 1)) }.seqs.getValue(d)
        return "VTP-$d-%04d".format(n) to n
    }
}
