package com.vtp.music.ui

import android.app.PendingIntent
import android.net.Uri
import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.vtp.music.R
import com.vtp.music.audio.Tags
import com.vtp.music.data.AppSettings
import com.vtp.music.data.Backup
import com.vtp.music.data.EditResult
import com.vtp.music.data.LibraryRepository
import com.vtp.music.data.MediaFiles
import com.vtp.music.data.PlaylistWithSongs
import com.vtp.music.data.SettingsRepository
import com.vtp.music.data.Song
import com.vtp.music.data.TaskDao
import com.vtp.music.domain.EqSettings
import com.vtp.music.domain.Links
import com.vtp.music.domain.Lyrics
import com.vtp.music.domain.OutputFormat
import com.vtp.music.domain.RemoteTrack
import com.vtp.music.domain.SourceInfo
import com.vtp.music.download.Submit
import com.vtp.music.download.TaskEngine
import com.vtp.music.playback.EqController
import com.vtp.music.playback.Levels
import com.vtp.music.playback.PlayerConnection
import com.vtp.music.playback.SleepTimer
import com.vtp.music.source.SourceRegistry
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton

sealed interface UiEvent {
    class Message(@StringRes val text: Int, vararg val args: Any) : UiEvent
    /** Hộp thoại xác nhận của hệ thống (sửa/xóa file không do ứng dụng tạo). */
    class Ask(val intent: PendingIntent, val onGranted: () -> Unit) : UiEvent
}

@Singleton
class UiBus @Inject constructor() {
    val events = MutableSharedFlow<UiEvent>(extraBufferCapacity = 16)
    fun say(@StringRes text: Int, vararg args: Any) { events.tryEmit(UiEvent.Message(text, *args)) }
    fun ask(i: PendingIntent, onGranted: () -> Unit) { events.tryEmit(UiEvent.Ask(i, onGranted)) }
}

@HiltViewModel
class LibraryViewModel @Inject constructor(private val repo: LibraryRepository, private val files: MediaFiles, private val backup: Backup, private val player: PlayerConnection, private val bus: UiBus) : ViewModel() {
    val songs = repo.songs.map { it.orEmpty() }.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val loaded = repo.songs.map { it != null }.stateIn(viewModelScope, SharingStarted.Eagerly, false)
    val playlists = repo.playlists
    val scanning = repo.scanning
    val readPermission get() = files.readPermission
    fun canReadAll() = files.canReadAll()

    private fun go(block: suspend () -> Unit) = viewModelScope.launch {
        try { block() } catch (e: CancellationException) { throw e } catch (e: Exception) { bus.say(R.string.error_generic, e.message ?: e.javaClass.simpleName) }
    }

    fun rescan(report: Boolean) = go { val n = repo.rescan(); if (report) bus.say(R.string.scan_result, n) }
    fun favorite(songs: List<Song>, on: Boolean) = go { repo.setFavorite(songs.map { it.id }, on) }

    fun createPlaylist(name: String, add: List<Song> = emptyList()) = go { repo.createPlaylist(name, add.map { it.id }); bus.say(R.string.playlist_created, name) }
    fun renamePlaylist(id: Long, name: String) = go { repo.renamePlaylist(id, name) }
    fun deletePlaylist(id: Long) = go { repo.deletePlaylist(id) }
    fun addTo(p: PlaylistWithSongs, add: List<Song>) = go { repo.addToPlaylist(p.playlist.id, add.map { it.id }); bus.say(R.string.added_to_playlist, add.size, p.playlist.name) }
    fun removeFrom(id: Long, remove: List<Song>) = go { repo.removeFromPlaylist(id, remove.map { it.id }); bus.say(R.string.removed_from_playlist, remove.size) }
    fun reorder(id: Long, order: List<Long>) = go { repo.reorderPlaylist(id, order) }

    fun exportM3u(p: PlaylistWithSongs, to: Uri) = go { repo.exportM3u(p, to); bus.say(R.string.export_done) }
    fun importM3u(from: Uri, name: String) = go { val (ok, all) = repo.importM3u(from, name); bus.say(R.string.m3u_import_result, ok, all) }
    fun exportBackup(to: Uri) = go { backup.export(to); bus.say(R.string.export_done) }
    fun restoreBackup(from: Uri) = go { val r = backup.restore(from); bus.say(R.string.restore_result, r.matched, r.total, r.playlists) }

