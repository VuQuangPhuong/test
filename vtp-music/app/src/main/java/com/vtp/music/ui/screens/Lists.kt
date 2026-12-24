package com.vtp.music.ui.screens

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.PlaylistAdd
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material.icons.automirrored.rounded.Sort
import androidx.compose.material.icons.rounded.Album
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteForever
import androidx.compose.material.icons.rounded.DragHandle
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FileUpload
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.LibraryMusic
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.PlaylistRemove
import androidx.compose.material.icons.rounded.SelectAll
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.vtp.music.R
import com.vtp.music.data.LibraryRepository
import com.vtp.music.data.PlaylistWithSongs
import com.vtp.music.data.Song
import com.vtp.music.domain.Names
import com.vtp.music.ui.App
import com.vtp.music.ui.Cover
import com.vtp.music.ui.DeleteDialog
import com.vtp.music.ui.EmptyState
import com.vtp.music.ui.MenuRow
import com.vtp.music.ui.MoreButton
import com.vtp.music.ui.PlaylistPicker
import com.vtp.music.ui.ScreenHeader
import com.vtp.music.ui.Sheet
import com.vtp.music.ui.SongRow
import com.vtp.music.ui.TextPrompt
import com.vtp.music.ui.Confirm
import com.vtp.music.ui.bytes
import com.vtp.music.ui.cover
import com.vtp.music.ui.s
import com.vtp.music.ui.shareSongs
import com.vtp.music.ui.time
import sh.calvin.reorderable.ReorderableItem
import sh.calvin.reorderable.rememberReorderableLazyListState

enum class SortBy(val label: Int, val cmp: Comparator<Song>) {
    NAME(R.string.sort_name, compareBy { Names.fold(it.title) }),
    TIME(R.string.sort_time, compareByDescending { it.dateAdded }),
    SIZE(R.string.sort_size, compareByDescending { it.sizeBytes }),
    ARTIST(R.string.sort_artist, compareBy({ it.artist.isBlank() }, { Names.fold(it.artist) }, { Names.fold(it.title) })),
}

