package com.vtp.music.playback

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.core.net.toUri
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.session.CommandButton
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionError
import androidx.media3.session.SessionResult
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.vtp.music.MainActivity
import com.vtp.music.R
import com.vtp.music.data.LibraryRepository
import com.vtp.music.data.MusicDao
import com.vtp.music.data.SavedQueue
import com.vtp.music.data.SettingsRepository
import com.vtp.music.data.Song
import com.vtp.music.domain.LoudnessMeter
import com.vtp.music.domain.Names
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.distinctUntilChangedBy
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.guava.future
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** Hẹn giờ tắt: theo phút hoặc khi hết bài hiện tại. */
@Singleton
class SleepTimer @Inject constructor() {
    data class State(val endAt: Long = 0, val endOfTrack: Boolean = false) { val active get() = endAt > 0 || endOfTrack }
    val state = MutableStateFlow(State())
    fun minutes(m: Int) { state.value = State(endAt = SystemClock.elapsedRealtime() + m * 60_000L) }
    fun endOfTrack() { state.value = State(endOfTrack = true) }
    fun cancel() { state.value = State() }
}

fun Song.toMediaItem(): MediaItem = MediaItem.Builder().setMediaId(id.toString()).setUri(uri).setMediaMetadata(
    MediaMetadata.Builder().setTitle(title).setArtist(artist.ifBlank { null }).setAlbumTitle(album.ifBlank { null })
        .setArtworkUri(coverPath?.let { java.io.File(it).toUri() }).setDurationMs(durationMs.takeIf { it > 0 })
        .setIsPlayable(true).setIsBrowsable(false).setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC).build()
).build()

@OptIn(UnstableApi::class)
@AndroidEntryPoint
class PlaybackService : MediaLibraryService() {
    @Inject lateinit var dao: MusicDao
    @Inject lateinit var library: LibraryRepository
    @Inject lateinit var settings: SettingsRepository
    @Inject lateinit var eq: EqController
    @Inject lateinit var sleep: SleepTimer
    @Inject lateinit var levels: Levels

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private lateinit var player: ExoPlayer
    private lateinit var dsp: DspAudioProcessor
    private lateinit var session: MediaLibrarySession
    private var crossfadeMs = 0L
    private var normalize = false
    private var ticker: Job? = null
    private var gainJob: Job? = null

    private fun buildPlayer(p: AudioProcessor, main: Boolean): ExoPlayer {
        val renderers = object : DefaultRenderersFactory(this) {
            override fun buildAudioSink(context: Context, enableFloatOutput: Boolean, enableAudioOutputPlaybackParams: Boolean): AudioSink =
                DefaultAudioSink.Builder(context).setEnableFloatOutput(false).setAudioProcessors(arrayOf(p)).build()
        }
        val attrs = AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build()
        return ExoPlayer.Builder(this, renderers)
            .setMediaSourceFactory(DefaultMediaSourceFactory(this, DefaultExtractorsFactory().setConstantBitrateSeekingEnabled(true)))
            .setAudioAttributes(attrs, main)          // main: tự tạm dừng khi có cuộc gọi hoặc ứng dụng khác chiếm âm thanh
            .setHandleAudioBecomingNoisy(main)        // tạm dừng khi rút hoặc ngắt tai nghe
            .setWakeMode(C.WAKE_MODE_LOCAL)           // chỉ giữ CPU trong lúc đang phát
            .build()
    }

    override fun onCreate() {
        super.onCreate()
        dsp = DspAudioProcessor(eq.settings, levels)
        player = buildPlayer(dsp, true)
        player.addListener(listener)
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).setAction(MainActivity.ACTION_PLAYER).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
        session = MediaLibrarySession.Builder(this, player, Callback()).setSessionActivity(open).build()
        setMediaNotificationProvider(DefaultMediaNotificationProvider.Builder(this).build().apply { setSmallIcon(R.drawable.ic_stat_vtp) })
        scope.launch {
            settings.flow.collect {
                crossfadeMs = it.crossfadeSec * 1000L
                if (crossfadeMs == 0L) fader.release()
                if (player.playbackParameters.speed != it.speed) player.setPlaybackSpeed(it.speed)
                if (normalize != it.normalize) { normalize = it.normalize; applyGain() }
            }
        }
        scope.launch { sleep.state.collect { player.pauseAtEndOfMediaItems = it.endOfTrack } }
        scope.launch { library.songs.map { l -> l?.associate { it.id to it.favorite }.orEmpty() }.distinctUntilChangedBy { it }.collect { favorites = it; updateButtons() } }
        scope.launch { restore() }
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

    override fun onDestroy() {
        save()
        ticker?.cancel(); fader.release(); scope.cancel()
        session.release(); player.release()
        levels.clear()
        super.onDestroy()
    }

