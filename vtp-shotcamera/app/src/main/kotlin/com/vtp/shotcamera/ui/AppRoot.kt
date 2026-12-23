package com.vtp.shotcamera.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Assessment
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument

private val tabs = listOf(
    Triple("camera", "Camera", Icons.Default.PhotoCamera), Triple("gallery", "Thư viện", Icons.Default.PhotoLibrary),
    Triple("projects", "Dự án", Icons.Default.Business), Triple("report", "Báo cáo", Icons.Default.Assessment), Triple("settings", "Cài đặt", Icons.Default.Settings),
)

@Composable
fun AppRoot(vm: MainViewModel) {
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route ?: "camera"
    val snack = remember { SnackbarHostState() }
    val busy by vm.busy.collectAsStateWithLifecycle()
    val open by vm.openGallery.collectAsStateWithLifecycle()
    fun tab(r: String) = nav.navigate(r) { popUpTo(nav.graph.findStartDestination().id); launchSingleTop = true }

    LaunchedEffect(Unit) { vm.messages.collect { snack.showSnackbar(it) } }
    LaunchedEffect(open) { if (open) { vm.openGallery.value = false; tab("gallery") } }

    Scaffold(
        containerColor = Carbon,
        snackbarHost = { SnackbarHost(snack, Modifier.navigationBarsPadding().padding(bottom = if (route == "camera") 170.dp else 0.dp)) },
        contentWindowInsets = androidx.compose.foundation.layout.WindowInsets(0),
        // Ẩn thanh điều hướng khi đang chụp để dành chỗ cho khung ngắm
        bottomBar = {
            if (route in tabs.drop(1).map { it.first }) NavigationBar(containerColor = Panel) {
                for ((r, label, icon) in tabs) NavigationBarItem(route == r, { tab(r) }, { Icon(icon, null) }, label = { Text(label, maxLines = 1) })
            }
        },
    ) { pad ->
        Box(Modifier.fillMaxSize().padding(pad)) {
            NavHost(nav, "camera", Modifier.fillMaxSize()) {
                composable("camera") { CameraScreen(vm, ::tab) { nav.navigate(it) } }
                composable("gallery") { Inset { GalleryScreen(vm) { nav.navigate(it) } } }
                composable("projects") { Inset { ProjectsScreen(vm) } }
                composable("report") { Inset { ReportScreen(vm) { tab("gallery") } } }
                composable("settings") { Inset { SettingsScreen(vm) { nav.navigate(it) } } }
                composable("diagnostic") { Inset(true) { DiagnosticScreen(vm) { nav.popBackStack() } } }
                composable("collage") { Inset(true) { CollageScreen(vm) { nav.popBackStack() } } }
                composable("detail/{id}", listOf(navArgument("id") { type = NavType.LongType })) {
                    DetailScreen(vm, it.arguments!!.getLong("id"), { r -> nav.navigate(r) }) { nav.popBackStack() }
                }
                composable("markup/{id}", listOf(navArgument("id") { type = NavType.LongType })) {
                    Inset(true) { MarkupScreen(vm, it.arguments!!.getLong("id")) { nav.popBackStack() } }
                }
                composable("editor?media={media}", listOf(navArgument("media") { type = NavType.LongType; defaultValue = 0L })) {
                    Inset(true) { EditorScreen(vm, it.arguments!!.getLong("media")) { nav.popBackStack() } }
                }
            }
            busy?.let {
                Surface(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(top = 60.dp), RoundedCornerShape(24.dp), Color2.scrim) {
                    Row(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
                        CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                        Text(it, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}

object Color2 { val scrim = androidx.compose.ui.graphics.Color(0xE61B1D22) }

@Composable
private fun Inset(bottom: Boolean = false, content: @Composable () -> Unit) {
    Box(Modifier.statusBarsPadding().then(if (bottom) Modifier.navigationBarsPadding() else Modifier)) { content() }
}

@Composable
fun LockScreen(unlock: () -> Unit) {
    LaunchedEffect(Unit) { unlock() }
    Surface(Modifier.fillMaxSize(), color = Carbon) {
        Column(verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(Icons.Default.Lock, null, Modifier.size(48.dp), Orange)
            Text("VTP ShotCamera đang khóa", Modifier.padding(16.dp), style = MaterialTheme.typography.titleMedium)
            Button(unlock) { Text("Mở khóa") }
        }
    }
}
