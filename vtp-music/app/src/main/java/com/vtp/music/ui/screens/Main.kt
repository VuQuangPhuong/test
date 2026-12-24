package com.vtp.music.ui.screens

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.AudioFile
import androidx.compose.material.icons.rounded.BookmarkAdd
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.DownloadDone
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.LibraryMusic
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.automirrored.rounded.TrendingUp
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import com.vtp.music.R
import com.vtp.music.data.Song
import com.vtp.music.data.Task
import com.vtp.music.data.TaskError
import com.vtp.music.data.TaskStatus
import com.vtp.music.data.TaskStatus.*
import com.vtp.music.domain.Denial
import com.vtp.music.domain.Names
import com.vtp.music.domain.OutputFormat
import com.vtp.music.domain.SourceInfo
import com.vtp.music.download.Live
import com.vtp.music.ui.Analysis
import com.vtp.music.ui.App
import com.vtp.music.ui.CardBox
import com.vtp.music.ui.Confirm
import com.vtp.music.ui.Cover
import com.vtp.music.ui.EmptyState
import com.vtp.music.ui.MoreButton
import com.vtp.music.ui.ScreenHeader
import com.vtp.music.ui.SectionTitle
import com.vtp.music.ui.SongRow
import com.vtp.music.ui.TextPrompt
import com.vtp.music.ui.VtpLogo
import com.vtp.music.ui.animated
import com.vtp.music.ui.bytes
import com.vtp.music.ui.cover
import com.vtp.music.ui.s
import com.vtp.music.ui.time

val MEDIA_TYPES = arrayOf("audio/*", "video/*", "application/ogg")

// ---------------- Trang chủ ----------------

