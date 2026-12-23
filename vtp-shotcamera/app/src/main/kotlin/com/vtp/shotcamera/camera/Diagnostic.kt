package com.vtp.shotcamera.camera

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.graphics.ImageFormat
import android.hardware.camera2.CameraCharacteristics as CC
import android.hardware.camera2.CameraExtensionCharacteristics
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CameraMetadata as CM
import android.hardware.camera2.params.StreamConfigurationMap
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.MediaStore
import android.util.Size
import kotlinx.serialization.Serializable

@Serializable
data class CameraReport(
    val id: String,
    val physicalOf: String? = null,
    val facing: String,
    val role: String,
    val equivalentFocalMm: Float?,
    val hardwareLevel: String,
    val logicalMultiCamera: Boolean,
    val physicalIds: List<String>,
    val pixelArray: String?,
    val activeArray: String?,
    val pixelArrayMaximum: String?,
    val focalLengths: List<Float>,
    val apertures: List<Float>,
    val opticalStabilization: Boolean,
    val videoStabilization: Boolean,
    val raw: Boolean,
    val manualSensor: Boolean,
    val ultraHighResolutionSensor: Boolean,
    val zoomRatio: String?,
    val focusModes: List<String>,
    val fpsRanges: List<String>,
    val jpegSizes: List<String>,
    val jpegHighResolutionSizes: List<String>,
    val jpegMaximumResolutionSizes: List<String>,
    val vendorExtensions: List<String>,
)

@Serializable
data class CaptureTest(val cameraId: String, val engine: String, val requested: String, val actual: String?, val bytes: Long, val millis: Long, val ok: Boolean, val error: String? = null,
    val focalMm: Double? = null, val focal35: String? = null, val aperture: Double? = null, val iso: String? = null, val exposureSec: Double? = null,
    val jpegQuality: Int? = null, val subsampling: String? = null, val ultraHdr: Boolean = false)

/** Đặc điểm kỹ thuật của ảnh do camera máy vừa chụp. Không ghi tên file, ngày giờ hay vị trí. */
@Serializable
data class GalleryPhoto(val mime: String, val width: Int, val height: Int, val bytes: Long, val make: String?, val focalMm: Double?, val focal35: String?, val iso: String?, val exposureSec: Double?,
    val jpegQuality: Int?, val subsampling: String?, val progressive: Boolean?, val ultraHdr: Boolean?, val losslessStampable: Boolean)

@Serializable
data class DeviceReport(
    val app: String,
    val createdAt: String,
    val manufacturer: String,
    val model: String,
    val android: String,
    val sdk: Int,
    val build: String,
    val defaultCameraApp: String,
    val ramTotalMb: Long,
    val ramAvailableMb: Long,
    val storageFreeMb: Long,
    /** Thông số nhà sản xuất công bố – chỉ để tham chiếu, KHÔNG phải kết quả đo. */
    val referenceHardware: List<String>,
    /** Android API công bố cho ứng dụng bên thứ ba. */
    val declaredByApi: List<CameraReport>,
    val testedSuccessfully: List<CaptureTest>,
    val testedFailed: List<CaptureTest>,
    val notSupported: List<String>,
    val notTested: List<String>,
    /** Ảnh mới nhất trong DCIM; null nghĩa là chưa được cấp quyền Ảnh. */
    val recentCameraPhotos: List<GalleryPhoto>?,
)

class CameraDiagnostic(private val context: Context) {
    private val manager = context.getSystemService(CameraManager::class.java)

