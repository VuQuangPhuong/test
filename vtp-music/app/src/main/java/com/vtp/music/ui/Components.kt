package com.vtp.music.ui

import android.content.Context
import android.content.Intent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.PlaylistAdd
import androidx.compose.material.icons.automirrored.rounded.PlaylistPlay
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.DeleteForever
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.PlaylistRemove
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import com.vtp.music.R
import com.vtp.music.data.LibraryRepository
import com.vtp.music.data.PlaylistWithSongs
import com.vtp.music.data.Song
import com.vtp.music.playback.PlayerConnection
import java.util.Locale

fun time(ms: Long): String {
    val s = ms.coerceAtLeast(0) / 1000
    return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
}

fun bytes(b: Long): String = when {
    b >= 1L shl 30 -> "%.2f GB".format(Locale.getDefault(), b / (1024f * 1024 * 1024))
    b >= 1L shl 20 -> "%.1f MB".format(Locale.getDefault(), b / (1024f * 1024))
    else -> "%d KB".format(b / 1024)
}

@Composable
fun s(id: Int, vararg args: Any) = stringResource(id, *args)

fun shareSongs(context: Context, songs: List<Song>) {
    val uris = ArrayList(songs.map { it.uri.toUri() })
    val i = if (uris.size == 1) Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris[0]) else Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
    i.type = "audio/*"
    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    i.clipData = android.content.ClipData.newRawUri(null, uris[0]).apply { uris.drop(1).forEach { addItem(android.content.ClipData.Item(it)) } }
    context.startActivity(Intent.createChooser(i, null))
}

@Composable
fun ScreenHeader(title: String, onBack: (() -> Unit)? = null, actions: @Composable RowScope.() -> Unit = {}) {
    Row(Modifier.fillMaxWidth().padding(start = if (onBack == null) 20.dp else 4.dp, end = 8.dp, top = 8.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        if (onBack != null) IconButton(onBack) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, s(R.string.back)) }
        Text(title, Modifier.weight(1f).padding(vertical = 8.dp), style = MaterialTheme.typography.headlineSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
        actions()
    }
}

@Composable
fun SectionTitle(text: String, action: String? = null, onAction: () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 20.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
        if (action != null) TextButton(onAction) { Text(action) }
    }
}

@Composable
fun EmptyState(icon: ImageVector, title: String, body: String, action: (@Composable () -> Unit)? = null) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 36.dp, vertical = 48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(icon, null, Modifier.size(48.dp), tint = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.height(16.dp))
        Text(title, style = MaterialTheme.typography.titleMedium, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        Spacer(Modifier.height(6.dp))
        Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        if (action != null) { Spacer(Modifier.height(20.dp)); action() }
    }
}

@Composable
fun SongRow(song: Song, playing: Boolean, modifier: Modifier = Modifier, selected: Boolean = false, onClick: () -> Unit, onLongClick: (() -> Unit)? = null, trailing: @Composable () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        modifier.fillMaxWidth().background(if (selected) c.secondaryContainer else Color.Transparent)
            .combinedClickable(onClick = onClick, onLongClick = onLongClick).padding(start = 20.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(contentAlignment = Alignment.Center) {
            Cover(song.cover(), 52.dp)
            if (selected) Icon(Icons.Rounded.CheckCircle, s(R.string.selected), Modifier.size(28.dp).background(c.background, RoundedCornerShape(14.dp)), tint = c.primary)
        }
        Column(Modifier.weight(1f).padding(horizontal = 14.dp)) {
            Text(song.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, color = if (playing) c.primary else c.onSurface)
            Text(
                listOf(song.artist.ifBlank { s(R.string.unknown_artist) }, time(song.durationMs), LibraryRepository.qualityLine(song)).joinToString("  •  "),
                style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
        }
        trailing()
    }
}

@Composable
fun MenuRow(icon: ImageVector, text: String, tint: Color = MaterialTheme.colorScheme.onSurface, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().combinedClickable(onClick = onClick).padding(horizontal = 24.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, tint = tint); Spacer(Modifier.width(20.dp)); Text(text, style = MaterialTheme.typography.bodyLarge, color = tint)
    }
}

@Composable
fun Sheet(onDismiss: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    ModalBottomSheet(onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.navigationBarsPadding().verticalScroll(rememberScrollState()).padding(bottom = 12.dp), content = content)
    }
}

@Composable
fun TextPrompt(title: String, initial: String, confirm: String, onDismiss: () -> Unit, singleLine: Boolean = true, onDone: (String) -> Unit) {
    var text by rememberSaveable { mutableStateOf(initial) }
    AlertDialog(onDismiss, title = { Text(title, style = MaterialTheme.typography.titleLarge) }, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        text = { OutlinedTextField(text, { text = it }, Modifier.fillMaxWidth(), singleLine = singleLine, minLines = if (singleLine) 1 else 6, maxLines = if (singleLine) 1 else 12) },
        confirmButton = { TextButton({ onDone(text.trim()); onDismiss() }, enabled = text.isNotBlank()) { Text(confirm) } },
        dismissButton = { TextButton(onDismiss) { Text(s(R.string.cancel)) } })
}

