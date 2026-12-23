@file:androidx.annotation.OptIn(androidx.camera.camera2.interop.ExperimentalCamera2Interop::class)

package com.vtp.shotcamera.camera

import android.annotation.SuppressLint
import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraMetadata
import android.hardware.camera2.CaptureRequest
import android.location.Location
import android.media.MediaActionSound
import android.util.Range
import android.util.Size
import androidx.camera.camera2.interop.Camera2CameraControl
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.CaptureRequestOptions
import androidx.camera.core.AspectRatio
import androidx.camera.core.Camera
import androidx.camera.core.CameraInfo
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.MeteringPoint
import androidx.camera.core.Preview
import androidx.camera.core.UseCase
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.extensions.ExtensionMode
import androidx.camera.extensions.ExtensionsManager
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.lifecycle.awaitInstance
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.vtp.shotcamera.location.GeoFix
import kotlinx.coroutines.guava.await
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.File
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.math.max

data class LensInfo(val id: String, val front: Boolean, val label: String, val eqFocal: Float?, val maxJpeg: Size?)

/** Thông số chỉnh tay; null = để máy tự động. */
data class ProParams(
    val iso: Int? = null,
    val shutterNs: Long? = null,
    /** 0 = vô cực, 1 = gần nhất. */
    val focus: Float? = null,
    val wb: Int = CameraMetadata.CONTROL_AWB_MODE_AUTO,
    val ev: Int = 0,
    val lock: Boolean = false,
)

data class ProLimits(
    val iso: Range<Int>? = null,
    val shutterNs: Range<Long>? = null,
    val minFocus: Float = 0f,
    val wb: List<Int> = emptyList(),
    val ev: Range<Int> = Range(0, 0),
    val evStep: Float = 0f,
)

enum class Enhance(val label: String, val mode: Int) {
    NONE("Tắt", ExtensionMode.NONE), AUTO("Tự động", ExtensionMode.AUTO), HDR("HDR", ExtensionMode.HDR), NIGHT("Đêm", ExtensionMode.NIGHT)
}

data class BindSpec(
    val video: Boolean = false,
    val lensId: String? = null,
    val front: Boolean = false,
    val wide16x9: Boolean = false,
    val ultraHdr: Boolean = false,
    val enhance: Enhance = Enhance.NONE,
    val quality: Quality = Quality.UHD,
    val fps: Int = 30,
)

data class BoundInfo(
    val lens: LensInfo?,
    val captureSize: Size?,
    val minZoom: Float,
    val maxZoom: Float,
    val hasFlash: Boolean,
    val ultraHdrAvailable: Boolean,
    val enhanceModes: List<Enhance>,
    val limits: ProLimits,
    val qualities: List<Quality>,
    val quality: Quality?,
    val fps: List<Int>,
    val note: String? = null,
)

/** Chỉ dùng trên luồng chính, sống cùng màn hình camera. */
class CameraController(private val context: Context) {
    private var provider: ProcessCameraProvider? = null
    private var extensions: ExtensionsManager? = null
    var camera: Camera? = null
        private set
    private var imageCapture: ImageCapture? = null
    private var videoCapture: VideoCapture<Recorder>? = null
    private var recording: Recording? = null
    private val sound by lazy { MediaActionSound().apply { load(MediaActionSound.SHUTTER_CLICK) } }
    private var limits = ProLimits()

    var lenses: List<LensInfo> = emptyList()
        private set

    var targetRotation: Int = android.view.Surface.ROTATION_0
        set(v) {
            field = v
            imageCapture?.targetRotation = v
            if (recording == null) videoCapture?.targetRotation = v
        }