    // ---- Hàng đợi ----

    private var restored = false

    private suspend fun restore() {
        val q = settings.queue()
        if (player.mediaItemCount == 0 && q.ids.isNotEmpty()) queueItems(q)?.let {
            if (player.mediaItemCount == 0) {
                player.setMediaItems(it.mediaItems, it.startIndex, it.startPositionMs)
                player.shuffleModeEnabled = q.shuffle; player.repeatMode = q.repeat
                player.prepare()
            }
        }
        restored = true
    }

    private suspend fun queueItems(q: SavedQueue): MediaSession.MediaItemsWithStartPosition? {
        val songs = byIds(q.ids)
        if (songs.isEmpty()) return null
        val cur = q.ids.getOrNull(q.index)
        val i = songs.indexOfFirst { it.id == cur }
        return MediaSession.MediaItemsWithStartPosition(songs.map { it.toMediaItem() }, i.coerceAtLeast(0), if (i >= 0) q.positionMs else 0)
    }

    private suspend fun byIds(ids: List<Long>): List<Song> {
        val m = ids.distinct().chunked(500).flatMap { dao.songsByIds(it) }.associateBy { it.id }
        return ids.mapNotNull { m[it] }
    }

    private fun save() {
        if (!restored && player.mediaItemCount == 0) return
        val q = SavedQueue((0 until player.mediaItemCount).mapNotNull { player.getMediaItemAt(it).mediaId.toLongOrNull() }, player.currentMediaItemIndex, player.currentPosition, player.shuffleModeEnabled, player.repeatMode)
        // Phạm vi ứng dụng: vẫn ghi xong khi service đã dừng.
        library.launch { settings.saveQueue(q) }
    }

    // ---- Theo dõi phát ----