    fun report(tests: List<CaptureTest>, photos: List<GalleryPhoto>?, appVersion: String, now: String): DeviceReport {
        val cams = cameras()
        val mem = ActivityManager.MemoryInfo().also { context.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }
        val back = cams.filter { it.facing == "BACK" }
        val none = buildList {
            if (back.none { it.jpegMaximumResolutionSizes.isNotEmpty() || it.jpegHighResolutionSizes.isNotEmpty() }) add("Chụp vượt độ phân giải tiêu chuẩn từ ứng dụng bên thứ ba (dùng camera HONOR chế độ HIGH-RES)")
            if (cams.none { it.raw }) add("RAW")
            if (cams.none { it.manualSensor }) add("ISO / tốc độ màn trập chỉnh tay")
            if (cams.none { it.vendorExtensions.isNotEmpty() }) add("HDR/Đêm của hãng qua Camera Extensions")
            if (cams.none { it.opticalStabilization }) add("OIS (không được công bố qua API)")
        }
        val tested = tests.map { it.cameraId }.toSet()
        val isHonor400Pro = Build.MANUFACTURER.equals("HONOR", true)
        return DeviceReport(
            "VTP ShotCamera $appVersion", now, Build.MANUFACTURER, Build.MODEL, Build.VERSION.RELEASE, Build.VERSION.SDK_INT, Build.DISPLAY, defaultCamera(),
            mem.totalMem shr 20, mem.availMem shr 20, StatFs(Environment.getDataDirectory().path).availableBytes shr 20,
            if (isHonor400Pro) listOf(
                "HONOR 400 Pro: chính 200MP f/1.9 OIS; tele 50MP f/2.4 OIS 3x; góc rộng 12MP f/2.2; trước 50MP; ảnh tối đa 16384×12288; video tối đa 3840×2160",
            ) else emptyList(),
            cams, tests.filter { it.ok }, tests.filterNot { it.ok }, none,
            cams.filter { it.physicalOf == null && it.id !in tested }.map { "Chụp thử camera ${it.id} (${it.role})" },
            photos,
        )
    }