    suspend fun bind(owner: LifecycleOwner, surface: Preview.SurfaceProvider, spec: BindSpec): BoundInfo {
        val p = provider ?: ProcessCameraProvider.awaitInstance(context).also { provider = it }
        if (lenses.isEmpty()) lenses = p.availableCameraInfos.mapNotNull(::describe)
        require(lenses.isNotEmpty()) { "Máy không cho phép ứng dụng truy cập camera nào" }
        val lens = lenses.firstOrNull { it.id == spec.lensId }
            ?: lenses.firstOrNull { it.front == spec.front } ?: lenses.first()
        var selector = CameraSelector.Builder().addCameraFilter { all ->
            all.filter { runCatching { Camera2CameraInfo.from(it).cameraId == lens.id }.getOrDefault(false) }
        }.build()

        // Chế độ xử lý của hãng (HDR/Đêm) qua CameraX Extensions, chỉ khi máy công bố hỗ trợ
        val ext = extensions ?: runCatching { ExtensionsManager.getInstanceAsync(context, p).await() }.getOrNull().also { extensions = it }
        val modes = Enhance.entries.filter { it == Enhance.NONE || (!spec.video && ext != null && runCatching { ext.isExtensionAvailable(selector, it.mode) }.getOrDefault(false)) }
        val enhance = spec.enhance.takeIf { it in modes } ?: Enhance.NONE
        if (enhance != Enhance.NONE) selector = ext!!.getExtensionEnabledCameraSelector(selector, enhance.mode)

        val info = p.getCameraInfo(selector)
        val uhdr = runCatching { ImageCapture.OUTPUT_FORMAT_JPEG_ULTRA_HDR in ImageCapture.getImageCaptureCapabilities(info).supportedOutputFormats }.getOrDefault(false)
        val ratio = if (spec.wide16x9 || spec.video) AspectRatio.RATIO_16_9 else AspectRatio.RATIO_4_3
        val preview = Preview.Builder().setResolutionSelector(
            ResolutionSelector.Builder().setAspectRatioStrategy(AspectRatioStrategy(ratio, AspectRatioStrategy.FALLBACK_RULE_AUTO)).build(),
        ).build().also { it.surfaceProvider = surface }

        val caps = Recorder.getVideoCapabilities(info)
        val qualities = caps.getSupportedQualities(androidx.camera.core.DynamicRange.SDR)
        var chosen: Quality? = null
        val fpsList = info.supportedFrameRateRanges.map { it.upper }.distinct().filter { it == 24 || it == 30 || it == 60 }.sorted()

        fun photo(maxRes: Boolean) = ImageCapture.Builder()
            .setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY)
            .setJpegQuality(100)
            .setTargetRotation(targetRotation)
            .setResolutionSelector(
                ResolutionSelector.Builder()
                    .setAspectRatioStrategy(AspectRatioStrategy(ratio, AspectRatioStrategy.FALLBACK_RULE_AUTO))
                    .setResolutionStrategy(ResolutionStrategy.HIGHEST_AVAILABLE_STRATEGY)
                    .setAllowedResolutionMode(
                        if (maxRes) ResolutionSelector.PREFER_HIGHER_RESOLUTION_OVER_CAPTURE_RATE
                        else ResolutionSelector.PREFER_CAPTURE_RATE_OVER_HIGHER_RESOLUTION,
                    ).build(),
            )
            .apply { if (spec.ultraHdr && uhdr) setOutputFormat(ImageCapture.OUTPUT_FORMAT_JPEG_ULTRA_HDR) }
            .build()

        fun video(fps: Int): VideoCapture<Recorder> {
            chosen = spec.quality.takeIf { it in qualities } ?: qualities.firstOrNull()
            val rec = Recorder.Builder().setQualitySelector(
                QualitySelector.from(chosen ?: Quality.HD, FallbackStrategy.lowerQualityOrHigherThan(Quality.HD)),
            ).build()
            return VideoCapture.Builder(rec).setTargetRotation(targetRotation).setVideoStabilizationEnabled(caps.isStabilizationSupported)
                .apply { if (fps in fpsList && fps != 30) setTargetFrameRate(Range(fps, fps)) }.build()
        }

        fun tryBind(u: UseCase): Camera { p.unbindAll(); return p.bindToLifecycle(owner, selector, preview, u) }