/** Danh sách bài dùng chung: phát, chọn nhiều, sắp xếp, thao tác hàng loạt. */
@Composable
fun SongListScreen(app: App, title: String, songs: List<Song>, sortable: Boolean, playlistId: Long? = null, onBack: () -> Unit, header: (@Composable () -> Unit)? = null, emptyText: String = s(R.string.empty_list_body), actions: @Composable () -> Unit = {}) {
    var sort by rememberSaveable { mutableStateOf(if (sortable) SortBy.NAME else null) }
    var sortMenu by remember { mutableStateOf(false) }
    var menuFor by remember { mutableStateOf<Song?>(null) }
    var picking by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    val selected = remember { mutableStateListOf<Long>() }
    val shown = remember(songs, sort) { sort?.let { songs.sortedWith(it.cmp) } ?: songs }
    val chosen = shown.filter { it.id in selected }
    val context = LocalContext.current
    BackHandler(selected.isNotEmpty()) { selected.clear() }

    Column(Modifier.fillMaxSize()) {
        if (selected.isNotEmpty()) Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton({ selected.clear() }) { Icon(Icons.Rounded.Close, s(R.string.cancel)) }
            Text(s(R.string.n_selected, chosen.size), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
            IconButton({ val all = shown.map { it.id }; if (selected.size == all.size) selected.clear() else { selected.clear(); selected.addAll(all) } }) { Icon(Icons.Rounded.SelectAll, s(R.string.select_all)) }
            IconButton({ app.library.favorite(chosen, !chosen.all { it.favorite }); selected.clear() }) { Icon(Icons.Rounded.Favorite, s(R.string.favorite)) }
            IconButton({ picking = true }) { Icon(Icons.AutoMirrored.Rounded.PlaylistAdd, s(R.string.add_to_playlist)) }
            IconButton({ shareSongs(context, chosen) }) { Icon(Icons.Rounded.Share, s(R.string.share)) }
            if (playlistId != null) IconButton({ app.library.removeFrom(playlistId, chosen); selected.clear() }) { Icon(Icons.Rounded.PlaylistRemove, s(R.string.remove_from_playlist)) }
            else IconButton({ deleting = true }) { Icon(Icons.Rounded.DeleteForever, s(R.string.delete_forever), tint = MaterialTheme.colorScheme.error) }
        } else ScreenHeader(title, onBack) {
            if (sortable) Box {
                IconButton({ sortMenu = true }) { Icon(Icons.AutoMirrored.Rounded.Sort, s(R.string.sort)) }
                DropdownMenu(sortMenu, { sortMenu = false }) {
                    SortBy.entries.forEach { o -> DropdownMenuItem({ Text(s(o.label)) }, { sort = o; sortMenu = false }, trailingIcon = { if (sort == o) Icon(Icons.Rounded.Check, null) }) }
                }
            }
            actions()
        }
        LazyColumn(Modifier.fillMaxSize()) {
            if (header != null) item { header() }
            if (shown.isEmpty()) item { EmptyState(Icons.Rounded.LibraryMusic, s(R.string.empty_list), emptyText) }
            else item { PlayButtons(app, shown, Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) }
            itemsIndexed(shown, key = { _, x -> x.id }) { i, song ->
                SongRow(song, song.id == app.playing?.id, selected = song.id in selected,
                    onClick = { if (selected.isEmpty()) app.player.connection.play(shown, i) else if (!selected.remove(song.id)) selected.add(song.id) },
                    onLongClick = { if (song.id !in selected) selected.add(song.id) },
                ) { MoreButton { menuFor = song } }
            }
        }
    }
    menuFor?.let { app.SongMenu(it, playlistId) { menuFor = null } }
    if (picking) PlaylistPicker(app.library, app.playlists, chosen) { picking = false; selected.clear() }
    if (deleting) DeleteDialog(chosen, { deleting = false }) { app.library.deleteFiles(chosen); selected.clear() }
}

@Composable
fun PlayButtons(app: App, songs: List<Song>, modifier: Modifier = Modifier) = Row(modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) {
    Button({ app.player.connection.play(songs, 0, false) }, Modifier.weight(1f)) { Icon(Icons.Rounded.PlayArrow, null); Spacer(Modifier.width(6.dp)); Text(s(R.string.play_all)) }
    FilledTonalButton({ app.player.connection.play(songs, 0, true) }, Modifier.weight(1f)) { Icon(Icons.Rounded.Shuffle, null); Spacer(Modifier.width(6.dp)); Text(s(R.string.shuffle), maxLines = 1) }
}

@Composable
fun CategoryScreen(app: App, type: String, arg: String, onBack: () -> Unit) {
    val all = app.songs
    val ua = s(R.string.unknown_artist); val ub = s(R.string.unknown_album)
    when (type) {
        "new" -> SongListScreen(app, s(R.string.recent_added), remember(all) { all.sortedByDescending { it.dateAdded }.let { l -> l.filter { it.downloaded }.ifEmpty { l } }.take(200) }, false, onBack = onBack)
        "fav" -> SongListScreen(app, s(R.string.favorites), remember(all) { all.filter { it.favorite } }, true, onBack = onBack, emptyText = s(R.string.empty_fav_body))
        "recent" -> SongListScreen(app, s(R.string.recently_played), remember(all) { all.filter { it.lastPlayed > 0 }.sortedByDescending { it.lastPlayed }.take(200) }, false, onBack = onBack, emptyText = s(R.string.empty_history_body))
        "top" -> SongListScreen(app, s(R.string.most_played), remember(all) { all.filter { it.playCount > 0 }.sortedByDescending { it.playCount }.take(200) }, false, onBack = onBack, emptyText = s(R.string.empty_history_body))
        "artist" -> SongListScreen(app, arg.ifEmpty { ua }, remember(all, arg) { all.filter { it.artist == arg } }, true, onBack = onBack)
        "album" -> SongListScreen(app, arg.ifEmpty { ub }, remember(all, arg) { all.filter { it.album == arg } }, true, onBack = onBack)
        "folder" -> SongListScreen(app, arg.substringAfterLast('/'), remember(all, arg) { all.filter { it.folder == arg } }, true, onBack = onBack)
        else -> SongListScreen(app, s(R.string.all_songs), all, true, onBack = onBack)
    }
}