    private fun defaultCamera(): String {
        val pm = context.packageManager
        val pkg = Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA).resolveActivity(pm)?.packageName ?: return "không tìm thấy"
        return pkg + " " + runCatching { pm.getPackageInfo(pkg, 0).versionName }.getOrNull().orEmpty()
    }

    fun cameras(): List<CameraReport> = manager.cameraIdList.flatMap { id ->
        val c = manager.getCameraCharacteristics(id)
        // Camera vật lý ẩn sau camera logic thường không có trong cameraIdList
        val hidden = c.physicalCameraIds.filter { it !in manager.cameraIdList }
        listOf(describe(id, null, c)) + hidden.mapNotNull { p -> runCatching { describe(p, id, manager.getCameraCharacteristics(p)) }.getOrNull() }
    }

    private fun describe(id: String, parent: String?, c: CC): CameraReport {
        val caps = c.get(CC.REQUEST_AVAILABLE_CAPABILITIES)?.toSet().orEmpty()
        val map = c.get(CC.SCALER_STREAM_CONFIGURATION_MAP)
        val focal = c.get(CC.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.toList().orEmpty()
        val phys = c.get(CC.SENSOR_INFO_PHYSICAL_SIZE)
        val eq = if (focal.isNotEmpty() && phys != null) CameraController.equivalentFocal(focal.first(), phys.width, phys.height) else null
        val front = c.get(CC.LENS_FACING) == CM.LENS_FACING_FRONT
        val ext = if (Build.VERSION.SDK_INT >= 31 && parent == null) runCatching {
            manager.getCameraExtensionCharacteristics(id).supportedExtensions.map {
                when (it) {
                    CameraExtensionCharacteristics.EXTENSION_AUTOMATIC -> "AUTO"
                    CameraExtensionCharacteristics.EXTENSION_HDR -> "HDR"
                    CameraExtensionCharacteristics.EXTENSION_NIGHT -> "NIGHT"
                    CameraExtensionCharacteristics.EXTENSION_BOKEH -> "BOKEH"
                    else -> "EXT_$it"
                }
            }
        }.getOrDefault(emptyList()) else emptyList()
        return CameraReport(
            id, parent, when (c.get(CC.LENS_FACING)) { CM.LENS_FACING_FRONT -> "FRONT"; CM.LENS_FACING_BACK -> "BACK"; else -> "EXTERNAL" },
            CameraController.lensName(front, eq), eq,
            when (c.get(CC.INFO_SUPPORTED_HARDWARE_LEVEL)) {
                CM.INFO_SUPPORTED_HARDWARE_LEVEL_LEGACY -> "LEGACY"; CM.INFO_SUPPORTED_HARDWARE_LEVEL_LIMITED -> "LIMITED"
                CM.INFO_SUPPORTED_HARDWARE_LEVEL_FULL -> "FULL"; CM.INFO_SUPPORTED_HARDWARE_LEVEL_3 -> "LEVEL_3"; else -> "EXTERNAL"
            },
            CM.REQUEST_AVAILABLE_CAPABILITIES_LOGICAL_MULTI_CAMERA in caps, c.physicalCameraIds.toList(),
            c.get(CC.SENSOR_INFO_PIXEL_ARRAY_SIZE)?.toString(), c.get(CC.SENSOR_INFO_ACTIVE_ARRAY_SIZE)?.let { "${it.width()}x${it.height()}" },
            if (Build.VERSION.SDK_INT >= 31) c.get(CC.SENSOR_INFO_PIXEL_ARRAY_SIZE_MAXIMUM_RESOLUTION)?.toString() else null,
            focal, c.get(CC.LENS_INFO_AVAILABLE_APERTURES)?.toList().orEmpty(),
            c.get(CC.LENS_INFO_AVAILABLE_OPTICAL_STABILIZATION)?.contains(CM.LENS_OPTICAL_STABILIZATION_MODE_ON) == true,
            c.get(CC.CONTROL_AVAILABLE_VIDEO_STABILIZATION_MODES)?.any { it != CM.CONTROL_VIDEO_STABILIZATION_MODE_OFF } == true,
            CM.REQUEST_AVAILABLE_CAPABILITIES_RAW in caps, CM.REQUEST_AVAILABLE_CAPABILITIES_MANUAL_SENSOR in caps,
            Build.VERSION.SDK_INT >= 31 && CM.REQUEST_AVAILABLE_CAPABILITIES_ULTRA_HIGH_RESOLUTION_SENSOR in caps,
            if (Build.VERSION.SDK_INT >= 30) c.get(CC.CONTROL_ZOOM_RATIO_RANGE)?.toString() else c.get(CC.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM)?.let { "[1.0, $it]" },
            c.get(CC.CONTROL_AF_AVAILABLE_MODES)?.map { AF.getOrElse(it) { _ -> "AF_$it" } }.orEmpty(),
            c.get(CC.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES)?.map { it.toString() }.orEmpty(),
            map?.getOutputSizes(ImageFormat.JPEG).orEmpty().map { it.toString() },
            map?.getHighResolutionOutputSizes(ImageFormat.JPEG).orEmpty().map { it.toString() },
            maximumSizes(c).map { it.toString() }, ext,
        )
    }

    companion object {
        private val AF = listOf("OFF", "AUTO", "MACRO", "CONTINUOUS_VIDEO", "CONTINUOUS_PICTURE", "EDOF")

        private fun maximumSizes(c: CC): List<Size> = if (Build.VERSION.SDK_INT >= 31) {
            val m = c.get(CC.SCALER_STREAM_CONFIGURATION_MAP_MAXIMUM_RESOLUTION)
            (m?.getOutputSizes(ImageFormat.JPEG).orEmpty().toList() + m?.getHighResolutionOutputSizes(ImageFormat.JPEG).orEmpty()).distinct()
        } else emptyList()

        /** Kích thước chỉ có ở chế độ tốc độ thấp hoặc chế độ pixel tối đa; Boolean = cần chế độ pixel tối đa. */
        fun largeSizes(c: CC): List<Pair<Size, Boolean>> =
            c.get(CC.SCALER_STREAM_CONFIGURATION_MAP)?.getHighResolutionOutputSizes(ImageFormat.JPEG).orEmpty().map { it to false } +
                maximumSizes(c).map { it to true }

        fun maxJpeg(m: StreamConfigurationMap?, highRes: Boolean = true): Size? =
            (m?.getOutputSizes(ImageFormat.JPEG).orEmpty().toList() + (if (highRes) m?.getHighResolutionOutputSizes(ImageFormat.JPEG).orEmpty().toList() else emptyList()))
                .maxByOrNull { it.area() }
    }
}
