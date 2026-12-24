package com.vtp.music.ui

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AddCircle
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.LibraryMusic
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.vtp.music.R
import com.vtp.music.data.AppSettings
import com.vtp.music.data.PlaylistWithSongs
import com.vtp.music.data.Song
import com.vtp.music.ui.screens.AboutScreen
import com.vtp.music.ui.screens.AddScreen
import com.vtp.music.ui.screens.CategoryScreen
import com.vtp.music.ui.screens.DuplicatesScreen
import com.vtp.music.ui.screens.EditSongScreen
import com.vtp.music.ui.screens.EqualizerScreen
import com.vtp.music.ui.screens.GroupScreen
import com.vtp.music.ui.screens.GuideScreen
import com.vtp.music.ui.screens.HomeScreen
import com.vtp.music.ui.screens.LibraryScreen
import com.vtp.music.ui.screens.MiniPlayer
import com.vtp.music.ui.screens.NowPlaying
import com.vtp.music.ui.screens.PlaylistScreen
import com.vtp.music.ui.screens.PlaylistsScreen
import com.vtp.music.ui.screens.SavedLinksScreen
import com.vtp.music.ui.screens.SearchScreen
import com.vtp.music.ui.screens.SettingsScreen
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

/** Những gì các màn hình cần dùng chung. */
class App(
    val nav: NavHostController, val library: LibraryViewModel, val add: AddViewModel, val player: PlayerViewModel, val settings: SettingsViewModel,
    val songs: List<Song>, val libraryLoaded: Boolean, val playlists: List<PlaylistWithSongs>, val playing: Song?, val prefs: AppSettings,
    val showPlayer: (Boolean) -> Unit, val requestScan: () -> Unit,
) {
    fun openTab(route: String) = nav.navigate(route) { popUpTo(nav.graph.findStartDestination().id) { saveState = true }; launchSingleTop = true; restoreState = true }
    fun openList(type: String, arg: String = "") = nav.navigate("list/$type?arg=${Uri.encode(arg)}")
    fun edit(song: Song) { showPlayer(false); nav.navigate("edit/${song.id}") }

    @Composable
    fun SongMenu(song: Song, playlistId: Long?, onDismiss: () -> Unit) = SongMenu(songs.firstOrNull { it.id == song.id } ?: song, library, playlists, player.connection, playlistId, ::edit, onDismiss)
}

private class Tab(val route: String, val label: Int, val icon: androidx.compose.ui.graphics.vector.ImageVector)
private val tabs = listOf(
    Tab("home", R.string.tab_home, Icons.Rounded.Home), Tab("search", R.string.tab_search, Icons.Rounded.Search), Tab("add", R.string.tab_add, Icons.Rounded.AddCircle),
    Tab("library", R.string.tab_library, Icons.Rounded.LibraryMusic), Tab("settings", R.string.tab_settings, Icons.Rounded.Settings),
)

