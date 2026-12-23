package com.vtp.shotcamera.camera

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.ImageFormat
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CameraMetadata
import android.hardware.camera2.CaptureFailure
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.hardware.camera2.params.OutputConfiguration
import android.hardware.camera2.params.SessionConfiguration
import android.media.ImageReader
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.util.Size
import android.view.Surface
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.android.asCoroutineDispatcher
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File

/** Một cách chụp độ phân giải lớn mà Camera2 công bố. [maximumMode]: cần SENSOR_PIXEL_MODE_MAXIMUM_RESOLUTION. */
data class MaxResOption(val cameraId: String, val size: Size, val maximumMode: Boolean, val physicalId: String? = null)

/**
 * Chụp một ảnh JPEG ở kích thước lớn nhất qua Camera2 với phiên riêng.
 * CameraX phải được tháo trước khi gọi vì camera chỉ mở được bởi một phiên.
 */
class MaxResCamera(private val context: Context) {
    private val manager = context.getSystemService(CameraManager::class.java)

    /** Quá thời gian chờ là lỗi của camera, phải báo ra; để nguyên thì coroutine coi như bị hủy và dừng im lặng. */
    suspend fun capture(opt: MaxResOption, rotationDegrees: Int, file: File, onShutter: () -> Unit = {}): File =
        try { captureOnce(opt, rotationDegrees, file, onShutter) } catch (_: TimeoutCancellationException) { error("Camera không phản hồi trong thời gian chờ") }

