package com.vtp.music.ui.screens

import android.graphics.drawable.BitmapDrawable
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.DragHandle
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Equalizer
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.FileOpen
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Lyrics
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.material.icons.rounded.RepeatOne
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.animation.core.withInfiniteAnimationFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.media3.common.Player
import androidx.palette.graphics.Palette
import coil3.SingletonImageLoader
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import coil3.request.allowHardware
import coil3.toBitmap
import com.vtp.music.R
import com.vtp.music.data.LibraryRepository
import com.vtp.music.data.Song
import com.vtp.music.playback.Levels
import com.vtp.music.playback.QueueEntry
import com.vtp.music.ui.App
import com.vtp.music.ui.Cover
import com.vtp.music.ui.MenuRow
import com.vtp.music.ui.PlayerViewModel
import com.vtp.music.ui.Sheet
import com.vtp.music.ui.SongRow
import com.vtp.music.ui.TextPrompt
import com.vtp.music.ui.cover
import com.vtp.music.ui.s
import com.vtp.music.ui.time
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import sh.calvin.reorderable.ReorderableItem
import sh.calvin.reorderable.rememberReorderableLazyListState

/** Vị trí phát, chỉ cập nhật khi đang hiển thị. */
@Composable
fun rememberPosition(vm: PlayerViewModel, playing: Boolean, key: Any?, stepMs: Long = 250): Long {
    var pos by remember { mutableLongStateOf(vm.connection.position) }
    LaunchedEffect(playing, key) { while (true) { pos = vm.connection.position; delay(if (playing) stepMs else 700) } }
    return pos
}