@Composable
fun GroupScreen(app: App, type: String, onBack: () -> Unit) {
    val groups = remember(app.songs, type) {
        app.songs.groupBy { when (type) { "artist" -> it.artist; "album" -> it.album; else -> it.folder } }.toList().sortedWith(compareBy({ it.first.isEmpty() }, { Names.fold(it.first) }))
    }
    val icon = when (type) { "artist" -> Icons.Rounded.Person; "album" -> Icons.Rounded.Album; else -> Icons.Rounded.Folder }
    val unknown = s(if (type == "album") R.string.unknown_album else R.string.unknown_artist)
    Column(Modifier.fillMaxSize()) {
        ScreenHeader(s(when (type) { "artist" -> R.string.artists; "album" -> R.string.albums; else -> R.string.folders }), onBack)
        LazyColumn(Modifier.fillMaxSize()) {
            if (groups.isEmpty()) item { EmptyState(icon, s(R.string.empty_list), s(R.string.empty_list_body)) }
            items(groups, key = { it.first }) { (name, songs) ->
                Row(Modifier.fillMaxWidth().clickable { app.openList(type, name) }.padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (type == "folder") Icon(icon, null, Modifier.size(52.dp).padding(12.dp), tint = MaterialTheme.colorScheme.primary) else Cover(songs.first().cover(), 52.dp)
                    Column(Modifier.padding(start = 14.dp)) {
                        Text(if (type == "folder") name.substringAfterLast('/') else name.ifEmpty { unknown }, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text((if (type == "folder") "$name  •  " else "") + s(R.string.n_songs, songs.size), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                    }
                }
            }
        }
    }
}

@Composable
fun PlaylistsScreen(app: App, onBack: () -> Unit) {
    var creating by remember { mutableStateOf(false) }
    val imported = s(R.string.imported_playlist)
    val import = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let { u -> app.library.importM3u(u, imported) } }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader(s(R.string.playlists), onBack)
        Row(Modifier.padding(horizontal = 20.dp, vertical = 8.dp), Arrangement.spacedBy(10.dp)) {
            Button({ creating = true }) { Text(s(R.string.new_playlist)) }
            FilledTonalButton({ import.launch(arrayOf("*/*")) }) { Text(s(R.string.import_m3u)) }
        }
        LazyColumn(Modifier.fillMaxSize()) {
            if (app.playlists.isEmpty()) item { EmptyState(Icons.AutoMirrored.Rounded.QueueMusic, s(R.string.no_playlists), s(R.string.no_playlists_body)) }
            items(app.playlists, key = { it.playlist.id }) { p -> PlaylistRow(p) { app.nav.navigate("playlist/${p.playlist.id}") } }
        }
    }
    if (creating) TextPrompt(s(R.string.new_playlist), "", s(R.string.create), { creating = false }) { app.library.createPlaylist(it) }
}