/** [open] nhận yêu cầu điều hướng từ thông báo và nút Chia sẻ: "tasks" hoặc "player". */
@Composable
fun VtpRoot(bus: UiBus, open: MutableStateFlow<String?>, library: LibraryViewModel = hiltViewModel(), add: AddViewModel = hiltViewModel(), player: PlayerViewModel = hiltViewModel(), settings: SettingsViewModel = hiltViewModel()) {
    val prefsOrNull by settings.state.collectAsState()
    val prefs = prefsOrNull ?: return
    val nav = rememberNavController()
    val songs by library.songs.collectAsState(); val loaded by library.loaded.collectAsState(); val playlists by library.playlists.collectAsState(); val playing by player.song.collectAsState()
    var full by rememberSaveable { mutableStateOf(false) }
    val snack = remember { SnackbarHostState() }
    val context = LocalContext.current
    val scan = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) library.rescan(true) else bus.say(R.string.scan_denied) }
    val notify = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    var pending by remember { mutableStateOf<(() -> Unit)?>(null) }
    val confirm = rememberLauncherForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { r -> if (r.resultCode == android.app.Activity.RESULT_OK) pending?.invoke(); pending = null }

    val app = App(nav, library, add, player, settings, songs, loaded, playlists, playing, prefs, { full = it }, { if (library.canReadAll()) library.rescan(true) else scan.launch(library.readPermission) })

    VtpTheme(prefs.theme) {
        LaunchedEffect(Unit) {
            bus.events.collect { e ->
                when (e) {
                    is UiEvent.Message -> launch { snack.currentSnackbarData?.dismiss(); snack.showSnackbar(context.getString(e.text, *e.args)) }
                    is UiEvent.Ask -> { pending = e.onGranted; confirm.launch(IntentSenderRequest.Builder(e.intent.intentSender).build()) }
                }
            }
        }
        // Chỉ hỏi quyền thông báo khi đã có tác vụ hoặc nhạc để hiển thị.
        val tasks by add.tasks.collectAsState()
        LaunchedEffect(tasks.isNotEmpty() || playing != null) {
            if ((tasks.isNotEmpty() || playing != null) && Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) notify.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        val back: () -> Unit = { nav.popBackStack() }
        Box(Modifier.fillMaxSize()) {
            Scaffold(
                containerColor = MaterialTheme.colorScheme.background, contentWindowInsets = WindowInsets.statusBars, snackbarHost = { SnackbarHost(snack) },
                bottomBar = {
                    Column {
                        MiniPlayer(app)
                        val entry by nav.currentBackStackEntryAsState()
                        val route = entry?.destination?.route
                        NavigationBar(containerColor = MaterialTheme.colorScheme.background) {
                            tabs.forEach { t ->
                                NavigationBarItem(route == t.route, { if (route != t.route && !nav.popBackStack(t.route, false)) app.openTab(t.route) }, { Icon(t.icon, null) }, label = { Text(s(t.label), maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelSmall) },
                                    colors = NavigationBarItemDefaults.colors(selectedIconColor = MaterialTheme.colorScheme.onPrimary, indicatorColor = MaterialTheme.colorScheme.primary, selectedTextColor = MaterialTheme.colorScheme.primary))
                            }
                        }
                    }
                },
            ) { pad ->
                NavHost(nav, "home", Modifier.padding(pad).imePadding(), enterTransition = { fadeIn(tween(180)) }, exitTransition = { fadeOut(tween(120)) }) {
                    composable("home") { HomeScreen(app) }
                    composable("search") { SearchScreen(app) }
                    composable("add") { AddScreen(app) }
                    composable("library") { LibraryScreen(app) }
                    composable("settings") { SettingsScreen(app) }
                    composable("list/{type}?arg={arg}") { CategoryScreen(app, it.arguments?.getString("type").orEmpty(), it.arguments?.getString("arg").orEmpty(), back) }
                    composable("groups/{type}") { GroupScreen(app, it.arguments?.getString("type").orEmpty(), back) }
                    composable("playlists") { PlaylistsScreen(app, back) }
                    composable("playlist/{id}") { PlaylistScreen(app, it.arguments?.getString("id")?.toLongOrNull() ?: -1, back) }
                    composable("links") { SavedLinksScreen(app, back) }
                    composable("duplicates") { DuplicatesScreen(app, back) }
                    composable("eq") { EqualizerScreen(app, back) }
                    composable("guide") { GuideScreen(back) }
                    composable("about") { AboutScreen(back) }
                    composable("edit/{id}") { e -> val id = e.arguments?.getString("id")?.toLongOrNull(); songs.firstOrNull { it.id == id }?.let { EditSongScreen(app, it, back) } }
                }
                // Đặt sau NavHost: đồ thị điều hướng đã sẵn sàng khi xử lý yêu cầu mở từ bên ngoài.
                val target by open.collectAsState()
                LaunchedEffect(target) { when (target) { "tasks" -> { full = false; app.openTab("add") }; "player" -> full = true }; open.value = null }
            }
            AnimatedVisibility(full && playing != null, enter = slideInVertically(tween(280)) { it }, exit = slideOutVertically(tween(240)) { it }) { NowPlaying(app) }
        }
        val dup by add.duplicate.collectAsState()
        dup?.let { (song, retry) ->
            AlertDialog({ add.duplicate.value = null }, title = { Text(s(R.string.dup_title), style = MaterialTheme.typography.titleLarge) }, text = { Text(s(R.string.dup_body, song.title)) }, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                confirmButton = { TextButton({ player.connection.play(listOf(song)); add.duplicate.value = null }) { Text(s(R.string.dup_play)) } },
                dismissButton = { TextButton({ retry(); add.duplicate.value = null }) { Text(s(R.string.dup_again)) } })
        }
    }
}