    fun edit(song: Song, tags: Tags, cover: Uri?): Job = go {
        val jpeg = cover?.let { u -> files.readBytes(u)?.let(files::normalizeCover) }
        if (cover != null && jpeg == null) { bus.say(R.string.cover_invalid); return@go }
        when (val r = repo.edit(song, tags, jpeg)) {
            EditResult.Saved -> bus.say(R.string.edit_saved)
            EditResult.LibraryOnly -> bus.say(R.string.edit_library_only)
            is EditResult.NeedsPermission -> bus.ask(r.request) { edit(song, tags, cover) }
        }
    }

    fun deleteFiles(songs: List<Song>) = go {
        val ask = repo.delete(songs)
        if (ask != null) bus.ask(ask) { go { repo.confirmDeleted(songs); player.forget(songs.mapTo(HashSet()) { it.id }) } }
        else bus.say(R.string.deleted_files, songs.size)
        player.forget(songs.mapTo(HashSet()) { it.id })
    }
}

sealed interface Analysis {
    data object Idle : Analysis
    data object Loading : Analysis
    data object Offline : Analysis
    data class Failed(val message: String) : Analysis
    data class Ready(val info: SourceInfo) : Analysis
}

@HiltViewModel
class AddViewModel @Inject constructor(private val engine: TaskEngine, private val dao: TaskDao, private val sources: SourceRegistry, private val settings: SettingsRepository, private val bus: UiBus) : ViewModel() {
    val link = MutableStateFlow("")
    val analysis = MutableStateFlow<Analysis>(Analysis.Idle)
    val duplicate = MutableStateFlow<Pair<Song, () -> Unit>?>(null)
    val tasks = dao.all().stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val live = engine.live
    private var job: Job? = null

    fun setLink(text: String) { link.value = text; if (analysis.value != Analysis.Idle) { job?.cancel(); analysis.value = Analysis.Idle } }
    fun clear() { job?.cancel(); link.value = ""; analysis.value = Analysis.Idle }

    fun paste(text: String?) {
        val url = text?.let(Links::extract)
        if (url == null) bus.say(R.string.clipboard_no_link) else { setLink(url); analyze() }
    }

    fun analyze() { run(auto = false) }
    fun download() { run(auto = true) }

    /** Nhận link từ nút Chia sẻ của YouTube hoặc ứng dụng khác. */
    fun receive(text: String) {
        val url = Links.extract(text)
        if (url == null) { bus.say(R.string.share_no_link); return }
        setLink(url)
        viewModelScope.launch { run(auto = settings.now().autoDownload, shared = true) }
    }

    fun receiveFiles(uris: List<Uri>, transient: Boolean) = viewModelScope.launch {
        if (uris.isEmpty()) return@launch
        bus.say(R.string.files_received, uris.size)
        engine.submitFiles(uris, transient)
    }

    private fun run(auto: Boolean, shared: Boolean = false) {
        val url = Links.extract(link.value.trim()) ?: run { bus.say(R.string.link_invalid); return }
        val done = (analysis.value as? Analysis.Ready)?.info
        job?.cancel()
        job = viewModelScope.launch {
            if (auto && done != null) { act(url, done); return@launch }
            if (!engine.online(false)) {
                analysis.value = Analysis.Offline
                if (auto || shared) report(engine.submitLink(url), R.string.queued_offline) { submit(url, null, null, true) }
                return@launch
            }
            analysis.value = Analysis.Loading
            try {
                val info = sources.analyze(url)
                analysis.value = Analysis.Ready(info)
                if (auto) act(url, info)
            } catch (e: IOException) {
                analysis.value = Analysis.Failed(e.message.orEmpty())
                // Không để mất link người dùng đã chia sẻ: đưa vào hàng đợi để tự thử lại.
                if (auto) report(engine.submitLink(url), R.string.queued) { submit(url, null, null, true) }
            }
        }
    }

    private suspend fun act(url: String, info: SourceInfo) {
        when {
            !info.downloadable -> save(info)
            info.tracks.size == 1 -> report(engine.submitLink(url, info, info.tracks[0]), R.string.queued) { submit(url, info, info.tracks[0], true) }
            else -> bus.say(R.string.choose_tracks, info.tracks.size)
        }
    }

    fun submit(url: String, info: SourceInfo?, track: RemoteTrack?, force: Boolean = false): Job = viewModelScope.launch {
        report(engine.submitLink(url, info, track, force = force), R.string.queued) { submit(url, info, track, true) }
    }