@Composable
fun MiniPlayer(app: App) {
    val song = app.playing ?: return
    val st by app.player.state.collectAsState()
    val pos = rememberPosition(app.player, st.isPlaying, song.id, 500)
    Surface(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp).pointerInput(Unit) {
        var dx = 0f
        detectHorizontalDragGestures({ dx = 0f }, { if (dx < -120) app.player.connection.next() else if (dx > 120) app.player.connection.previous() }) { _, d -> dx += d }
    }, RoundedCornerShape(16.dp), MaterialTheme.colorScheme.surfaceContainerHigh, MaterialTheme.colorScheme.onSurface) {
        Column(Modifier.clickable { app.showPlayer(true) }) {
            Row(Modifier.padding(start = 8.dp, top = 8.dp, bottom = 6.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Cover(song.cover(), 44.dp)
                Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                    Text(song.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(song.artist.ifBlank { s(R.string.unknown_artist) }, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                }
                IconButton({ app.player.connection.toggle() }) { Icon(if (st.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, s(if (st.isPlaying) R.string.pause else R.string.play), Modifier.size(30.dp), tint = MaterialTheme.colorScheme.primary) }
                IconButton({ app.player.connection.next() }) { Icon(Icons.Rounded.SkipNext, s(R.string.next)) }
            }
            LinearProgressIndicator({ if (song.durationMs > 0) (pos.toFloat() / song.durationMs).coerceIn(0f, 1f) else 0f }, Modifier.fillMaxWidth().height(2.dp), trackColor = Color.Transparent, drawStopIndicator = {})
        }
    }
}

@Composable
private fun coverColor(song: Song): Color {
    val context = LocalContext.current
    val fallback = MaterialTheme.colorScheme.surfaceContainerHigh
    val c by produceState(fallback, song.id, song.coverPath, song.dateModified) {
        value = withContext(Dispatchers.Default) {
            val r = SingletonImageLoader.get(context).execute(ImageRequest.Builder(context).data(song.cover()).size(128).allowHardware(false).build())
            (r as? SuccessResult)?.image?.toBitmap()?.let { b -> Palette.from(b).generate().let { p -> p.vibrantSwatch ?: p.dominantSwatch }?.rgb?.let(::Color) } ?: fallback
        }
    }
    return animateColorAsState(c, tween(600), label = "cover").value
}

@Composable
fun NowPlaying(app: App) {
    val song = app.playing ?: return
    val vm = app.player
    val st by vm.state.collectAsState()
    val sleep by vm.sleep.collectAsState()
    var sheet by remember { mutableStateOf("") }
    val pos = rememberPosition(vm, st.isPlaying, song.id)
    var drag by remember { mutableStateOf<Float?>(null) }
    val bg = MaterialTheme.colorScheme.background
    val tint = coverColor(song)
    BackHandler { app.showPlayer(false) }
    val duration = if (st.durationMs > 0) st.durationMs else song.durationMs
    // Màn hình này nằm ngoài Scaffold nên phải tự đặt màu chữ và biểu tượng.
    CompositionLocalProvider(LocalContentColor provides MaterialTheme.colorScheme.onBackground) { Box(Modifier.fillMaxSize().background(bg).background(Brush.verticalGradient(0f to tint.copy(alpha = 0.55f), 0.55f to tint.copy(alpha = 0.12f), 1f to bg)).pointerInput(Unit) {
        var dy = 0f
        detectVerticalDragGestures({ dy = 0f }, { if (dy > 220) app.showPlayer(false) }) { _, d -> dy += d }
    }) {
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton({ app.showPlayer(false) }) { Icon(Icons.Rounded.KeyboardArrowDown, s(R.string.back), Modifier.size(32.dp)) }
                Text(s(R.string.now_playing), Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center)
                IconButton({ app.edit(song) }) { Icon(Icons.Rounded.Edit, s(R.string.edit_info)) }
            }
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                Cover(song.cover(), null, Modifier.padding(vertical = 8.dp).aspectRatio(1f).shadow(24.dp, RoundedCornerShape(24.dp)), RoundedCornerShape(24.dp), 96.dp)
            }
            Row(Modifier.fillMaxWidth().padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(song.title, style = MaterialTheme.typography.headlineSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(song.artist.ifBlank { s(R.string.unknown_artist) }, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                IconButton({ app.library.favorite(listOf(song), !song.favorite) }) { Icon(if (song.favorite) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder, s(if (song.favorite) R.string.unfavorite else R.string.favorite), Modifier.size(28.dp), tint = if (song.favorite) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface) }
            }
            Waves(vm.levels, st.isPlaying, Modifier.fillMaxWidth().height(44.dp).padding(top = 10.dp))
            Slider(drag ?: if (duration > 0) (pos.toFloat() / duration).coerceIn(0f, 1f) else 0f, { drag = it }, Modifier.fillMaxWidth(), onValueChangeFinished = { drag?.let { vm.connection.seek((it * duration).toLong()) }; drag = null },
                colors = SliderDefaults.colors(inactiveTrackColor = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.18f)))
            Row(Modifier.fillMaxWidth()) {
                Text(time(drag?.let { (it * duration).toLong() } ?: pos), style = MaterialTheme.typography.labelMedium)
                Text(LibraryRepository.qualityLine(song), Modifier.weight(1f), style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(time(duration), style = MaterialTheme.typography.labelMedium)
            }
            Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                val on = MaterialTheme.colorScheme.primary; val off = MaterialTheme.colorScheme.onSurfaceVariant
                IconButton({ vm.connection.toggleShuffle() }) { Icon(Icons.Rounded.Shuffle, s(R.string.shuffle), tint = if (st.shuffle) on else off) }
                IconButton({ vm.connection.previous() }, Modifier.size(56.dp)) { Icon(Icons.Rounded.SkipPrevious, s(R.string.previous), Modifier.size(38.dp)) }
                Box(Modifier.size(76.dp).clip(CircleShape).background(on).clickable { vm.connection.toggle() }, contentAlignment = Alignment.Center) {
                    if (st.buffering) CircularProgressIndicator(Modifier.size(34.dp), color = MaterialTheme.colorScheme.onPrimary)
                    else Icon(if (st.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, s(if (st.isPlaying) R.string.pause else R.string.play), Modifier.size(44.dp), tint = MaterialTheme.colorScheme.onPrimary)
                }
                IconButton({ vm.connection.next() }, Modifier.size(56.dp)) { Icon(Icons.Rounded.SkipNext, s(R.string.next), Modifier.size(38.dp)) }
                IconButton({ vm.connection.cycleRepeat() }) { Icon(if (st.repeat == Player.REPEAT_MODE_ONE) Icons.Rounded.RepeatOne else Icons.Rounded.Repeat, s(when (st.repeat) { Player.REPEAT_MODE_ONE -> R.string.repeat_one; Player.REPEAT_MODE_ALL -> R.string.repeat_all; else -> R.string.repeat_off }), tint = if (st.repeat != Player.REPEAT_MODE_OFF) on else off) }
            }
            Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), Arrangement.SpaceBetween) {
                Tool(Icons.Rounded.Equalizer, s(R.string.equalizer)) { app.showPlayer(false); app.nav.navigate("eq") { launchSingleTop = true } }
                Tool(Icons.Rounded.Bedtime, s(R.string.sleep_timer), sleep.active) { sheet = "sleep" }
                Tool(Icons.Rounded.Lyrics, s(R.string.lyrics)) { sheet = "lyrics" }
                Tool(Icons.AutoMirrored.Rounded.QueueMusic, s(R.string.queue)) { sheet = "queue" }
            }
        }
    } }
    when (sheet) {
        "sleep" -> SleepSheet(vm) { sheet = "" }
        "lyrics" -> LyricsSheet(vm, song, st.isPlaying) { sheet = "" }
        "queue" -> QueueSheet(app, st.queue, st.index, st.shuffle) { sheet = "" }
    }
}