@Composable
fun HomeScreen(app: App) {
    val songs = app.songs
    val fresh = remember(songs) { songs.sortedByDescending { it.dateAdded }.take(12) }
    val recent = remember(songs) { songs.filter { it.lastPlayed > 0 }.sortedByDescending { it.lastPlayed }.take(8) }
    val tasks by app.add.tasks.collectAsState()
    val active = tasks.count { it.status !in setOf(COMPLETED, WAITING_SOURCE, FAILED, PAUSED) }
    var menu by remember { mutableStateOf<Song?>(null) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item { Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 14.dp)) { VtpLogo() } }
        item { LinkBar(app, Modifier.padding(horizontal = 20.dp)) { app.openTab("add") } }
        if (active > 0) item {
            Row(Modifier.padding(horizontal = 20.dp, vertical = 10.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).clickable { app.openTab("add") }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp); Spacer(Modifier.width(12.dp)); Text(s(R.string.active_tasks, active), style = MaterialTheme.typography.titleSmall)
            }
        }
        app.playing?.let { p ->
            item { SectionTitle(s(R.string.now_playing)) }
            item {
                val st by app.player.state.collectAsState()
                Row(Modifier.padding(horizontal = 20.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).clickable { app.showPlayer(true) }, verticalAlignment = Alignment.CenterVertically) {
                    Cover(p.cover(), 88.dp, shape = RoundedCornerShape(16.dp), icon = 36.dp)
                    Column(Modifier.weight(1f).padding(horizontal = 16.dp)) {
                        Text(p.title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Text(p.artist.ifBlank { s(R.string.unknown_artist) }, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                    }
                    IconButton({ app.player.connection.toggle() }, Modifier.size(56.dp)) { Icon(if (st.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, s(if (st.isPlaying) R.string.pause else R.string.play), Modifier.size(36.dp), tint = MaterialTheme.colorScheme.primary) }
                }
            }
        }
        if (songs.isEmpty() && app.libraryLoaded) item {
            EmptyState(Icons.Rounded.LibraryMusic, s(R.string.home_empty), s(R.string.home_empty_body)) { FilledTonalButton({ app.requestScan() }) { Text(s(R.string.scan_device)) } }
        }
        if (fresh.isNotEmpty()) {
            item { SectionTitle(s(R.string.recent_added), s(R.string.see_all)) { app.openList("new") } }
            item { CoverRow(app, fresh) }
        }
        if (app.playlists.isNotEmpty()) {
            item { SectionTitle(s(R.string.my_playlists), s(R.string.see_all)) { app.nav.navigate("playlists") } }
            item {
                LazyRow(contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    items(app.playlists, key = { it.playlist.id }) { p ->
                        Column(Modifier.width(132.dp).clip(RoundedCornerShape(topStart = 14.dp, topEnd = 14.dp)).clickable { app.nav.navigate("playlist/${p.playlist.id}") }) {
                            Cover(p.songs.firstOrNull()?.cover(), 132.dp, shape = RoundedCornerShape(14.dp), icon = 40.dp)
                            Text(p.playlist.name, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(s(R.string.n_songs, p.songs.size), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
        if (recent.isNotEmpty()) {
            item { SectionTitle(s(R.string.recently_played), s(R.string.see_all)) { app.openList("recent") } }
            itemsIndexed(recent, key = { _, x -> x.id }) { i, x -> SongRow(x, x.id == app.playing?.id, onClick = { app.player.connection.play(recent, i) }) { MoreButton { menu = x } } }
        }
    }
    menu?.let { app.SongMenu(it, null) { menu = null } }
}

@Composable
private fun CoverRow(app: App, songs: List<Song>) {
    val list = androidx.compose.foundation.lazy.rememberLazyListState()
    // Bài vừa thêm phải hiện ngay ở đầu hàng.
    androidx.compose.runtime.LaunchedEffect(songs.first().id) { list.scrollToItem(0) }
    LazyRow(state = list, contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
    itemsIndexed(songs, key = { _, x -> x.id }) { i, x ->
        Column(Modifier.width(132.dp).clip(RoundedCornerShape(topStart = 14.dp, topEnd = 14.dp)).clickable { app.player.connection.play(songs, i) }) {
            Cover(x.cover(), 132.dp, shape = RoundedCornerShape(14.dp), icon = 40.dp)
            Text(x.title, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(x.artist.ifBlank { s(R.string.unknown_artist) }, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
}

/** Thanh nhập đường dẫn. Clipboard chỉ được đọc khi người dùng bấm "Dán liên kết". */
@Composable
fun LinkBar(app: App, modifier: Modifier = Modifier, onAction: () -> Unit = {}) {
    val link by app.add.link.collectAsState()
    val context = LocalContext.current
    val focus = LocalFocusManager.current
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        OutlinedTextField(link, app.add::setLink, Modifier.fillMaxWidth(), singleLine = true, shape = RoundedCornerShape(16.dp),
            placeholder = { Text(s(R.string.link_hint), maxLines = 1, overflow = TextOverflow.Ellipsis) }, leadingIcon = { Icon(Icons.Rounded.Link, null) },
            trailingIcon = { if (link.isNotEmpty()) IconButton({ app.add.clear() }) { Icon(Icons.Rounded.Close, s(R.string.clear_link)) } },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go), keyboardActions = KeyboardActions(onGo = { focus.clearFocus(); app.add.analyze(); onAction() }))
        val paste: @Composable (Modifier) -> Unit = { m ->
            FilledTonalButton({
                val clip = context.getSystemService(ClipboardManager::class.java).primaryClip
                app.add.paste(clip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(context)?.toString()); onAction()
            }, m, contentPadding = PaddingValues(horizontal = 8.dp)) { Icon(Icons.Rounded.ContentPaste, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text(s(R.string.paste_link), maxLines = 1) }
        }
        val get: @Composable (Modifier) -> Unit = { m ->
            Button({ focus.clearFocus(); app.add.download(); onAction() }, m, enabled = link.isNotBlank(), contentPadding = PaddingValues(horizontal = 8.dp)) { Icon(Icons.Rounded.Download, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text(s(R.string.download_audio), maxLines = 1) }
        }
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
            paste(Modifier.weight(1f))
            if (link.isNotBlank()) FilledTonalButton({ focus.clearFocus(); app.add.analyze(); onAction() }, Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 8.dp)) { Icon(Icons.Rounded.Search, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text(s(R.string.analyze), maxLines = 1) }
            else get(Modifier.weight(1f))
        }
        if (link.isNotBlank()) get(Modifier.fillMaxWidth())
    }
}

// ---------------- Tìm kiếm ----------------

@Composable
fun SearchScreen(app: App) {
    var q by rememberSaveable { mutableStateOf("") }
    var menu by remember { mutableStateOf<Song?>(null) }
    val found = remember(q, app.songs) { if (q.isBlank()) emptyList() else app.songs.filter { Names.matches("${it.title} ${it.artist} ${it.album} ${it.fileName}", q) }.sortedBy { !Names.fold(it.title).startsWith(Names.fold(q.trim())) } }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader(s(R.string.tab_search))
        OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth().padding(horizontal = 20.dp), singleLine = true, shape = RoundedCornerShape(16.dp), placeholder = { Text(s(R.string.search_hint)) },
            leadingIcon = { Icon(Icons.Rounded.Search, null) }, trailingIcon = { if (q.isNotEmpty()) IconButton({ q = "" }) { Icon(Icons.Rounded.Close, s(R.string.clear)) } }, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search))
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(vertical = 8.dp)) {
            if (q.isNotBlank() && found.isEmpty()) item { EmptyState(Icons.Rounded.Search, s(R.string.no_results), s(R.string.no_results_body, q)) }
            if (q.isBlank()) item { Text(s(R.string.search_tip), Modifier.padding(20.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            itemsIndexed(found, key = { _, x -> x.id }) { i, x -> SongRow(x, x.id == app.playing?.id, onClick = { app.player.connection.play(found, i) }) { MoreButton { menu = x } } }
        }
    }
    menu?.let { app.SongMenu(it, null) { menu = null } }
}

// ---------------- Thêm nhạc ----------------

@Composable
fun AddScreen(app: App) {
    val analysis by app.add.analysis.collectAsState()
    val tasks by app.add.tasks.collectAsState()
    val live by app.add.live.collectAsState()
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { app.add.receiveFiles(it, false) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item { ScreenHeader(s(R.string.tab_add)) }
        item { LinkBar(app, Modifier.padding(horizontal = 20.dp)) }
        item { FormatPicker(app, Modifier.padding(start = 20.dp, end = 20.dp, top = 12.dp)) }
        item { Box(Modifier.padding(horizontal = 20.dp, vertical = 12.dp)) { AnalysisCard(app, analysis) } }
        item {
            FlowRow(Modifier.padding(horizontal = 20.dp), Arrangement.spacedBy(10.dp)) {
                OutlinedButton({ pick.launch(MEDIA_TYPES) }) { Icon(Icons.Rounded.AudioFile, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text(s(R.string.pick_files)) }
                OutlinedButton({ app.requestScan() }) { Icon(Icons.Rounded.Refresh, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text(s(R.string.scan_device)) }
            }
        }
        val open = tasks.filter { it.status != COMPLETED && it.status != WAITING_SOURCE }
        val waiting = tasks.filter { it.status == WAITING_SOURCE }
        val done = tasks.filter { it.status == COMPLETED }
        if (tasks.isEmpty()) item { EmptyState(Icons.Rounded.Download, s(R.string.no_tasks), s(R.string.no_tasks_body)) }
        if (open.isNotEmpty()) { item { SectionTitle(s(R.string.queue_title)) }; items(open, key = { it.id }) { TaskRow(app, it, live[it.id]) } }
        if (waiting.isNotEmpty()) { item { SectionTitle(s(R.string.saved_links)) }; items(waiting, key = { it.id }) { TaskRow(app, it, null) } }
        if (done.isNotEmpty()) { item { SectionTitle(s(R.string.finished), s(R.string.clear_history)) { app.add.clearHistory() } }; items(done, key = { it.id }) { TaskRow(app, it, null) } }
    }
}

@Composable
fun SavedLinksScreen(app: App, onBack: () -> Unit) {
    val tasks by app.add.tasks.collectAsState()
    val links = tasks.filter { it.sourceUrl.isNotEmpty() && it.status == WAITING_SOURCE }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader(s(R.string.saved_links), onBack)
        LazyColumn(Modifier.fillMaxSize()) {
            if (links.isEmpty()) item { EmptyState(Icons.Rounded.Link, s(R.string.no_links), s(R.string.no_links_body)) }
            items(links, key = { it.id }) { TaskRow(app, it, null) }
        }
    }
}

@Composable
fun FormatPicker(app: App, modifier: Modifier = Modifier) = Column(modifier) {
    val cur = app.prefs.format
    Text(s(R.string.output_format), style = MaterialTheme.typography.titleSmall)
    val list = androidx.compose.foundation.lazy.rememberLazyListState((cur.ordinal - 1).coerceAtLeast(0))
    LazyRow(state = list, horizontalArrangement = Arrangement.spacedBy(8.dp)) { items(OutputFormat.entries) { f -> FilterChip(f == cur, { app.settings.format(f) }, { Text(if (f == OutputFormat.ORIGINAL) s(R.string.format_original) else f.label) }) } }
    Text(s(if (cur == OutputFormat.ORIGINAL) R.string.format_original_note else R.string.format_note), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

fun openUrl(context: Context, url: String) { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri())) } }

@Composable
private fun AnalysisCard(app: App, a: Analysis) = when (a) {
    Analysis.Idle -> Unit
    Analysis.Loading -> CardBox { Row(verticalAlignment = Alignment.CenterVertically) { CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp); Spacer(Modifier.width(12.dp)); Text(s(R.string.status_ANALYZING)) } }
    Analysis.Offline -> CardBox { Text(s(R.string.offline_title), style = MaterialTheme.typography.titleMedium); Text(s(R.string.offline_body), style = MaterialTheme.typography.bodyMedium) }
    is Analysis.Failed -> CardBox {
        Text(s(R.string.analyze_failed), style = MaterialTheme.typography.titleMedium); Text(a.message, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        FilledTonalButton({ app.add.analyze() }) { Text(s(R.string.retry)) }
    }
    is Analysis.Ready -> InfoCard(app, a.info)
}

@Composable
private fun InfoCard(app: App, i: SourceInfo) = CardBox {
    val context = LocalContext.current
    val attach = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let { u -> app.add.attachTo(i, u) } }
    val t = i.tracks.singleOrNull()
    Row {
        Cover(i.thumbnailUrl, 84.dp, shape = RoundedCornerShape(14.dp), icon = 32.dp)
        Column(Modifier.padding(start = 14.dp)) {
            Text(i.title ?: t?.fileName ?: s(R.string.unknown_title), style = MaterialTheme.typography.titleMedium, maxLines = 3, overflow = TextOverflow.Ellipsis)
            Text(s(R.string.f_artist, i.artist ?: s(R.string.unknown)), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    val f = app.prefs.format
    val rows = buildList {
        i.channel?.let { add(R.string.i_channel to it) }
        if (i.tracks.size > 1) add(R.string.i_tracks to i.tracks.size.toString())
        if (t != null) {
            if (t.durationMs > 0) add(R.string.i_duration to time(t.durationMs))
            add(R.string.i_format to (t.mimeType ?: t.fileName.substringAfterLast('.').uppercase()))
            if (t.sizeBytes > 0) add(R.string.i_size to bytes(t.sizeBytes))
            f.estimateBytes(t.durationMs, t.sizeBytes).takeIf { it > 0 }?.let { add(R.string.i_out_size to "≈ ${bytes(it)}") }
            if (t.bitrate > 0) add(R.string.i_quality to "${t.bitrate / 1000} kbps → " + if (f.kbps > 0) "${f.kbps} kbps" else f.label)
        }
        i.videoId?.let { add(R.string.i_video_id to it) }
        add(R.string.i_source to com.vtp.music.domain.Links.decode(i.sourceUrl))
    }
    rows.forEach { (k, v) -> Row { Text(s(k), Modifier.width(116.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant); Text(v, style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis) } }
    if (t != null && f.kbps * 1000 > t.bitrate && t.bitrate > 0) Text(s(R.string.upscale_note), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    val d = i.denial
    if (d != null) {
        Text(s(when (d) { Denial.YOUTUBE_NO_LICENSED_DOWNLOAD -> R.string.err_YOUTUBE_NO_LICENSED_DOWNLOAD; Denial.NOT_MEDIA -> R.string.err_NOT_MEDIA; Denial.ACCESS_RESTRICTED -> R.string.err_ACCESS_RESTRICTED; Denial.NOT_FOUND -> R.string.err_NOT_FOUND }), style = MaterialTheme.typography.bodyMedium)
        Button({ attach.launch(MEDIA_TYPES) }, Modifier.fillMaxWidth()) { Icon(Icons.Rounded.AttachFile, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text(s(R.string.attach_my_file)) }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilledTonalButton({ app.add.saveLink(i) }) { Icon(Icons.Rounded.BookmarkAdd, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text(s(R.string.save_link)) }
            OutlinedButton({ openUrl(context, i.sourceUrl) }) { Icon(Icons.AutoMirrored.Rounded.OpenInNew, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text(s(R.string.open_source)) }
        }
    } else if (i.tracks.size > 1) {
        Button({ app.add.submitAll(i) }, Modifier.fillMaxWidth()) { Text(s(R.string.download_all, i.tracks.size)) }
        i.tracks.forEach { x ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(x.title ?: x.fileName, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(listOfNotNull(x.fileName.substringAfterLast('.').uppercase(), time(x.durationMs).takeIf { _ -> x.durationMs > 0 }, bytes(x.sizeBytes).takeIf { _ -> x.sizeBytes > 0 }).joinToString("  •  "), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                IconButton({ app.add.submit(i.sourceUrl, i, x) }) { Icon(Icons.Rounded.Download, s(R.string.download_audio), tint = MaterialTheme.colorScheme.primary) }
            }
        }
    } else Button({ app.add.download() }, Modifier.fillMaxWidth()) { Icon(Icons.Rounded.Download, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text(s(R.string.download_audio)) }
}

@Composable
fun statusText(x: TaskStatus) = s(when (x) {
    ANALYZING -> R.string.status_ANALYZING; WAITING_NETWORK -> R.string.status_WAITING_NETWORK; WAITING_SOURCE -> R.string.status_WAITING_SOURCE; QUEUED -> R.string.status_QUEUED
    DOWNLOADING -> R.string.status_DOWNLOADING; PAUSED -> R.string.status_PAUSED; WAITING_CONVERT -> R.string.status_WAITING_CONVERT; CONVERTING -> R.string.status_CONVERTING
    TAGGING -> R.string.status_TAGGING; COMPLETED -> R.string.status_COMPLETED; FAILED -> R.string.status_FAILED
})

@Composable
private fun errorText(e: TaskError) = s(when (e) {
    TaskError.NETWORK -> R.string.err_NETWORK; TaskError.HTTP -> R.string.err_HTTP; TaskError.NO_SPACE -> R.string.err_NO_SPACE; TaskError.NOT_AUDIO -> R.string.err_NOT_AUDIO; TaskError.CORRUPT -> R.string.err_CORRUPT
    TaskError.UNSUPPORTED -> R.string.err_UNSUPPORTED; TaskError.ENCODER -> R.string.err_ENCODER; TaskError.STORAGE -> R.string.err_STORAGE; TaskError.FILE_GONE -> R.string.err_FILE_GONE
    TaskError.YOUTUBE_NO_LICENSED_DOWNLOAD -> R.string.err_YOUTUBE_SHORT; TaskError.NOT_MEDIA -> R.string.err_NOT_MEDIA; TaskError.ACCESS_RESTRICTED -> R.string.err_ACCESS_RESTRICTED; TaskError.NOT_FOUND -> R.string.err_NOT_FOUND; TaskError.UNKNOWN -> R.string.err_UNKNOWN
})

@Composable
private fun TaskRow(app: App, t: Task, live: Live?) {
    val c = MaterialTheme.colorScheme
    val context = LocalContext.current
    var renaming by remember { mutableStateOf(false) }
    var canceling by remember { mutableStateOf(false) }
    val attach = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let { u -> app.add.attach(t.id, u) } }
    val song = t.resultSongId?.let { id -> app.songs.firstOrNull { it.id == id } }
    Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Cover(song?.cover() ?: t.thumbnailUrl, 48.dp)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Text(t.displayTitle, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                val status = if (t.duplicate && t.status == COMPLETED) s(R.string.status_duplicate) else statusText(t.status)
                Text(status + (if (t.status == CONVERTING) " ${t.format.label}" else "") + (live?.fraction?.let { " ${(it * 100).toInt()}%" } ?: ""), style = MaterialTheme.typography.labelMedium, color = if (t.status == FAILED) c.error else if (t.status == COMPLETED) c.primary else c.onSurfaceVariant)
            }
            when (t.status) {
                DOWNLOADING, QUEUED, ANALYZING, WAITING_NETWORK -> if (t.sourceUrl.isNotEmpty()) IconButton({ app.add.pause(t.id) }) { Icon(Icons.Rounded.Pause, s(R.string.pause)) }
                PAUSED -> IconButton({ app.add.resume(t.id) }) { Icon(Icons.Rounded.PlayArrow, s(R.string.resume), tint = c.primary) }
                FAILED -> IconButton({ app.add.resume(t.id) }) { Icon(Icons.Rounded.Refresh, s(R.string.retry), tint = c.primary) }
                COMPLETED -> if (song != null) IconButton({ app.player.connection.play(listOf(song)) }) { Icon(Icons.Rounded.PlayArrow, s(R.string.play), tint = c.primary) }
                else -> Unit
            }
            IconButton({ if (t.status == COMPLETED) app.add.cancel(t.id) else canceling = true }) { Icon(Icons.Rounded.Close, s(if (t.status == COMPLETED) R.string.remove_from_list else R.string.cancel_task)) }
        }
        if (t.status in setOf(DOWNLOADING, CONVERTING, TAGGING, ANALYZING)) {
            val f = live?.fraction
            if (f != null) LinearProgressIndicator({ f }, Modifier.fillMaxWidth().padding(top = 8.dp)) else LinearProgressIndicator(Modifier.fillMaxWidth().padding(top = 8.dp))
        } else if (t.status == PAUSED && t.total > 0) LinearProgressIndicator({ t.downloaded.toFloat() / t.total }, Modifier.fillMaxWidth().padding(top = 8.dp), color = c.outline)
        if (t.status == DOWNLOADING && live != null) Text(buildList {
            add(bytes(live.done) + if (live.total > 0) " / ${bytes(live.total)}" else "")
            if (live.bytesPerSec > 0) add("${bytes(live.bytesPerSec)}/s")
            live.etaSec?.let { add(s(R.string.time_left, time(it * 1000))) }
        }.joinToString("  •  "), Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
        if (t.status == COMPLETED && song != null) Text((if (t.sourceBitrate > 0) s(R.string.bitrate_from_to, (t.sourceBitrate + 500) / 1000, com.vtp.music.data.LibraryRepository.qualityLine(song)) else com.vtp.music.data.LibraryRepository.qualityLine(song)) + "\n${song.folder}/${song.fileName}", Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
        if ((t.status == FAILED || t.status == WAITING_SOURCE) && t.error != null) Text(errorText(t.error), Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
        if (t.status == WAITING_SOURCE || t.status == FAILED || t.status == PAUSED || t.status == QUEUED || t.status == WAITING_NETWORK) FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (t.status == WAITING_SOURCE || t.status == FAILED) TextButton({ attach.launch(MEDIA_TYPES) }) { Text(s(R.string.attach_my_file)) }
            TextButton({ renaming = true }) { Text(s(R.string.rename)) }
            if (t.sourceUrl.isNotEmpty()) TextButton({ openUrl(context, t.sourceUrl) }) { Text(s(R.string.open_source)) }
        }
    }
    if (renaming) TextPrompt(s(R.string.rename), t.displayTitle, s(R.string.save), { renaming = false }) { app.add.rename(t.id, it) }
    if (canceling) Confirm(s(R.string.cancel_task), s(R.string.cancel_task_body), s(R.string.cancel_task), { canceling = false }) { app.add.cancel(t.id) }
}

// ---------------- Thư viện ----------------

@Composable
fun LibraryScreen(app: App) {
    val songs = app.songs
    val tasks by app.add.tasks.collectAsState()
    val rows = listOf(
        Triple(Icons.Rounded.LibraryMusic, R.string.all_songs, songs.size) to { app.openList("all") },
        Triple(Icons.Rounded.DownloadDone, R.string.recent_added, songs.count { it.downloaded }) to { app.openList("new") },
        Triple(Icons.Rounded.Favorite, R.string.favorites, songs.count { it.favorite }) to { app.openList("fav") },
        Triple(Icons.Rounded.History, R.string.recently_played, songs.count { it.lastPlayed > 0 }) to { app.openList("recent") },
        Triple(Icons.AutoMirrored.Rounded.TrendingUp, R.string.most_played, songs.count { it.playCount > 0 }) to { app.openList("top") },
        Triple(Icons.Rounded.Person, R.string.artists, songs.map { it.artist }.distinct().size) to { app.nav.navigate("groups/artist") },
        Triple(Icons.Rounded.Album, R.string.albums, songs.map { it.album }.distinct().size) to { app.nav.navigate("groups/album") },
        Triple(Icons.Rounded.Folder, R.string.folders, songs.map { it.folder }.distinct().size) to { app.nav.navigate("groups/folder") },
        Triple(Icons.AutoMirrored.Rounded.QueueMusic, R.string.playlists, app.playlists.size) to { app.nav.navigate("playlists") },
        Triple(Icons.Rounded.Link, R.string.saved_links, tasks.count { it.status == WAITING_SOURCE }) to { app.nav.navigate("links") },
        Triple(Icons.Rounded.ContentCopy, R.string.duplicates, -1) to { app.nav.navigate("duplicates") },
    )
    val scanning by app.library.scanning.collectAsState()
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item { ScreenHeader(s(R.string.tab_library)) { if (scanning) CircularProgressIndicator(Modifier.size(22.dp).padding(end = 0.dp), strokeWidth = 2.dp); IconButton({ app.requestScan() }) { Icon(Icons.Rounded.Refresh, s(R.string.scan_device)) } } }
        items(rows) { (r, go) ->
            Row(Modifier.fillMaxWidth().clickable(onClick = go).padding(horizontal = 20.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(r.first, null, tint = MaterialTheme.colorScheme.primary); Text(s(r.second), Modifier.weight(1f).padding(start = 18.dp), style = MaterialTheme.typography.titleMedium)
                if (r.third >= 0) Text(r.third.toString(), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        item { Spacer(Modifier.height(8.dp)); Text(s(R.string.library_total, songs.size, time(songs.sumOf { it.durationMs }), bytes(songs.sumOf { it.sizeBytes })), Modifier.padding(horizontal = 20.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
    }
}