        var note: String? = null
        imageCapture = null; videoCapture = null
        camera = if (spec.video) {
            try {
                tryBind(video(spec.fps).also { videoCapture = it })
            } catch (e: IllegalArgumentException) {
                note = "Máy không cho quay ${spec.fps} fps ở chất lượng này, đang dùng 30 fps"
                tryBind(video(30).also { videoCapture = it })
            }
        } else {
            try {
                tryBind(photo(true).also { imageCapture = it })
            } catch (e: IllegalArgumentException) {
                note = "Máy không cho dùng độ phân giải cao nhất kèm xem trước, đang dùng mức cao kế tiếp"
                tryBind(photo(false).also { imageCapture = it })
            }
        }
        limits = readLimits(info)
        val z = camera!!.cameraInfo.zoomState.value
        return BoundInfo(
            lens, imageCapture?.resolutionInfo?.resolution, z?.minZoomRatio ?: 1f, z?.maxZoomRatio ?: 1f,
            camera!!.cameraInfo.hasFlashUnit(), uhdr, modes, limits, qualities, chosen, fpsList, note,
        )
    }

    fun unbind() { provider?.unbindAll(); camera = null; imageCapture = null; videoCapture = null }

    private fun describe(i: CameraInfo): LensInfo? = runCatching {
        val c = Camera2CameraInfo.from(i)
        val front = i.lensFacing == CameraSelector.LENS_FACING_FRONT
        val f = c.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.firstOrNull()
        val s = c.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE)
        val eq = if (f != null && s != null) equivalentFocal(f, s.width, s.height) else null
        LensInfo(c.cameraId, front, lensName(front, eq), eq, CameraDiagnostic.maxJpeg(c.getCameraCharacteristic(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)))
    }.getOrNull()

    private fun readLimits(i: CameraInfo): ProLimits {
        val c = Camera2CameraInfo.from(i)
        val manual = c.getCameraCharacteristic(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES)
            ?.contains(CameraMetadata.REQUEST_AVAILABLE_CAPABILITIES_MANUAL_SENSOR) == true
        return ProLimits(
            if (manual) c.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_SENSITIVITY_RANGE) else null,
            if (manual) c.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_EXPOSURE_TIME_RANGE) else null,
            c.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE) ?: 0f,
            c.getCameraCharacteristic(CameraCharacteristics.CONTROL_AWB_AVAILABLE_MODES)?.toList().orEmpty(),
            i.exposureState.exposureCompensationRange, i.exposureState.exposureCompensationStep.toFloat(),
        )
    }

    fun applyPro(p: ProParams) {
        val cam = camera ?: return
        val b = CaptureRequestOptions.Builder()
        val manualExposure = limits.iso != null && (p.iso != null || p.shutterNs != null)
        if (manualExposure) {
            b.setCaptureRequestOption(CaptureRequest.CONTROL_AE_MODE, CameraMetadata.CONTROL_AE_MODE_OFF)
            b.setCaptureRequestOption(CaptureRequest.SENSOR_SENSITIVITY, limits.iso!!.clamp(p.iso ?: 200))
            b.setCaptureRequestOption(CaptureRequest.SENSOR_EXPOSURE_TIME, limits.shutterNs!!.clamp(p.shutterNs ?: 10_000_000L))
        } else if (p.lock) {
            b.setCaptureRequestOption(CaptureRequest.CONTROL_AE_LOCK, true)
        }
        if (p.focus != null && limits.minFocus > 0) {
            b.setCaptureRequestOption(CaptureRequest.CONTROL_AF_MODE, CameraMetadata.CONTROL_AF_MODE_OFF)
            b.setCaptureRequestOption(CaptureRequest.LENS_FOCUS_DISTANCE, p.focus * p.focus * limits.minFocus)
        }
        if (p.wb != CameraMetadata.CONTROL_AWB_MODE_AUTO) b.setCaptureRequestOption(CaptureRequest.CONTROL_AWB_MODE, p.wb)
        Camera2CameraControl.from(cam.cameraControl).setCaptureRequestOptions(b.build())
        if (!manualExposure) cam.cameraControl.setExposureCompensationIndex(limits.ev.clamp(p.ev))
    }

    fun zoom(r: Float) {
        val z = camera?.cameraInfo?.zoomState?.value ?: return
        camera?.cameraControl?.setZoomRatio(r.coerceIn(z.minZoomRatio, z.maxZoomRatio))
    }

    fun focus(p: MeteringPoint, hold: Boolean) {
        val b = FocusMeteringAction.Builder(p, FocusMeteringAction.FLAG_AF or FocusMeteringAction.FLAG_AE or FocusMeteringAction.FLAG_AWB)
        if (hold) b.disableAutoCancel() else b.setAutoCancelDuration(4, java.util.concurrent.TimeUnit.SECONDS)
        camera?.cameraControl?.startFocusAndMetering(b.build())
    }

    fun flash(mode: Int) { imageCapture?.flashMode = mode }
    fun torch(on: Boolean) { camera?.cameraControl?.enableTorch(on) }

    /** Trả về file JPEG do camera xuất ra; CameraX chỉ ghi thêm EXIF hướng và GPS, không nén lại. */
    /** [late] nhận ảnh về sau khi nơi gọi đã thôi chờ, để không bỏ sót tấm nào. */
    suspend fun takePhoto(file: File, fix: GeoFix?, playSound: Boolean, late: (File) -> Unit): File {
        val ic = imageCapture ?: error("Camera chưa sẵn sàng")
        val meta = ImageCapture.Metadata().apply {
            if (fix != null) location = Location("vtp").apply {
                latitude = fix.lat; longitude = fix.lng; time = fix.time
                fix.altitude?.let { altitude = it }
                fix.accuracy?.let { accuracy = it }
            }
        }
        return suspendCancellableCoroutine { c ->
            ic.takePicture(
                ImageCapture.OutputFileOptions.Builder(file).setMetadata(meta).build(), ContextCompat.getMainExecutor(context),
                object : ImageCapture.OnImageSavedCallback {
                    override fun onCaptureStarted() { if (playSound) sound.play(MediaActionSound.SHUTTER_CLICK) }
                    override fun onImageSaved(r: ImageCapture.OutputFileResults) { if (c.isActive) c.resume(file) else late(file) }
                    override fun onError(e: ImageCaptureException) { if (c.isActive) c.resumeWithException(e) }
                },
            )
        }
    }

    @SuppressLint("MissingPermission")
    fun startVideo(file: File, audio: Boolean, onEvent: (VideoRecordEvent) -> Unit) {
        val vc = videoCapture ?: error("Camera chưa sẵn sàng")
        recording = vc.output.prepareRecording(context, FileOutputOptions.Builder(file).build())
            .apply { if (audio) withAudioEnabled() }
            .start(ContextCompat.getMainExecutor(context)) {
                if (it is VideoRecordEvent.Finalize) recording = null
                onEvent(it)
            }
    }

    fun pauseVideo() { recording?.pause() }
    fun resumeVideo() { recording?.resume() }
    fun stopVideo() { recording?.stop() }

    companion object {
        fun equivalentFocal(f: Float, w: Float, h: Float) = f * 43.27f / kotlin.math.hypot(w, h)

        fun lensName(front: Boolean, eq: Float?) = when {
            front -> "Trước"
            eq == null -> "Sau"
            eq < 20 -> "Góc rộng"
            eq > 45 -> "Tele"
            else -> "Chính"
        }
    }
}

val Quality.label: String
    get() = when (this) { Quality.UHD -> "4K"; Quality.FHD -> "Full HD"; Quality.HD -> "HD"; Quality.SD -> "SD"; else -> "?" }

fun Size.megapixels(): String = max(1, Math.round(width.toLong() * height / 1e6).toInt()).toString() + " MP"