@Composable
fun PlaylistRow(p: PlaylistWithSongs, onClick: () -> Unit) = Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
    Cover(p.songs.firstOrNull()?.cover(), 52.dp)
    Column(Modifier.padding(start = 14.dp)) {
        Text(p.playlist.name, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(s(R.string.n_songs, p.songs.size) + "  •  " + time(p.songs.sumOf { it.durationMs }), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
fun PlaylistScreen(app: App, id: Long, onBack: () -> Unit) {
    val p = app.playlists.firstOrNull { it.playlist.id == id } ?: return
    var menu by remember { mutableStateOf(false) }
    var renaming by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    var ordering by remember { mutableStateOf(false) }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("audio/x-mpegurl")) { it?.let { u -> app.library.exportM3u(p, u) } }
    if (ordering) ReorderScreen(app, p) { ordering = false }
    else SongListScreen(app, p.playlist.name, p.songs, false, id, onBack, emptyText = s(R.string.empty_playlist_body)) { MoreButton { menu = true } }
    if (menu) Sheet({ menu = false }) {
        MenuRow(Icons.Rounded.DragHandle, s(R.string.reorder)) { ordering = true; menu = false }
        MenuRow(Icons.Rounded.Edit, s(R.string.rename)) { renaming = true; menu = false }
        MenuRow(Icons.Rounded.FileUpload, s(R.string.export_m3u)) { export.launch(Names.fileName(p.playlist.name, "m3u8")); menu = false }
        MenuRow(Icons.Rounded.PlaylistRemove, s(R.string.delete_playlist), MaterialTheme.colorScheme.error) { deleting = true; menu = false }
    }
    if (renaming) TextPrompt(s(R.string.rename), p.playlist.name, s(R.string.save), { renaming = false }) { app.library.renamePlaylist(id, it) }
    if (deleting) Confirm(s(R.string.delete_playlist), s(R.string.delete_playlist_body, p.playlist.name), s(R.string.delete_playlist), { deleting = false }) { onBack(); app.library.deletePlaylist(id) }
}

@Composable
private fun ReorderScreen(app: App, p: PlaylistWithSongs, onDone: () -> Unit) {
    val items = remember { mutableStateListOf<Song>().apply { addAll(p.songs) } }
    val list = rememberLazyListState()
    val state = rememberReorderableLazyListState(list) { from, to -> items.add(to.index, items.removeAt(from.index)) }
    BackHandler(onBack = onDone)
    Column(Modifier.fillMaxSize()) {
        ScreenHeader(s(R.string.reorder), onDone) { TextButton({ app.library.reorder(p.playlist.id, items.map { it.id }); onDone() }) { Text(s(R.string.save)) } }
        LazyColumn(Modifier.fillMaxSize(), list) {
            items(items, key = { it.id }) { song ->
                ReorderableItem(state, song.id) { dragging ->
                    SongRow(song, false, selected = dragging, onClick = {}) { Icon(Icons.Rounded.DragHandle, s(R.string.reorder), Modifier.draggableHandle().padding(14.dp)) }
                }
            }
        }
    }
}

@Composable
fun DuplicatesScreen(app: App, onBack: () -> Unit) {
    val groups by androidx.compose.runtime.produceState<List<List<Song>>?>(null, app.songs) { value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { LibraryRepository.duplicates(app.songs) } }
    var deleting by remember { mutableStateOf<Song?>(null) }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader(s(R.string.duplicates), onBack)
        LazyColumn(Modifier.fillMaxSize()) {
            val g = groups
            if (g != null && g.isEmpty()) item { EmptyState(Icons.Rounded.ContentCopy, s(R.string.no_duplicates), s(R.string.no_duplicates_body)) }
            g.orEmpty().forEachIndexed { i, group ->
                item(key = "h$i") { Text(s(R.string.duplicate_group, i + 1, group.size), Modifier.padding(start = 20.dp, top = 20.dp, bottom = 4.dp), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary) }
                items(group, key = { "$i-${it.id}" }) { song ->
                    Column {
                        SongRow(song, song.id == app.playing?.id, onClick = { app.player.connection.play(listOf(song)) }) { IconButton({ deleting = song }) { Icon(Icons.Rounded.DeleteForever, s(R.string.delete_forever), tint = MaterialTheme.colorScheme.error) } }
                        Text("${song.folder}/${song.fileName}  •  ${bytes(song.sizeBytes)}", Modifier.padding(start = 86.dp, end = 20.dp, bottom = 8.dp), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
    deleting?.let { d -> DeleteDialog(listOf(d), { deleting = null }) { app.library.deleteFiles(listOf(d)) } }
}