    private val listener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) { if (isPlaying) startTicker() else { ticker?.cancel(); levels.clear(); save() } }
        override fun onMediaItemTransition(item: MediaItem?, reason: Int) {
            listened = 0; counted = false
            val id = item?.mediaId?.toLongOrNull()
            applyGain()
            updateButtons()
            if (id != null && player.playWhenReady) scope.launch { dao.markPlayed(id, System.currentTimeMillis()) }
            if (player.isPlaying) save()
        }
        override fun onPlayWhenReadyChanged(play: Boolean, reason: Int) {
            fader.follow(play)
            if (!play && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM) sleep.cancel()
            if (play) player.currentMediaItem?.mediaId?.toLongOrNull()?.let { id -> scope.launch { dao.markPlayed(id, System.currentTimeMillis()) } }
        }
        override fun onPositionDiscontinuity(old: Player.PositionInfo, new: Player.PositionInfo, reason: Int) { if (reason == Player.DISCONTINUITY_REASON_SEEK) fader.onSeek() }
        override fun onPlayerError(error: PlaybackException) {
            android.util.Log.w("VtpPlayer", "Không phát được ${player.currentMediaItem?.mediaId}", error)
            // Đang dừng (ví dụ vừa khởi động lại máy, bộ nhớ chưa sẵn sàng): giữ nguyên bài và vị trí, lần bấm Phát sau sẽ nạp lại.
            if (!player.playWhenReady) return
            // Đang phát mà file đã bị xóa hoặc hỏng: bỏ qua để danh sách không bị kẹt.
            if (player.hasNextMediaItem() && player.repeatMode != Player.REPEAT_MODE_ONE) { player.seekToNextMediaItem(); player.prepare() }
        }
    }

    private var listened = 0L
    private var counted = false

    private fun startTicker() {
        ticker?.cancel()
        ticker = scope.launch {
            var last = SystemClock.elapsedRealtime(); var saved = last
            while (isActive) {
                val step = fader.tick()
                delay(step)
                val now = SystemClock.elapsedRealtime()
                listened += now - last; last = now
                val dur = player.duration.takeIf { it > 0 } ?: Long.MAX_VALUE
                if (!counted && listened >= minOf(30_000, dur / 2)) { counted = true; player.currentMediaItem?.mediaId?.toLongOrNull()?.let { dao.countPlay(it) } }
                if (now - saved > 10_000) { saved = now; save() }
                val s = sleep.state.value
                if (s.endAt in 1..now) {
                    for (i in 9 downTo 0) { player.volume = i / 10f; delay(150) } // tắt dần cho êm tai
                    player.pause(); player.volume = 1f; sleep.cancel()
                }
            }
        }
    }

    private suspend fun gainOf(id: Long?): Float = if (!normalize || id == null) 0f else library.ensureLoudness(id)?.let { LoudnessMeter.gainDb(it.lufs, it.peak) } ?: 0f

    private fun applyGain() {
        gainJob?.cancel()
        val id = player.currentMediaItem?.mediaId?.toLongOrNull()
        gainJob = scope.launch {
            dsp.gainDb = gainOf(id)
            val next = player.nextMediaItemIndex
            if (normalize && next != C.INDEX_UNSET) gainOf(player.getMediaItemAt(next).mediaId.toLongOrNull()) // đo trước bài kế tiếp
        }
    }

    // ---- Crossfade ----

    /** Phần cuối bài cũ được một ExoPlayer phụ phát nhỏ dần, trong khi trình phát chính đã sang bài mới và to dần. */
    private inner class Crossfader {
        private var tail: ExoPlayer? = null
        private var tailDsp: DspAudioProcessor? = null
        private var preparedFor: Pair<Int, String>? = null
        private var fade: Job? = null
        private var ownSeek = false
        private var missed = false

        fun tick(): Long {
            val ms = crossfadeMs
            if (ms <= 0 || fade != null || player.repeatMode == Player.REPEAT_MODE_ONE || player.pauseAtEndOfMediaItems || !player.hasNextMediaItem()) return 500
            val dur = player.duration; val speed = player.playbackParameters.speed
            if (dur == C.TIME_UNSET || dur < ms * speed * 2.5f) return 500
            val left = ((dur - player.currentPosition) / speed).toLong()
            if (left > ms + 5_000) return 500
            val item = player.currentMediaItem ?: return 500
            val key = player.currentMediaItemIndex to item.mediaId
            if (preparedFor != key) {
                val t = tail ?: DspAudioProcessor(eq.settings, null).let { d -> tailDsp = d; buildPlayer(d, false) }.also { tail = it }
                tailDsp!!.gainDb = dsp.gainDb
                t.setPlaybackSpeed(speed); t.volume = 0f; t.playWhenReady = false
                t.setMediaItem(item, maxOf(player.currentPosition + 300, dur - (ms * speed).toLong())); t.prepare()
                preparedFor = key; missed = false
            }
            if (missed) return 500
            if (left <= ms) { start(left); return 500 }
            return minOf(40, left - ms).coerceAtLeast(5)
        }

        private fun start(ms: Long) {
            val t = tail ?: return
            // Chưa kịp nạp: bỏ hòa âm lần này, bài vẫn chuyển liền mạch bình thường.
            if (t.playbackState != Player.STATE_READY) { missed = true; t.stop(); return }
            t.volume = 1f; t.play()
            player.volume = 0f
            ownSeek = true
            player.seekToNextMediaItem()
            ownSeek = false
            fade = scope.launch {
                var done = 0L
                while (done < ms) {
                    val k = done.toFloat() / ms * (PI / 2).toFloat()
                    t.volume = cos(k); player.volume = sin(k)
                    delay(30)
                    if (player.playWhenReady) done += 30
                }
                finish()
            }
        }

        private fun finish() { tail?.stop(); tail?.clearMediaItems(); player.volume = 1f; preparedFor = null; fade = null }
        fun follow(play: Boolean) { if (fade != null) tail?.playWhenReady = play }
        /** Người dùng tự tua hoặc chuyển bài: dừng hòa âm ngay. */
        fun onSeek() { if (!ownSeek) { if (fade != null) { fade?.cancel(); finish() } else if (preparedFor != null) { tail?.stop(); preparedFor = null } } }
        fun release() { fade?.cancel(); if (fade != null) finish(); tail?.release(); tail = null; preparedFor = null }
    }
    private val fader = Crossfader()

    // ---- Nút yêu thích trên thông báo ----

    private var favorites: Map<Long, Boolean> = emptyMap()

    private fun updateButtons() {
        if (!::session.isInitialized) return
        val fav = favorites[player.currentMediaItem?.mediaId?.toLongOrNull()] == true
        session.setMediaButtonPreferences(ImmutableList.of(
            CommandButton.Builder(if (fav) CommandButton.ICON_HEART_FILLED else CommandButton.ICON_HEART_UNFILLED)
                .setDisplayName(getString(R.string.favorite)).setSessionCommand(FAVORITE).build()
        ))
    }

    // ---- Phiên phát + Android Auto ----

    private inner class Callback : MediaLibrarySession.Callback {
        override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult =
            MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                .setAvailableSessionCommands(MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS.buildUpon().add(FAVORITE).build()).build()

        override fun onCustomCommand(session: MediaSession, controller: MediaSession.ControllerInfo, command: SessionCommand, args: Bundle): ListenableFuture<SessionResult> {
            if (command.customAction != FAVORITE.customAction) return Futures.immediateFuture(SessionResult(SessionError.ERROR_NOT_SUPPORTED))
            player.currentMediaItem?.mediaId?.toLongOrNull()?.let { id -> scope.launch { dao.setFavorite(listOf(id), favorites[id] != true) } }
            return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
        }

        /** Controller chỉ gửi mediaId; URI thật được tra lại từ thư viện. */
        override fun onAddMediaItems(session: MediaSession, controller: MediaSession.ControllerInfo, items: List<MediaItem>): ListenableFuture<List<MediaItem>> =
            scope.future { byIds(items.mapNotNull { it.mediaId.substringAfterLast('|').toLongOrNull() }).map { it.toMediaItem() } }

        override fun onSetMediaItems(session: MediaSession, controller: MediaSession.ControllerInfo, items: List<MediaItem>, startIndex: Int, startPositionMs: Long): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
            val only = items.singleOrNull()
            return scope.future {
                if (only != null && '|' in only.mediaId) { // chọn một bài trong danh mục trên Android Auto: phát tiếp cả danh mục
                    val songs = category(only.mediaId.substringBeforeLast('|')); val id = only.mediaId.substringAfterLast('|').toLongOrNull()
                    MediaSession.MediaItemsWithStartPosition(songs.map { it.toMediaItem() }, songs.indexOfFirst { it.id == id }.coerceAtLeast(0), 0)
                } else if (only != null && only.requestMetadata.searchQuery != null) {
                    MediaSession.MediaItemsWithStartPosition(search(only.requestMetadata.searchQuery!!).map { it.toMediaItem() }, 0, 0)
                } else MediaSession.MediaItemsWithStartPosition(byIds(items.mapNotNull { it.mediaId.toLongOrNull() }).map { it.toMediaItem() }, startIndex, startPositionMs)
            }
        }

        override fun onPlaybackResumption(session: MediaSession, controller: MediaSession.ControllerInfo, isForPlayback: Boolean): ListenableFuture<MediaSession.MediaItemsWithStartPosition> =
            scope.future { queueItems(settings.queue()) ?: throw UnsupportedOperationException("Chưa có hàng đợi") }

        private suspend fun search(q: String) = dao.songsNow().filter { Names.matches("${it.title} ${it.artist}", q) }

        private suspend fun category(id: String): List<Song> {
            val all = dao.songsNow()
            return when {
                id == "fav" -> all.filter { it.favorite }.sortedBy { Names.fold(it.title) }
                id == "new" -> all.sortedByDescending { it.dateAdded }.take(100)
                id.startsWith("pl:") -> byIds(dao.playlistSongsNow(id.removePrefix("pl:").toLongOrNull() ?: -1).map { it.songId })
                else -> all.sortedBy { Names.fold(it.title) }
            }
        }

        private fun folder(id: String, title: String) = MediaItem.Builder().setMediaId(id).setMediaMetadata(
            MediaMetadata.Builder().setTitle(title).setIsBrowsable(true).setIsPlayable(false).setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED).build()).build()

        private fun entries(parent: String, songs: List<Song>) = songs.map { it.toMediaItem().buildUpon().setMediaId("$parent|${it.id}").build() }

        override fun onGetLibraryRoot(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, params: LibraryParams?): ListenableFuture<LibraryResult<MediaItem>> =
            Futures.immediateFuture(LibraryResult.ofItem(folder("root", getString(R.string.app_name)), params))

        override fun onGetChildren(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, parentId: String, page: Int, pageSize: Int, params: LibraryParams?): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> = scope.future {
            val items = when (parentId) {
                "root" -> listOf(folder("all", getString(R.string.all_songs)), folder("fav", getString(R.string.favorites)), folder("new", getString(R.string.recent_added)), folder("playlists", getString(R.string.playlists)))
                "playlists" -> dao.playlistsNow().map { folder("pl:${it.id}", it.name) }
                else -> entries(parentId, category(parentId))
            }
            LibraryResult.ofItemList(items.drop(page * pageSize).take(pageSize), params)
        }

        override fun onGetItem(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, mediaId: String): ListenableFuture<LibraryResult<MediaItem>> = scope.future {
            val s = mediaId.substringAfterLast('|').toLongOrNull()?.let { dao.song(it) }
            if (s != null) LibraryResult.ofItem(s.toMediaItem(), null) else LibraryResult.ofError(SessionError.ERROR_BAD_VALUE)
        }

        override fun onSearch(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, query: String, params: LibraryParams?): ListenableFuture<LibraryResult<Void>> = scope.future {
            session.notifySearchResultChanged(browser, query, search(query).size, params); LibraryResult.ofVoid()
        }

        override fun onGetSearchResult(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, query: String, page: Int, pageSize: Int, params: LibraryParams?): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> =
            scope.future { LibraryResult.ofItemList(search(query).drop(page * pageSize).take(pageSize).map { it.toMediaItem() }, params) }
    }

    companion object { private val FAVORITE = SessionCommand("com.vtp.music.FAVORITE", Bundle.EMPTY) }
}
