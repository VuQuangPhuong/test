@file:androidx.annotation.OptIn(androidx.camera.camera2.interop.ExperimentalCamera2Interop::class)

package com.vtp.shotcamera.camera

import android.annotation.SuppressLint
import android.content.Context
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.location.Location
import android.media.MediaActionSound
import android.util.Range
import android.util.Size
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.Camera2Interop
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

    /** Ống kính máy mở cho ứng dụng dưới dạng camera riêng. */
    var lenses: List<LensInfo> = emptyList()
        private set
    /** Ống kính nằm trong một camera gộp; máy tự chọn khi zoom, ứng dụng chỉ đọc được đang dùng ống nào. */
    private var inner: Map<String, List<LensInfo>> = emptyMap()
    private var bound: LensInfo? = null
    private val broken = HashSet<String>()

    private data class Live(val focal: Float?, val physicalId: String?, val focus: Float?)
    @Volatile private var live: Live? = null
    private val watch = object : CameraCaptureSession.CaptureCallback() {
        override fun onCaptureCompleted(s: CameraCaptureSession, q: CaptureRequest, r: TotalCaptureResult) {
            live = Live(r.get(CaptureResult.LENS_FOCAL_LENGTH), r.get(CaptureResult.LOGICAL_MULTI_CAMERA_ACTIVE_PHYSICAL_ID), r.get(CaptureResult.LENS_FOCUS_DISTANCE))
        }
    }

    var targetRotation: Int = android.view.Surface.ROTATION_0
        set(v) {
            field = v
            imageCapture?.targetRotation = v
            if (recording == null) videoCapture?.targetRotation = v
        }

    suspend fun bind(owner: LifecycleOwner, surface: Preview.SurfaceProvider, spec: BindSpec): BoundInfo {
        val p = provider ?: ProcessCameraProvider.awaitInstance(context).also { provider = it }
        if (lenses.isEmpty()) findLenses(p)
        require(lenses.isNotEmpty()) { "Máy không cho phép ứng dụng truy cập camera nào" }
        val lens = lenses.firstOrNull { it.id == spec.lensId } ?: main(spec.front)
        var selector = selector(lens)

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
        ).also { Camera2Interop.Extender(it).setSessionCaptureCallback(watch) }.build().also { it.surfaceProvider = surface }
        live = null; bound = lens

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
        // Thang zoom chung cho mọi ống cùng phía, tính theo ống chính
        val spans = usable(lens.front).mapNotNull { l ->
            runCatching { p.getCameraInfo(selector(l)).zoomState.value }.getOrNull()?.let { l to it.minZoomRatio * l.ratio..it.maxZoomRatio * l.ratio }
        }
        mainMinZoom = spans.firstOrNull { it.first.id == main(lens.front).id }?.second?.start ?: 1f
        return BoundInfo(
            lens, imageCapture?.resolutionInfo?.resolution, spans.minOfOrNull { it.second.start } ?: 1f, spans.maxOfOrNull { it.second.endInclusive } ?: 1f,
            camera!!.cameraInfo.hasFlashUnit(), uhdr, modes, qualities, chosen, fpsList, note,
        )
    }

    fun unbind() { provider?.unbindAll(); camera = null; imageCapture = null; videoCapture = null }

    private var mainMinZoom = 1f

    private fun selector(l: LensInfo) = CameraSelector.Builder().addCameraFilter { all ->
        all.filter { runCatching { Camera2CameraInfo.from(it).cameraId == l.id }.getOrDefault(false) }
    }.build()

    private fun main(front: Boolean) = lenses.firstOrNull { it.front == front } ?: lenses.first()
    private fun usable(front: Boolean) = lenses.filter { it.front == front && it.id !in broken }

    private fun findLenses(p: ProcessCameraProvider) {
        val m = context.getSystemService(CameraManager::class.java)
        val ids = p.availableCameraInfos.mapNotNull { runCatching { Camera2CameraInfo.from(it).cameraId }.getOrNull() }
        val all = ids.mapNotNull { id -> runCatching { describe(id, m.getCameraCharacteristics(id)) }.getOrNull() }
        fun scaled(l: LensInfo): LensInfo {
            val base = all.first { it.front == l.front }.eqFocal
            return l.copy(ratio = if (base != null && l.eqFocal != null) l.eqFocal / base else 1f)
        }
        inner = ids.associateWith { id ->
            runCatching { m.getCameraCharacteristics(id).physicalCameraIds }.getOrDefault(emptySet())
                .mapNotNull { q -> runCatching { scaled(describe(q, m.getCameraCharacteristics(q))) }.getOrNull() }
        }
        lenses = all.map(::scaled)
    }

    private fun describe(id: String, c: CameraCharacteristics): LensInfo {
        val front = c.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_FRONT
        val f = c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.firstOrNull()
        val s = c.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE)
        val eq = if (f != null && s != null) equivalentFocal(f, s.width, s.height) else null
        return LensInfo(id, front, lensName(front, eq), eq, f, 1f, c.get(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE) ?: 0f)
    }

    /** Độ phóng quang học đang thật sự dùng, đọc từ kết quả khung hình chứ không suy đoán. */
    private fun observed(): Float {
        val b = bound ?: return 1f
        val l = live ?: return b.ratio
        val parts = inner[b.id].orEmpty()
        parts.firstOrNull { it.id == l.physicalId }?.let { return it.ratio }
        val f = l.focal ?: return b.ratio
        if (b.focalMm == null || kotlin.math.abs(f - b.focalMm) < b.focalMm * 0.03f) return b.ratio
        return parts.firstOrNull { it.focalMm != null && kotlin.math.abs(it.focalMm - f) < f * 0.03f }?.ratio
            ?: (b.ratio * f / b.focalMm) // máy có đổi ống nhưng không công bố là ống nào: ước lượng theo tiêu cự
    }

    /** Ống kính nên dùng cho mức zoom [z]. */
    fun lensFor(z: Float): LensInfo? {
        val b = bound ?: return null
        return LensPicker.pick(z, usable(b.front), main(b.front), mainMinZoom, b, observed(), live?.focus)
    }

    /** Phần phóng to kỹ thuật số trong mức zoom [z]: 1 là hoàn toàn quang học, càng lớn ảnh càng mất nét. */
    fun digital(z: Float): Float = (z / observed()).coerceAtLeast(1f)

    /** Máy công bố ống này nhưng không mở được: bỏ qua cho tới lần mở ứng dụng sau. */
    fun exclude(id: String) { if (id != main(false).id && id != main(true).id) broken += id }

    /** Mô tả để hiện cho người dùng. */
    fun summary(front: Boolean): String {
        fun name(l: LensInfo) = l.label + (l.eqFocal?.let { " %.0f mm".format(it) } ?: "")
        val own = usable(front)
        val parts = own.flatMap { inner[it.id].orEmpty() }.filter { p -> own.none { it.id == p.id } }
        return "Máy mở cho VTP: " + own.joinToString { name(it) } + if (parts.isEmpty()) "" else ". Máy tự chuyển trong: " + parts.joinToString { name(it) }
    }

    fun active(): String = observed().let { o -> if (o > 1.3f) "ống tele %.1f×".format(o) else if (o < 0.9f) "ống góc rộng" else "ống chính" }

    /** Đặt lại zoom nếu camera đang ở mức khác với mức hiện trên màn hình. */
    fun syncZoom(r: Float) {
        val z = camera?.cameraInfo?.zoomState?.value ?: return
        val want = (r / (bound?.ratio ?: 1f)).coerceIn(z.minZoomRatio, z.maxZoomRatio)
        if (kotlin.math.abs(z.zoomRatio - want) > want * 0.02f) zoom(r)
    }

    /** [r] tính theo ống chính. */
    fun zoom(r: Float) {
        val z = camera?.cameraInfo?.zoomState?.value ?: return
        camera?.cameraControl?.setZoomRatio((r / (bound?.ratio ?: 1f)).coerceIn(z.minZoomRatio, z.maxZoomRatio))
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
