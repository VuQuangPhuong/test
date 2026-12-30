package com.vtp.shotcamera

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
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
    private val waiting = ArrayList<Uri>()
    private val askPhotoGps = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        if (waiting.isNotEmpty()) vm.ingestUris(Source.SHARED, waiting.toList())
        waiting.clear()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // Trạng thái màn hình do phiên bản khác lưu có thể không còn đọc được: bỏ qua, mở lại từ đầu
        val state = savedInstanceState?.takeIf { runCatching { it.getInt(VERSION) == BuildConfig.VERSION_CODE }.getOrDefault(false) }
        super.onCreate(state)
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

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putInt(VERSION, BuildConfig.VERSION_CODE)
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
        if (!vm.leavingForCamera) unlocked = false
    }

    private fun receive(i: Intent) {
        val uris: List<Uri> = when (i.action) {
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(i, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(i, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            else -> emptyList()
        }
        if (uris.isNotEmpty()) {
            vm.openGallery.value = true
            // Không có quyền này Android xóa GPS khỏi ảnh trước khi đưa cho ứng dụng. Bị từ chối thì vẫn nhận ảnh.
            if (checkSelfPermission(PHOTO_GPS) == PackageManager.PERMISSION_GRANTED) vm.ingestUris(Source.SHARED, uris)
            else { waiting += uris; askPhotoGps.launch(PHOTO_GPS) }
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
        private const val VERSION = "vtp.version"
        private const val PHOTO_GPS = android.Manifest.permission.ACCESS_MEDIA_LOCATION

        /** Phím âm lượng bấm khi đang ở màn hình camera. */
        val shutterKeys = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
        @Volatile var shutterActive = false
    }
}
