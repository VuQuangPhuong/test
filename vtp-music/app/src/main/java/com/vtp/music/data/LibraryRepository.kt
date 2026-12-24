package com.vtp.music.data

import android.app.PendingIntent
import android.content.Context
import android.database.ContentObserver
import android.net.Uri
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.MediaStore
import androidx.core.net.toUri
import com.vtp.music.audio.AudioConverter
import com.vtp.music.audio.Tagger
import com.vtp.music.audio.Tags
import com.vtp.music.domain.Codec
import com.vtp.music.domain.M3u
import com.vtp.music.domain.M3uEntry
import com.vtp.music.domain.Names
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.abs

data class PlaylistWithSongs(val playlist: Playlist, val songs: List<Song>)

sealed interface EditResult {
    data object Saved : EditResult
    /** Cần người dùng đồng ý cho sửa file không do ứng dụng tạo. */
    data class NeedsPermission(val request: PendingIntent) : EditResult
    /** Định dạng không ghi thẻ được: chỉ lưu trong thư viện ứng dụng. */
    data object LibraryOnly : EditResult
}

@OptIn(FlowPreview::class)
@Singleton
class LibraryRepository @Inject constructor(
    @ApplicationContext private val context: Context,
    private val dao: MusicDao,
    private val files: MediaFiles,
    private val converter: AudioConverter,
    private val scope: CoroutineScope,
) {
    val songs = dao.songs().stateIn(scope, SharingStarted.Eagerly, null)
    val playlists = combine(dao.playlists(), dao.playlistSongs(), dao.songs()) { lists, links, songs ->
        val byId = songs.associateBy { it.id }
        val grouped = links.groupBy { it.playlistId }
        lists.map { p -> PlaylistWithSongs(p, grouped[p.id].orEmpty().mapNotNull { byId[it.songId] }) }
    }.stateIn(scope, SharingStarted.Eagerly, emptyList())

    /** Việc phải hoàn tất kể cả khi màn hình hoặc service gọi nó đã đóng. */
    fun launch(block: suspend () -> Unit) { scope.launch { block() } }

    val scanning = MutableStateFlow(false)
    private val scanLock = Mutex()
    private val changes = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    init {
        context.contentResolver.registerContentObserver(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, true, object : ContentObserver(Handler(Looper.getMainLooper())) {
            override fun onChange(selfChange: Boolean) { changes.tryEmit(Unit) }
        })
        scope.launch { changes.debounce(3_000).collect { runCatching { rescan() } } }
    }

    /** Đồng bộ thư viện với MediaStore. Trả về số bài mới. */
    suspend fun rescan(): Int = withContext(Dispatchers.IO) {
        scanLock.withLock {
            scanning.value = true
            try {
                val found = files.scan()
                val known = dao.songsNow().associateBy { it.uri }
                val fresh = found.filter { it.uri !in known }
                dao.insertAll(fresh.map(::enrich))
                val changed = found.mapNotNull { f ->
                    val k = known[f.uri] ?: return@mapNotNull null
                    if (k.dateModified == f.dateModified && k.fileName == f.fileName && k.folder == f.folder) return@mapNotNull null
                    // Bài do ứng dụng quản lý giữ nguyên thông tin đã có; chỉ cập nhật vị trí và kích thước.
                    if (k.downloaded || k.dateModified == 0L) k.copy(fileName = f.fileName, folder = f.folder, sizeBytes = f.sizeBytes, dateModified = f.dateModified)
                    else k.copy(fileName = f.fileName, folder = f.folder, title = f.title, artist = f.artist, album = f.album, year = f.year,
                        durationMs = f.durationMs, sizeBytes = f.sizeBytes, bitrate = f.bitrate, dateModified = f.dateModified)
                }
                dao.updateAll(changed)
                val seen = found.mapTo(HashSet()) { it.uri }
                // Khi thiếu quyền đọc, MediaStore chỉ trả file của ứng dụng: kiểm tra từng file thay vì xóa nhầm.
                // Bộ nhớ chưa gắn xong (vừa khởi động máy) cũng cho kết quả trống: không được coi là file đã bị xóa.
                val mounted = Environment.getExternalStorageState() == Environment.MEDIA_MOUNTED
                val settled = found.isNotEmpty() || SystemClock.elapsedRealtime() > 5 * 60_000
                val gone = if (!mounted || !settled) emptyList() else known.values.filter { it.uri !in seen && !files.exists(it.uri) && (files.canReadAll() || it.downloaded) }
                if (gone.isNotEmpty()) gone.map { it.id }.chunked(500).forEach { dao.deleteSongs(it) }
                fresh.size
            } finally { scanning.value = false }
        }
    }

    /** Nhạc từng tải bằng VTP Music (kể cả sau khi cài lại) có link nguồn trong thẻ. */
    private fun enrich(s: Song): Song {
        if ("VTP Music" !in s.folder) return s
        val f = path(s)
        val t = if (f != null && f.canRead()) Tagger.read(f, s.codec) else null
        t ?: return s
        return s.copy(
            title = t.title ?: s.title, artist = t.artist.orEmpty(), album = t.album.orEmpty(), albumArtist = t.albumArtist.orEmpty(),
            genre = t.genre.orEmpty(), sourceUrl = t.sourceUrl, sourceKey = t.sourceUrl?.let { com.vtp.music.domain.Links.key(it) },
            lyrics = t.lyrics, downloaded = true,
        )
    }

    private fun path(s: Song): File? = File(Environment.getExternalStorageDirectory(), "${s.folder}/${s.fileName}")

    fun filePath(s: Song): String = path(s)!!.path

    suspend fun setFavorite(ids: List<Long>, fav: Boolean) = dao.setFavorite(ids, fav)

    // ---- Playlist ----
    suspend fun createPlaylist(name: String, songs: List<Long> = emptyList()): Long =
        dao.insert(Playlist(name = name.trim(), createdAt = System.currentTimeMillis())).also { if (songs.isNotEmpty()) dao.addToPlaylist(it, songs) }
    suspend fun renamePlaylist(id: Long, name: String) = dao.renamePlaylist(id, name.trim())
    suspend fun deletePlaylist(id: Long) = dao.deletePlaylist(id)
    suspend fun addToPlaylist(id: Long, songs: List<Long>) = dao.addToPlaylist(id, songs)
    suspend fun removeFromPlaylist(id: Long, songs: List<Long>) = dao.removeFromPlaylist(id, songs)
    suspend fun reorderPlaylist(id: Long, songs: List<Long>) = dao.setPlaylistOrder(id, songs)

    suspend fun exportM3u(p: PlaylistWithSongs, to: Uri) = withContext(Dispatchers.IO) {
        val text = M3u.write(p.playlist.name, p.songs.map { M3uEntry(filePath(it), it.title, it.artist, it.durationMs / 1000) })
        context.contentResolver.openOutputStream(to, "wt")!!.use { it.write(text.toByteArray()) }
    }

    /** Trả về (số bài khớp, tổng số dòng). Playlist chỉ được tạo khi có ít nhất một bài khớp. */
    suspend fun importM3u(from: Uri, fallbackName: String): Pair<Int, Int> = withContext(Dispatchers.IO) {
        val raw = files.readBytes(from, 4 shl 20) ?: return@withContext 0 to 0
        val utf = String(raw, Charsets.UTF_8)
        val (name, entries) = M3u.parse(if ('\uFFFD' in utf) String(raw, Charsets.ISO_8859_1) else utf)
        val all = dao.songsNow()
        val byName = all.associateBy { it.fileName.lowercase() }
        val byLabel = all.associateBy { Names.fold(if (it.artist.isBlank()) it.title else "${it.artist} - ${it.title}") }
        val ids = entries.mapNotNull { e ->
            val file = com.vtp.music.domain.Links.decode(e.path.replace('\\', '/').substringAfterLast('/')).lowercase()
            (byName[file] ?: e.title?.let { byLabel[Names.fold(it)] })?.id
        }.distinct()
        if (ids.isNotEmpty()) createPlaylist(name ?: fallbackName, ids)
        ids.size to entries.size
    }

    // ---- Sửa thông tin ----
    suspend fun edit(song: Song, tags: Tags, coverJpeg: ByteArray?): EditResult = withContext(Dispatchers.IO) {
        val ext = song.fileName.substringAfterLast('.')
        val embedded = if (Tagger.supports(song.codec, ext)) try {
            files.edit(song) { Tagger.write(it, song.codec, Tags(tags.title, tags.artist, tags.album, tags.albumArtist, tags.year, tags.genre, null, null, coverJpeg)) }
            true
        } catch (e: SecurityException) {
            files.writeRequest(listOf(song))?.let { return@withContext EditResult.NeedsPermission(it) }
            false
        } catch (e: Exception) { false } else false
        val cur = dao.song(song.id) ?: return@withContext EditResult.LibraryOnly
        dao.update(cur.copy(
            title = tags.title?.ifBlank { null } ?: cur.title, artist = tags.artist.orEmpty(), album = tags.album.orEmpty(),
            albumArtist = tags.albumArtist.orEmpty(), year = tags.year.orEmpty(), genre = tags.genre.orEmpty(),
            coverPath = coverJpeg?.let(files::storeCover) ?: cur.coverPath, dateModified = 0,
        ))
        if (embedded) EditResult.Saved else EditResult.LibraryOnly
    }

    suspend fun setLyrics(id: Long, text: String?) = dao.setLyrics(id, text?.ifBlank { null })

    /** Lời nhúng trong file, đọc một lần khi mở màn hình lời bài hát. */
    suspend fun embeddedLyrics(song: Song): String? = withContext(Dispatchers.IO) {
        val f = path(song)?.takeIf { it.canRead() } ?: return@withContext null
        Tagger.read(f, song.codec)?.lyrics?.also { dao.setLyrics(song.id, it) }
    }

    suspend fun delete(songs: List<Song>): PendingIntent? = withContext(Dispatchers.IO) {
        val (done, ask) = files.delete(songs)
        if (done.isNotEmpty()) dao.deleteSongs(done.map { it.id })
        ask
    }

    /** Gọi sau khi hệ thống xác nhận xóa. */
    suspend fun confirmDeleted(songs: List<Song>) = withContext(Dispatchers.IO) {
        dao.deleteSongs(songs.filterNot { files.exists(it.uri) }.map { it.id })
    }

    // ---- Độ lớn ----
    private val loudnessLock = Mutex()
    suspend fun ensureLoudness(id: Long): Song? = withContext(Dispatchers.IO) {
        loudnessLock.withLock {
            val s = dao.song(id) ?: return@withLock null
            if (s.analyzed) return@withLock s
            val ctx = coroutineContext
            val r = runCatching {
                context.contentResolver.openFileDescriptor(s.uri.toUri(), "r")!!.use { p: ParcelFileDescriptor -> converter.loudness(p) { ctx.ensureActive() } }
            }
            ctx.ensureActive()
            val (lufs, peak) = r.getOrDefault(null to 0f)
            dao.setLoudness(id, lufs, peak)
            dao.song(id)
        }
    }

    companion object {
        /** Nhóm bài trùng: cùng nội dung nguồn, hoặc cùng tên (không dấu) và lệch thời lượng dưới 2 giây. */
        fun duplicates(songs: List<Song>): List<List<Song>> {
            val used = HashSet<Long>(); val out = ArrayList<List<Song>>()
            songs.filter { it.contentId != null }.groupBy { it.contentId }.values.filter { it.size > 1 }.forEach { g -> out += g; used += g.map { it.id } }
            songs.filter { it.id !in used }
                .groupBy { Names.fold(Names.clean(it.title)).replace(Regex("\\(\\d+\\)$"), "").trim() to Names.fold(it.artist) }.values.forEach { g ->
                    val left = g.sortedBy { it.durationMs }.toMutableList()
                    while (left.size > 1) {
                        val a = left.removeAt(0)
                        val same = left.filter { abs(it.durationMs - a.durationMs) < 2_000 }
                        if (same.isNotEmpty()) { out += listOf(a) + same; left.removeAll(same) }
                    }
                }
            return out
        }

        fun qualityLine(s: Song): String = buildList {
            add(s.codec.label.takeIf { s.codec != Codec.OTHER } ?: s.fileName.substringAfterLast('.').uppercase())
            if (s.bitrate > 0) add("${(s.bitrate + 500) / 1000} kbps")
            if (s.sampleRate > 0) add("%.1f kHz".format(s.sampleRate / 1000f).replace(".0", "").replace(",0", ""))
        }.joinToString(" • ")
    }
}