    fun submitAll(info: SourceInfo) = viewModelScope.launch {
        val n = info.tracks.count { engine.submitLink(info.sourceUrl, info, it) is Submit.Added }
        bus.say(R.string.queued_many, n)
    }

    private suspend fun save(info: SourceInfo) = report(engine.submitLink(info.sourceUrl, info), R.string.link_saved) { submit(info.sourceUrl, info, null, true) }

    fun saveLink(info: SourceInfo) = viewModelScope.launch { save(info) }

    /** Dùng file của người dùng cho một link: lưu link nếu chưa có rồi gắn file vào. */
    fun attachTo(info: SourceInfo, file: Uri) = viewModelScope.launch {
        when (val r = engine.submitLink(info.sourceUrl, info)) {
            is Submit.Added -> engine.attach(r.taskId, file)
            is Submit.TaskExists -> engine.attach(r.task.id, file)
            is Submit.SongExists -> duplicate.value = r.song to { viewModelScope.launch { (engine.submitLink(info.sourceUrl, info, force = true) as? Submit.Added)?.let { engine.attach(it.taskId, file) } } }
        }
    }

    private fun report(r: Submit, @StringRes ok: Int, retry: () -> Unit) = when (r) {
        is Submit.Added -> bus.say(ok)
        is Submit.TaskExists -> bus.say(R.string.already_queued, r.task.displayTitle)
        is Submit.SongExists -> duplicate.value = r.song to retry
    }

    fun pause(id: Long) = viewModelScope.launch { engine.pause(id) }
    fun resume(id: Long) = viewModelScope.launch { engine.resume(id) }
    fun cancel(id: Long) = viewModelScope.launch { engine.cancel(id) }
    fun attach(id: Long, uri: Uri) = viewModelScope.launch { engine.attach(id, uri) }
    fun rename(id: Long, title: String) = viewModelScope.launch { engine.rename(id, title) }
    fun clearHistory() = viewModelScope.launch { engine.clearHistory() }
}

@HiltViewModel
class PlayerViewModel @Inject constructor(val connection: PlayerConnection, private val repo: LibraryRepository, private val eqController: EqController, private val sleepTimer: SleepTimer, val levels: Levels, private val files: MediaFiles, private val bus: UiBus) : ViewModel() {
    val state = connection.state
    val song = combine(connection.state.map { it.songId }.distinctUntilChanged(), repo.songs) { id, all -> all?.firstOrNull { it.id == id } }
        .stateIn(viewModelScope, SharingStarted.Eagerly, null)
    val eq = eqController.settings
    val device = eqController.device
    val sleep = sleepTimer.state
    private val lyricsTried = HashSet<Long>()

    init { viewModelScope.launch { connection.errors.collect { bus.say(R.string.play_error, it) } } }

    fun connect() = viewModelScope.launch { runCatching { connection.connect() } }
    fun setEq(s: EqSettings) = eqController.set(s)
    fun sleepMinutes(m: Int) { sleepTimer.minutes(m); bus.say(R.string.sleep_set, m) }
    fun sleepEndOfTrack() { sleepTimer.endOfTrack(); bus.say(R.string.sleep_set_track) }
    fun sleepCancel() { sleepTimer.cancel(); bus.say(R.string.sleep_off) }

    fun parseLyrics(s: Song): Lyrics? = s.lyrics?.let(Lyrics::parse)
    fun loadLyrics(s: Song) { if (s.lyrics == null && lyricsTried.add(s.id)) viewModelScope.launch { repo.embeddedLyrics(s) } }
    fun importLyrics(s: Song, uri: Uri) = viewModelScope.launch {
        val raw = files.readBytes(uri, 1 shl 20)?.toString(Charsets.UTF_8)
        if (raw.isNullOrBlank() || '\u0000' in raw) bus.say(R.string.lyrics_invalid) else repo.setLyrics(s.id, raw)
    }
    fun setLyrics(s: Song, text: String?) = viewModelScope.launch { repo.setLyrics(s.id, text) }
}

@HiltViewModel
class SettingsViewModel @Inject constructor(private val repo: SettingsRepository, private val engine: TaskEngine) : ViewModel() {
    val state = repo.state
    fun update(f: (AppSettings) -> AppSettings) = viewModelScope.launch {
        val before = repo.now().wifiOnly
        repo.update(f)
        if (repo.now().wifiOnly != before) engine.onNetworkRuleChanged()
    }
    fun format(f: OutputFormat) = update { it.copy(format = f) }
    suspend fun firstLanguage() = repo.consumeFirstLanguage()
}
