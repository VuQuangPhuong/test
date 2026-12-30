package vn.donha3d.app

import android.graphics.Color as AColor
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Snackbar
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import kotlinx.coroutines.delay

class MainActivity : FragmentActivity() {
    private val state get() = (application as DoNhaApp).state

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(null) // trạng thái nằm trong AppState và kho mã hóa, không ghi vào Bundle của hệ thống
        enableEdgeToEdge(SystemBarStyle.dark(AColor.TRANSPARENT), SystemBarStyle.light(AColor.TRANSPARENT, AColor.TRANSPARENT))
        state.refresh()
        applySecure()
        setContent { DoNhaTheme { AppRoot(state, ::unlock, ::toggleLock) } }
    }

    override fun onStop() {
        super.onStop()
        state.flush()
        if (state.lockEnabled && !isChangingConfigurations) state.locked = true
    }

    private fun applySecure() {
        // Khi bật khóa, ẩn nội dung khỏi màn hình ứng dụng gần đây và ảnh chụp màn hình.
        if (state.lockEnabled) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    private fun authenticate(title: String, ok: () -> Unit) {
        val kinds = BIOMETRIC_WEAK or DEVICE_CREDENTIAL
        if (BiometricManager.from(this).canAuthenticate(kinds) != BiometricManager.BIOMETRIC_SUCCESS) {
            state.message = "Máy chưa đặt khóa màn hình. Hãy đặt mã PIN hoặc vân tay trong Cài đặt trước."
            return
        }
        BiometricPrompt(this, ContextCompat.getMainExecutor(this), object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = ok()
        }).authenticate(BiometricPrompt.PromptInfo.Builder().setTitle(title).setAllowedAuthenticators(kinds).build())
    }

    private fun unlock() = authenticate("Mở khóa Đo Nhà 3D") { state.locked = false }

    private fun toggleLock() = authenticate(if (state.lockEnabled) "Tắt khóa ứng dụng" else "Bật khóa ứng dụng") {
        state.setLock(!state.lockEnabled); applySecure()
    }
}

@Composable
fun AppRoot(s: AppState, unlock: () -> Unit, toggleLock: () -> Unit) = Box(Modifier.fillMaxSize().background(Tone.Page)) {
    if (s.locked && s.lockEnabled) {
        LaunchedEffect(Unit) { unlock() }
        Column(Modifier.fillMaxSize().padding(24.dp), Arrangement.spacedBy(16.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
            Text("Đo Nhà 3D đang khóa", fontSize = 22.sp)
            MainButton("Mở khóa", Modifier.fillMaxWidth()) { unlock() }
        }
    } else {
        BackHandler(s.stack.size > 1) { leave(s) }
        when (val x = s.screen) {
            Screen.Projects -> ProjectsScreen(s)
            Screen.Home -> HomeScreen(s)
            Screen.Measure -> MeasureScreen(s)
            is Screen.PhotoView -> PhotoScreen(s, x.id)
            Screen.Export -> ExportScreen(s)
            Screen.About -> AboutScreen(s, toggleLock)
        }
    }
    s.busy?.let { Busy(it) }
    Column(Modifier.align(Alignment.TopCenter).padding(top = 90.dp, start = 12.dp, end = 12.dp).navigationBarsPadding()) {
        s.saveError?.let { Snackbar(containerColor = Tone.Bad, contentColor = Color.White) { Text(it) } }
        s.message?.let { m ->
            LaunchedEffect(m) { delay(4500); if (s.message == m) s.message = null }
            Snackbar(Modifier.padding(top = 6.dp), containerColor = Tone.Ink, contentColor = Color.White) { Text(m, fontSize = 15.sp) }
        }
    }
}

fun leave(s: AppState) {
    if (s.screen == Screen.Home) s.closeProject()
    s.back()
}