@Composable
fun Confirm(title: String, body: String, confirm: String, onDismiss: () -> Unit, onConfirm: () -> Unit) {
    AlertDialog(onDismiss, title = { Text(title, style = MaterialTheme.typography.titleLarge) }, text = { Text(body) }, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        confirmButton = { TextButton({ onConfirm(); onDismiss() }) { Text(confirm, color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton(onDismiss) { Text(s(R.string.cancel)) } })
}

@Composable
fun PlaylistPicker(lib: LibraryViewModel, playlists: List<PlaylistWithSongs>, songs: List<Song>, onDismiss: () -> Unit) {
    var creating by remember { mutableStateOf(false) }
    Sheet(onDismiss) {
        Text(s(R.string.add_to_playlist), Modifier.padding(horizontal = 24.dp, vertical = 8.dp), style = MaterialTheme.typography.titleLarge)
        MenuRow(Icons.Rounded.Add, s(R.string.new_playlist), MaterialTheme.colorScheme.primary) { creating = true }
        playlists.forEach { p -> MenuRow(Icons.AutoMirrored.Rounded.QueueMusic, "${p.playlist.name}  (${p.songs.size})") { lib.addTo(p, songs); onDismiss() } }
    }
    if (creating) TextPrompt(s(R.string.new_playlist), "", s(R.string.create), { creating = false }) { lib.createPlaylist(it, songs); onDismiss() }
}

@Composable
fun DeleteDialog(songs: List<Song>, onDismiss: () -> Unit, onConfirm: () -> Unit) =
    Confirm(s(R.string.delete_forever), if (songs.size == 1) s(R.string.delete_one_body, songs[0].fileName) else pluralStringResource(R.plurals.delete_many_body, songs.size, songs.size), s(R.string.delete_forever), onDismiss, onConfirm)

/** Trình đơn của một bài. Tách rõ "Xóa khỏi playlist" và "Xóa file vĩnh viễn". */
@Composable
fun SongMenu(song: Song, lib: LibraryViewModel, playlists: List<PlaylistWithSongs>, player: PlayerConnection, playlistId: Long?, onEdit: (Song) -> Unit, onDismiss: () -> Unit) {
    val context = LocalContext.current
    var picking by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    if (picking) { PlaylistPicker(lib, playlists, listOf(song), onDismiss); return }
    if (deleting) { DeleteDialog(listOf(song), onDismiss) { lib.deleteFiles(listOf(song)) }; return }
    Sheet(onDismiss) {
        Row(Modifier.padding(horizontal = 24.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Cover(song.cover(), 56.dp); Spacer(Modifier.width(16.dp))
            Column { Text(song.title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis); Text("${song.folder}/${song.fileName}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        MenuRow(Icons.AutoMirrored.Rounded.PlaylistPlay, s(R.string.play_next)) { player.playNext(listOf(song)); onDismiss() }
        MenuRow(Icons.AutoMirrored.Rounded.QueueMusic, s(R.string.add_to_queue)) { player.enqueue(listOf(song)); onDismiss() }
        MenuRow(Icons.AutoMirrored.Rounded.PlaylistAdd, s(R.string.add_to_playlist)) { picking = true }
        MenuRow(if (song.favorite) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder, s(if (song.favorite) R.string.unfavorite else R.string.favorite)) { lib.favorite(listOf(song), !song.favorite); onDismiss() }
        MenuRow(Icons.Rounded.Edit, s(R.string.edit_info)) { onEdit(song); onDismiss() }
        MenuRow(Icons.Rounded.Share, s(R.string.share)) { shareSongs(context, listOf(song)); onDismiss() }
        if (playlistId != null) MenuRow(Icons.Rounded.PlaylistRemove, s(R.string.remove_from_playlist)) { lib.removeFrom(playlistId, listOf(song)); onDismiss() }
        MenuRow(Icons.Rounded.DeleteForever, s(R.string.delete_forever), MaterialTheme.colorScheme.error) { deleting = true }
    }
}

@Composable
fun MoreButton(onClick: () -> Unit) = IconButton(onClick) { Icon(Icons.Rounded.MoreVert, s(R.string.more), tint = MaterialTheme.colorScheme.onSurfaceVariant) }

/** Dấu hiệu nhận diện: năm vạch sóng âm. */
@Composable
fun WaveMark(modifier: Modifier = Modifier, color: Color = MaterialTheme.colorScheme.primary) = Canvas(modifier) {
    val h = floatArrayOf(0.4f, 0.75f, 1f, 0.6f, 0.3f); val w = size.width / 9
    h.forEachIndexed { i, k -> drawRoundRect(color, Offset(i * 2 * w, size.height * (1 - k) / 2), Size(w, size.height * k), CornerRadius(w / 2)) }
}

@Composable
fun VtpLogo() = Row(verticalAlignment = Alignment.CenterVertically) {
    WaveMark(Modifier.size(28.dp, 26.dp)); Spacer(Modifier.width(10.dp))
    Text("VTP", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.primary)
    Spacer(Modifier.width(6.dp)); Text("Music", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Medium)
}

@Composable
fun animated(v: Float) = animateFloatAsState(v.coerceIn(0f, 1f), label = "progress").value

@Composable
fun CardBox(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) =
    Column(modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp), content = content)