@Composable
private fun Tool(icon: ImageVector, label: String, on: Boolean = false, onClick: () -> Unit) = Column(Modifier.clip(RoundedCornerShape(12.dp)).clickable(onClick = onClick).padding(horizontal = 8.dp, vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    val c = if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Icon(icon, null, tint = c); Text(label, style = MaterialTheme.typography.labelSmall, color = c, maxLines = 1)
}

/** Sóng âm vẽ từ phổ tần thật của bài đang phát. */
@Composable
private fun Waves(levels: Levels, playing: Boolean, modifier: Modifier) {
    val color = MaterialTheme.colorScheme.primary
    val shown = remember { FloatArray(Levels.BARS) }
    var frame by remember { mutableLongStateOf(0L) }
    DisposableEffect(Unit) { levels.watchers.incrementAndGet(); onDispose { levels.watchers.decrementAndGet() } }
    LaunchedEffect(playing) {
        var rest = 0
        while (playing || rest++ < 60) withInfiniteAnimationFrameNanos { t ->
            val b = levels.bars
            for (i in shown.indices) { val v = if (playing) b[i] else 0f; shown[i] += (v - shown[i]) * if (v > shown[i]) 0.45f else 0.12f }
            frame = t
        }
    }
    Canvas(modifier) {
        frame // đọc trạng thái để vẽ lại theo khung hình
        val n = shown.size; val step = size.width / n; val w = step * 0.55f
        for (i in 0 until n) { val h = (size.height * shown[i]).coerceAtLeast(w); drawRoundRect(color.copy(alpha = 0.35f + 0.65f * shown[i]), Offset(i * step + (step - w) / 2, (size.height - h) / 2), Size(w, h), CornerRadius(w / 2)) }
    }
}

@Composable
private fun SleepSheet(vm: PlayerViewModel, onDismiss: () -> Unit) = Sheet(onDismiss) {
    val st by vm.sleep.collectAsState()
    Text(s(R.string.sleep_timer), Modifier.padding(horizontal = 24.dp, vertical = 8.dp), style = MaterialTheme.typography.titleLarge)
    if (st.endAt > 0) {
        val left by produceState(0L, st.endAt) { while (true) { value = st.endAt - android.os.SystemClock.elapsedRealtime(); delay(1000) } }
        Text(s(R.string.sleep_left, time(left)), Modifier.padding(horizontal = 24.dp), color = MaterialTheme.colorScheme.primary)
    }
    listOf(15, 30, 45, 60, 90).forEach { m -> MenuRow(Icons.Rounded.Bedtime, s(R.string.n_minutes, m)) { vm.sleepMinutes(m); onDismiss() } }
    MenuRow(Icons.Rounded.SkipNext, s(R.string.end_of_track), if (st.endOfTrack) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface) { vm.sleepEndOfTrack(); onDismiss() }
    if (st.active) MenuRow(Icons.Rounded.Close, s(R.string.sleep_cancel), MaterialTheme.colorScheme.error) { vm.sleepCancel(); onDismiss() }
}

@Composable
private fun FullSheet(onDismiss: () -> Unit, content: @Composable () -> Unit) =
    ModalBottomSheet(onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.surfaceContainer) { Column(Modifier.fillMaxHeight(0.92f)) { content() } }

@Composable
private fun LyricsSheet(vm: PlayerViewModel, song: Song, playing: Boolean, onDismiss: () -> Unit) = FullSheet(onDismiss) {
    var editing by remember { mutableStateOf(false) }
    val import = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let { u -> vm.importLyrics(song, u) } }
    LaunchedEffect(song.id) { vm.loadLyrics(song) }
    val lyrics = remember(song.id, song.lyrics) { vm.parseLyrics(song) }
    val pos = rememberPosition(vm, playing, song.id, 150)
    val list = rememberLazyListState()
    val cur = lyrics?.indexAt(pos) ?: -1
    LaunchedEffect(cur) { if (cur >= 0 && !list.isScrollInProgress) list.animateScrollToItem((cur - 3).coerceAtLeast(0)) }
    Row(Modifier.padding(horizontal = 24.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(song.title, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        IconButton({ import.launch(arrayOf("*/*")) }) { Icon(Icons.Rounded.FileOpen, s(R.string.lyrics_import)) }
        IconButton({ editing = true }) { Icon(Icons.Rounded.Edit, s(R.string.lyrics_edit)) }
        if (lyrics != null) IconButton({ vm.setLyrics(song, null) }) { Icon(Icons.Rounded.Delete, s(R.string.lyrics_delete)) }
    }
    if (lyrics == null) Column(Modifier.fillMaxWidth().padding(36.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(s(R.string.lyrics_empty), textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant); Spacer(Modifier.height(16.dp))
        FilledTonalButton({ import.launch(arrayOf("*/*")) }) { Text(s(R.string.lyrics_import)) }
    } else LazyColumn(Modifier.fillMaxSize().padding(horizontal = 24.dp), list) {
        itemsIndexed(lyrics.lines) { i, l ->
            Text(l.text.ifEmpty { " " }, Modifier.fillMaxWidth().clickable(lyrics.synced) { vm.connection.seek(l.timeMs) }.padding(vertical = 8.dp),
                style = if (lyrics.synced) MaterialTheme.typography.titleLarge else MaterialTheme.typography.bodyLarge, color = if (i == cur) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface.copy(alpha = if (lyrics.synced) 0.55f else 1f))
        }
    }
    if (editing) TextPrompt(s(R.string.lyrics_edit), song.lyrics.orEmpty(), s(R.string.save), { editing = false }, singleLine = false) { vm.setLyrics(song, it) }
}

@Composable
private fun QueueSheet(app: App, queue: List<QueueEntry>, current: Int, shuffle: Boolean, onDismiss: () -> Unit) = FullSheet(onDismiss) {
    val byId = remember(app.songs) { app.songs.associateBy { it.id } }
    val con = app.player.connection
    // Mỗi dòng có khóa riêng để cùng một bài xuất hiện nhiều lần vẫn kéo thả đúng.
    data class Row(val key: Int, val entry: QueueEntry)
    val rows = remember(queue) { mutableStateListOf<Row>().apply { addAll(queue.mapIndexed { i, e -> Row(i, e) }) } }
    val start = remember(Unit) { (queue.indexOfFirst { it.index == current } - 1).coerceAtLeast(0) }
    val list = rememberLazyListState(start)
    var dragFrom by remember { mutableStateOf<Int?>(null) }
    val state = rememberReorderableLazyListState(list) { from, to -> rows.add(to.index, rows.removeAt(from.index)) }
    Text(s(R.string.queue) + " (${queue.size})", Modifier.padding(horizontal = 24.dp), style = MaterialTheme.typography.titleLarge)
    if (shuffle) Text(s(R.string.queue_shuffle_note), Modifier.padding(horizontal = 24.dp, vertical = 4.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    LazyColumn(Modifier.fillMaxSize(), list) {
        itemsIndexed(rows, key = { _, r -> r.key }) { i, r ->
            val song = byId[r.entry.songId] ?: return@itemsIndexed
            ReorderableItem(state, r.key) { dragging ->
                SongRow(song, r.entry.index == current, selected = dragging, onClick = { con.jump(r.entry.index) }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton({ con.remove(r.entry.index) }) { Icon(Icons.Rounded.Close, s(R.string.remove_from_queue), Modifier.size(20.dp)) }
                        if (!shuffle) Icon(Icons.Rounded.DragHandle, s(R.string.reorder), Modifier.draggableHandle(onDragStarted = { dragFrom = i }, onDragStopped = {
                            val from = dragFrom; val to = rows.indexOfFirst { it.key == r.key }
                            if (from != null && to >= 0 && from != to) con.move(from, to); dragFrom = null
                        }).padding(12.dp))
                    }
                }
            }
        }
    }
}
