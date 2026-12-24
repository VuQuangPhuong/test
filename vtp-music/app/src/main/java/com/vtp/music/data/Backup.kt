package com.vtp.music.data

import android.content.Context
import android.net.Uri
import com.vtp.music.domain.Links
import com.vtp.music.domain.OutputFormat
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.abs

@Serializable
private data class BackupSong(
    val path: String, val title: String, val artist: String, val album: String = "", val durationMs: Long, val sourceUrl: String? = null,
    val favorite: Boolean = false, val playCount: Int = 0, val lastPlayed: Long = 0, val lyrics: String? = null,
)
@Serializable private data class BackupPlaylist(val name: String, val songs: List<Int>)
@Serializable private data class BackupLink(val url: String, val title: String? = null, val channel: String? = null, val thumbnail: String? = null)
@Serializable private data class BackupEq(val key: String, val label: String, val json: String)
@Serializable
private data class BackupFile(
    val app: String = "VTP Music", val version: Int = 1, val songs: List<BackupSong>, val playlists: List<BackupPlaylist>,
    val links: List<BackupLink>, val eq: List<BackupEq>, val settings: AppSettings,
)

data class RestoreResult(val matched: Int, val total: Int, val playlists: Int)

/** Sao lưu dữ liệu thư viện (không gồm file nhạc, vốn đã nằm trong bộ nhớ dùng chung) ra một file JSON. */
@Singleton
class Backup @Inject constructor(
    @ApplicationContext private val context: Context,
    private val dao: MusicDao, private val tasks: TaskDao, private val settings: SettingsRepository, private val library: LibraryRepository,
) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true; coerceInputValues = true }

    suspend fun export(to: Uri) = withContext(Dispatchers.IO) {
        val songs = dao.songsNow()
        val index = songs.withIndex().associate { it.value.id to it.index }
        val data = BackupFile(
            songs = songs.map { BackupSong("${it.folder}/${it.fileName}", it.title, it.artist, it.album, it.durationMs, it.sourceUrl, it.favorite, it.playCount, it.lastPlayed, it.lyrics) },
            playlists = dao.playlistsNow().map { p -> BackupPlaylist(p.name, dao.playlistSongsNow(p.id).mapNotNull { index[it.songId] }) },
            links = tasks.byStatus(listOf(TaskStatus.WAITING_SOURCE)).map { BackupLink(it.sourceUrl, it.title, it.channel, it.thumbnailUrl) },
            eq = dao.eqProfilesNow().map { BackupEq(it.deviceKey, it.label, it.json) },
            settings = settings.now(),
        )
        context.contentResolver.openOutputStream(to, "wt")!!.use { it.write(json.encodeToString(BackupFile.serializer(), data).toByteArray()) }
    }

    suspend fun restore(from: Uri): RestoreResult = withContext(Dispatchers.IO) {
        val text = context.contentResolver.openInputStream(from)!!.use { it.readBytes().toString(Charsets.UTF_8) }
        val b = json.decodeFromString(BackupFile.serializer(), text)
        require(b.app == "VTP Music") { "Không phải file sao lưu VTP Music" }
        runCatching { library.rescan() }
        val all = dao.songsNow()
        val byPath = all.associateBy { "${it.folder}/${it.fileName}" }
        val bySource = all.filter { it.sourceKey != null }.associateBy { it.sourceKey }
        val byTitle = all.groupBy { it.title.lowercase() }
        val match = b.songs.map { s ->
            byPath[s.path] ?: s.sourceUrl?.let { bySource[Links.key(it)] }
                ?: byTitle[s.title.lowercase()]?.firstOrNull { abs(it.durationMs - s.durationMs) < 2_000 }
        }
        dao.updateAll(b.songs.zip(match).mapNotNull { (s, m) ->
            m?.copy(favorite = m.favorite || s.favorite, playCount = maxOf(m.playCount, s.playCount), lastPlayed = maxOf(m.lastPlayed, s.lastPlayed), lyrics = m.lyrics ?: s.lyrics)
        }.distinctBy { it.id })
        val existing = dao.playlistsNow().associateBy { it.name }
        for (p in b.playlists) {
            val id = existing[p.name]?.id ?: library.createPlaylist(p.name)
            dao.addToPlaylist(id, p.songs.mapNotNull { match.getOrNull(it)?.id }.distinct())
        }
        for (l in b.links) {
            val key = Links.key(l.url)
            if (tasks.pending(key) == null && dao.songBySource(key) == null) tasks.insert(Task(
                sourceUrl = l.url, sourceKey = key, title = l.title, channel = l.channel, thumbnailUrl = l.thumbnail, videoId = Links.youtubeId(l.url),
                format = OutputFormat.MP3_320, status = TaskStatus.WAITING_SOURCE, createdAt = System.currentTimeMillis(),
                error = if (Links.isYoutube(l.url)) TaskError.YOUTUBE_NO_LICENSED_DOWNLOAD else null,
            ))
        }
        b.eq.forEach { dao.upsert(EqProfile(it.key, it.label, it.json)) }
        settings.update { b.settings }
        RestoreResult(match.count { it != null }, b.songs.size, b.playlists.size)
    }
}
