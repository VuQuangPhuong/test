package com.vtp.music

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.IntentCompat
import androidx.lifecycle.lifecycleScope
import com.vtp.music.playback.PlayerConnection
import com.vtp.music.ui.AddViewModel
import com.vtp.music.ui.PlayerViewModel
import com.vtp.music.ui.SettingsViewModel
import com.vtp.music.ui.UiBus
import com.vtp.music.ui.VtpRoot
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

@AndroidEntryPoint
class MainActivity : AppCompatActivity() {
    @Inject lateinit var bus: UiBus
    @Inject lateinit var connection: PlayerConnection
    private val add: AddViewModel by viewModels()
    private val player: PlayerViewModel by viewModels()
    private val settings: SettingsViewModel by viewModels()
    private val open = MutableStateFlow<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        requestHighRefreshRate()
        lifecycleScope.launch { if (settings.firstLanguage()) VtpApp.setLanguage("vi") }
        if (savedInstanceState == null) handle(intent)
        setContent { VtpRoot(bus, open, add = add, player = player, settings = settings) }
    }

    override fun onStart() { super.onStart(); player.connect() }
    override fun onStop() { super.onStop(); if (!isChangingConfigurations) connection.disconnect() }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); handle(intent) }

    private fun handle(i: Intent) {
        when (i.action) {
            ACTION_TASKS -> open.value = "tasks"
            ACTION_PLAYER -> open.value = "player"
            Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE -> {
                // Mở lại từ danh sách gần đây thì không xử lý link cũ lần nữa.
                if (i.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
                open.value = "tasks"
                val streams = if (i.action == Intent.ACTION_SEND) listOfNotNull(IntentCompat.getParcelableExtra(i, Intent.EXTRA_STREAM, Uri::class.java))
                else IntentCompat.getParcelableArrayListExtra(i, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
                // Chỉ nhận content://: file:// có thể trỏ vào vùng riêng của ứng dụng.
                val safe = streams.filter { it.scheme == "content" && it.authority?.startsWith(packageName) != true }
                if (safe.isNotEmpty()) add.receiveFiles(safe, true)
                else add.receive(listOfNotNull(i.getStringExtra(Intent.EXTRA_TEXT), i.getStringExtra(Intent.EXTRA_SUBJECT)).joinToString(" "))
            }
        }
    }

    /** Chọn tần số quét cao nhất ở độ phân giải hiện tại (120 Hz trên HONOR 400 Pro). */
    private fun requestHighRefreshRate() {
        val d = (if (Build.VERSION.SDK_INT >= 30) display else @Suppress("DEPRECATION") windowManager.defaultDisplay) ?: return
        val cur = d.mode
        val best = d.supportedModes.filter { it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight }.maxByOrNull { it.refreshRate } ?: return
        if (best.refreshRate > cur.refreshRate + 1) window.attributes = window.attributes.apply { preferredDisplayModeId = best.modeId }
    }

    companion object { const val ACTION_TASKS = "com.vtp.music.TASKS"; const val ACTION_PLAYER = "com.vtp.music.PLAYER" }
}
