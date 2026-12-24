package com.vtp.music.playback

import android.content.ComponentName
import android.content.Context
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.vtp.music.data.Song
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.guava.await
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import javax.inject.Inject
import javax.inject.Singleton

data class QueueEntry(val index: Int, val songId: Long)

data class PlayerState(
    val songId: Long? = null, val isPlaying: Boolean = false, val buffering: Boolean = false, val shuffle: Boolean = false, val repeat: Int = Player.REPEAT_MODE_OFF,
    /** Theo đúng thứ tự sẽ phát (kể cả khi phát ngẫu nhiên). */
    val queue: List<QueueEntry> = emptyList(), val index: Int = -1, val durationMs: Long = 0,
)

/** Cầu nối giữa giao diện và PlaybackService. Mọi hàm gọi trên luồng chính. */
@Singleton
class PlayerConnection @Inject constructor(@ApplicationContext private val context: Context, private val scope: CoroutineScope) {
    private val _state = MutableStateFlow(PlayerState())
    val state: StateFlow<PlayerState> = _state
    val errors = MutableSharedFlow<String>(extraBufferCapacity = 4)
    private var controller: MediaController? = null
    private val lock = Mutex()

    private val listener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) = publish(player)
        override fun onPlayerError(error: PlaybackException) { errors.tryEmit(controller?.mediaMetadata?.title?.toString().orEmpty()) }
    }

    suspend fun connect(): MediaController = lock.withLock {
        controller?.takeIf { it.isConnected }?.let { return it }
        val token = SessionToken(context, ComponentName(context, PlaybackService::class.java))
        MediaController.Builder(context, token).buildAsync().await().also { it.addListener(listener); controller = it; publish(it) }
    }

    /** Thả kết nối khi giao diện đóng, để service tự dừng nếu không phát nhạc. */
    fun disconnect() { controller?.run { removeListener(listener); release() }; controller = null }

    private fun publish(p: Player) {
        val t = p.currentTimeline
        val old = _state.value
        val queue = ArrayList<QueueEntry>(t.windowCount)
        if (!t.isEmpty) {
            var i = t.getFirstWindowIndex(p.shuffleModeEnabled); var guard = 0
            while (i != C.INDEX_UNSET && guard++ < t.windowCount) {
                p.getMediaItemAt(i).mediaId.toLongOrNull()?.let { queue += QueueEntry(i, it) }
                i = t.getNextWindowIndex(i, Player.REPEAT_MODE_OFF, p.shuffleModeEnabled)
            }
        }
        _state.value = PlayerState(
            p.currentMediaItem?.mediaId?.toLongOrNull(), active(p), p.playbackState == Player.STATE_BUFFERING && p.playWhenReady, p.shuffleModeEnabled, p.repeatMode,
            if (queue == old.queue) old.queue else queue, p.currentMediaItemIndex, p.duration.takeIf { it > 0 } ?: 0,
        )
    }

    /** Đang phát hoặc đang đệm để phát. Không dùng isPlaying: nó tạm thời là false ngay sau khi tua, khiến nút Tạm dừng bị hiểu thành Phát. */
    private fun active(p: Player) = p.playWhenReady && p.playbackSuppressionReason == Player.PLAYBACK_SUPPRESSION_REASON_NONE &&
        (p.playbackState == Player.STATE_READY || p.playbackState == Player.STATE_BUFFERING)

    val position: Long get() = controller?.currentPosition ?: 0

    private fun run(block: (MediaController) -> Unit) { scope.launch(Dispatchers.Main.immediate) { block(connect()) } }

    private fun item(s: Song) = MediaItem.Builder().setMediaId(s.id.toString()).setMediaMetadata(MediaMetadata.Builder().setTitle(s.title).setArtist(s.artist.ifBlank { null }).build()).build()

    fun play(songs: List<Song>, index: Int = 0, shuffle: Boolean? = null) = run {
        if (songs.isEmpty()) return@run
        if (shuffle != null) it.shuffleModeEnabled = shuffle
        val start = if (shuffle == true) songs.indices.random() else index
        it.setMediaItems(songs.map(::item), start, 0); it.prepare(); it.play()
    }

    fun toggle() = run { if (active(it)) it.pause() else { if (it.playbackState == Player.STATE_IDLE) it.prepare(); if (it.playbackState == Player.STATE_ENDED) it.seekToDefaultPosition(it.currentMediaItemIndex); it.play() } }
    fun next() = run { it.seekToNextMediaItem(); it.play() }
    fun previous() = run { it.seekToPrevious() }
    fun seek(ms: Long) = run { it.seekTo(ms) }
    fun toggleShuffle() = run { it.shuffleModeEnabled = !it.shuffleModeEnabled }
    fun cycleRepeat() = run { it.repeatMode = when (it.repeatMode) { Player.REPEAT_MODE_OFF -> Player.REPEAT_MODE_ALL; Player.REPEAT_MODE_ALL -> Player.REPEAT_MODE_ONE; else -> Player.REPEAT_MODE_OFF } }
    fun jump(index: Int) = run { it.seekToDefaultPosition(index); it.play() }
    fun move(from: Int, to: Int) = run { it.moveMediaItem(from, to) }
    fun remove(index: Int) = run { it.removeMediaItem(index) }
    fun playNext(songs: List<Song>) = run { it.addMediaItems(if (it.mediaItemCount == 0) 0 else it.currentMediaItemIndex + 1, songs.map(::item)); it.prepare() }
    fun enqueue(songs: List<Song>) = run { it.addMediaItems(songs.map(::item)); it.prepare() }

    /** Bài vừa bị xóa khỏi máy phải rời hàng đợi. */
    fun forget(ids: Set<Long>) {
        if (_state.value.queue.none { it.songId in ids }) return
        run { c -> for (i in c.mediaItemCount - 1 downTo 0) if (c.getMediaItemAt(i).mediaId.toLongOrNull() in ids) c.removeMediaItem(i) }
    }
}
