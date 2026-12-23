package com.vtp.shotcamera

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.vtp.shotcamera.data.Source
import com.vtp.shotcamera.ui.AppRoot
import com.vtp.shotcamera.ui.LockScreen
import com.vtp.shotcamera.ui.MainViewModel
import com.vtp.shotcamera.ui.VtpTheme
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.flow.MutableSharedFlow

@AndroidEntryPoint
class MainActivity : FragmentActivity() {
    private val vm: MainViewModel by viewModels()
    private var unlocked by mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0))
        if (savedInstanceState == null) receive(intent)
        setContent {
            VtpTheme {
                val s by vm.settings.collectAsStateWithLifecycle()
                val cur = s
                when {
                    cur == null || !cur.initialized -> Unit // đang đọc cấu hình, vài mili giây
                    cur.appLock && !unlocked -> LockScreen(::unlock)
                    else -> AppRoot(vm)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        receive(intent)
    }

    override fun onStart() {
        super.onStart()
        if (vm.settings.value?.appLock == true && !unlocked) unlock()
    }

    override fun onStop() {
        super.onStop()
        // Mở camera HONOR rồi quay lại thì không bắt mở khóa lần nữa
        if (!vm.leavingForCamera) unlocked = false
    }

    private fun receive(i: Intent) {
        val uris: List<Uri> = when (i.action) {
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(i, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(i, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            else -> emptyList()
        }
        if (uris.isNotEmpty()) {
            vm.ingestUris(Source.SHARED, uris)
            vm.openGallery.value = true
        }
    }

    private fun unlock() {
        val auth = BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
        BiometricPrompt(this, ContextCompat.getMainExecutor(this), object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(r: BiometricPrompt.AuthenticationResult) { unlocked = true }
        }).authenticate(BiometricPrompt.PromptInfo.Builder().setTitle("Mở khóa VTP ShotCamera").setAllowedAuthenticators(auth).build())
    }

    override fun onKeyDown(code: Int, e: KeyEvent): Boolean {
        if ((code == KeyEvent.KEYCODE_VOLUME_DOWN || code == KeyEvent.KEYCODE_VOLUME_UP) && shutterActive && vm.settings.value?.volumeShutter == true) {
            if (e.repeatCount == 0) shutterKeys.tryEmit(Unit)
            return true
        }
        return super.onKeyDown(code, e)
    }

    override fun onKeyUp(code: Int, e: KeyEvent): Boolean =
        if ((code == KeyEvent.KEYCODE_VOLUME_DOWN || code == KeyEvent.KEYCODE_VOLUME_UP) && shutterActive && vm.settings.value?.volumeShutter == true) true
        else super.onKeyUp(code, e)

    companion object {
        /** Phím âm lượng bấm khi đang ở màn hình camera. */
        val shutterKeys = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
        @Volatile var shutterActive = false
    }
}