    @SuppressLint("MissingPermission")
    private suspend fun captureOnce(opt: MaxResOption, rotationDegrees: Int, file: File, onShutter: () -> Unit): File {
        val thread = HandlerThread("vtp-maxres").apply { start() }
        val handler = Handler(thread.looper)
        val dispatcher = handler.asCoroutineDispatcher()
        val texture = SurfaceTexture(false).apply { setDefaultBufferSize(1280, 960) }
        val preview = Surface(texture)
        val reader = ImageReader.newInstance(opt.size.width, opt.size.height, ImageFormat.JPEG, 1)
        var device: CameraDevice? = null
        try {
            return withContext(dispatcher) {
                val ch = manager.getCameraCharacteristics(opt.cameraId)
                val opened = CompletableDeferred<CameraDevice>()
                manager.openCamera(opt.cameraId, object : CameraDevice.StateCallback() {
                    override fun onOpened(d: CameraDevice) { opened.complete(d) }
                    override fun onDisconnected(d: CameraDevice) { d.close(); opened.completeExceptionally(IllegalStateException("Camera bị ngắt")) }
                    override fun onError(d: CameraDevice, e: Int) { d.close(); opened.completeExceptionally(IllegalStateException("Lỗi mở camera $e")) }
                }, handler)
                val dev = withTimeout(8000) { opened.await() }.also { device = it }

                val jpegOut = OutputConfiguration(reader.surface).apply {
                    opt.physicalId?.let(::setPhysicalCameraId)
                    if (opt.maximumMode && Build.VERSION.SDK_INT >= 31) addSensorPixelModeUsed(CameraMetadata.SENSOR_PIXEL_MODE_MAXIMUM_RESOLUTION)
                }
                val configured = CompletableDeferred<CameraCaptureSession>()
                dev.createCaptureSession(SessionConfiguration(
                    SessionConfiguration.SESSION_REGULAR, listOf(OutputConfiguration(preview), jpegOut), dispatcher.asExecutor(),
                    object : CameraCaptureSession.StateCallback() {
                        override fun onConfigured(s: CameraCaptureSession) { configured.complete(s) }
                        override fun onConfigureFailed(s: CameraCaptureSession) {
                            configured.completeExceptionally(IllegalStateException("Máy từ chối cấu hình ${opt.size}"))
                        }
                    },
                ))
                val session = withTimeout(8000) { configured.await() }

                // Chạy xem trước ẩn để lấy nét và đo sáng ổn định trước khi chụp
                val settled = CompletableDeferred<Unit>()
                val pv = dev.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                    addTarget(preview)
                    set(CaptureRequest.CONTROL_AF_MODE, afMode(ch))
                }
                var frames = 0
                session.setRepeatingRequest(pv.build(), object : CameraCaptureSession.CaptureCallback() {
                    override fun onCaptureCompleted(s: CameraCaptureSession, q: CaptureRequest, r: TotalCaptureResult) {
                        frames++
                        val ae = r.get(CaptureResult.CONTROL_AE_STATE)
                        val af = r.get(CaptureResult.CONTROL_AF_STATE)
                        val aeOk = ae == null || ae == CaptureResult.CONTROL_AE_STATE_CONVERGED || ae == CaptureResult.CONTROL_AE_STATE_FLASH_REQUIRED
                        val afOk = af == null || af == CaptureResult.CONTROL_AF_STATE_INACTIVE || af == CaptureResult.CONTROL_AF_STATE_PASSIVE_FOCUSED
                        if (frames > 12 && aeOk && afOk) settled.complete(Unit)
                    }
                }, handler)
                withTimeoutOrNull(3000) { settled.await() }

                val bytes = CompletableDeferred<Unit>()
                reader.setOnImageAvailableListener({ r ->
                    runCatching {
                        r.acquireNextImage().use { img ->
                            // Ghi thẳng byte JPEG của camera, không giải mã
                            file.outputStream().channel.use { ch -> ch.write(img.planes[0].buffer) }
                        }
                    }.onSuccess { bytes.complete(Unit) }.onFailure { bytes.completeExceptionally(it) }
                }, handler)
                val still = dev.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE).apply {
                    addTarget(reader.surface)
                    set(CaptureRequest.CONTROL_AF_MODE, afMode(ch))
                    set(CaptureRequest.JPEG_QUALITY, 100.toByte())
                    set(CaptureRequest.JPEG_ORIENTATION, jpegOrientation(ch, rotationDegrees))
                    set(CaptureRequest.NOISE_REDUCTION_MODE, CameraMetadata.NOISE_REDUCTION_MODE_HIGH_QUALITY.takeIf {
                        ch.get(CameraCharacteristics.NOISE_REDUCTION_AVAILABLE_NOISE_REDUCTION_MODES)?.contains(it) == true
                    } ?: CameraMetadata.NOISE_REDUCTION_MODE_FAST)
                    if (opt.maximumMode && Build.VERSION.SDK_INT >= 31) {
                        set(CaptureRequest.SENSOR_PIXEL_MODE, CameraMetadata.SENSOR_PIXEL_MODE_MAXIMUM_RESOLUTION)
                    }
                }
                session.stopRepeating()
                session.capture(still.build(), object : CameraCaptureSession.CaptureCallback() {
                    override fun onCaptureStarted(s: CameraCaptureSession, q: CaptureRequest, t: Long, f: Long) = onShutter()
                    override fun onCaptureFailed(s: CameraCaptureSession, q: CaptureRequest, f: CaptureFailure) {
                        bytes.completeExceptionally(IllegalStateException("Camera báo chụp thất bại (${f.reason})"))
                    }
                }, handler)
                withTimeout(25_000) { bytes.await() }
                file
            }
        } finally {
            runCatching { device?.close() }
            reader.close()
            preview.release()
            texture.release()
            thread.quitSafely()
        }
    }

    private fun afMode(ch: CameraCharacteristics): Int {
        val m = ch.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES) ?: intArrayOf()
        return if (CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_PICTURE in m) CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_PICTURE else CameraMetadata.CONTROL_AF_MODE_OFF
    }

    private fun jpegOrientation(ch: CameraCharacteristics, device: Int): Int {
        val s = ch.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 90
        val front = ch.get(CameraCharacteristics.LENS_FACING) == CameraMetadata.LENS_FACING_FRONT
        return ((if (front) s - device else s + device) + 360) % 360
    }

    companion object {
        /** Mọi kích thước JPEG lớn hơn mức thông thường, lớn nhất trước. */
        fun options(context: Context, front: Boolean = false): List<MaxResOption> {
            val m = context.getSystemService(CameraManager::class.java)
            return m.cameraIdList.flatMap { id ->
                val ch = runCatching { m.getCameraCharacteristics(id) }.getOrNull() ?: return@flatMap emptyList()
                if ((ch.get(CameraCharacteristics.LENS_FACING) == CameraMetadata.LENS_FACING_FRONT) != front) return@flatMap emptyList()
                val normal = CameraDiagnostic.maxJpeg(ch.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP), highRes = false)
                CameraDiagnostic.largeSizes(ch).map { (s, max) -> MaxResOption(id, s, max) }
                    .filter { normal == null || it.size.area() > normal.area() * 1.2 }
            }.sortedByDescending { it.size.area() }
        }

        /** Ống kính ẩn sau camera logic, mỗi ống một cỡ JPEG lớn nhất. Chỉ dùng để chẩn đoán. */
        fun physicalOptions(context: Context): List<MaxResOption> {
            val m = context.getSystemService(CameraManager::class.java)
            return m.cameraIdList.flatMap { id ->
                val hidden = runCatching { m.getCameraCharacteristics(id).physicalCameraIds }.getOrDefault(emptySet())
                hidden.mapNotNull { p ->
                    val s = runCatching { CameraDiagnostic.maxJpeg(m.getCameraCharacteristics(p).get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)) }.getOrNull()
                    s?.let { MaxResOption(id, it, false, p) }
                }
            }
        }
    }
}

fun Size.area(): Long = width.toLong() * height
