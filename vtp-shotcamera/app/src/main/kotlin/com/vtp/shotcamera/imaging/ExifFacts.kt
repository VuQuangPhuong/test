package com.vtp.shotcamera.imaging

import androidx.exifinterface.media.ExifInterface
import java.io.File
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/** Dữ liệu gốc đọc từ EXIF; trường nào thiếu thì là null, không suy đoán. */
data class ExifFacts(
    val takenAt: Long?,
    val lat: Double?,
    val lng: Double?,
    val altitude: Double?,
    val heading: Float?,
    val make: String?,
    val model: String?,
    val iso: String?,
    val exposure: Double?,
    val aperture: Double?,
    val focal: Double?,
    val focal35: String?,
) {
    fun summary(): List<Pair<String, String>> = listOfNotNull(
        listOfNotNull(make, model).joinToString(" ").takeIf { it.isNotBlank() }?.let { "Thiết bị" to it },
        iso?.let { "ISO" to it },
        exposure?.takeIf { it > 0 }?.let { "Tốc độ màn trập" to if (it < 0.5) "1/%.0f s".format(1 / it) else "%.1f s".format(it) },
        aperture?.takeIf { it > 0 }?.let { "Khẩu độ" to "f/%.1f".format(it) },
        focal?.takeIf { it > 0 }?.let { "Tiêu cự" to "%.1f mm".format(it) + (focal35?.takeIf { f -> f != "0" }?.let { f -> " (tương đương $f mm)" } ?: "") },
    )

    companion object {
        private val FMT = DateTimeFormatter.ofPattern("yyyy:MM:dd HH:mm:ss")

        fun read(f: File): ExifFacts? = runCatching {
            val e = ExifInterface(f)
            val raw = e.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL) ?: e.getAttribute(ExifInterface.TAG_DATETIME)
            val off = e.getAttribute(ExifInterface.TAG_OFFSET_TIME_ORIGINAL) ?: e.getAttribute(ExifInterface.TAG_OFFSET_TIME)
            val at = raw?.let {
                runCatching {
                    val z = off?.let { o -> runCatching { ZoneOffset.of(o) }.getOrNull() } ?: ZoneId.systemDefault()
                    LocalDateTime.parse(it.trim(), FMT).atZone(z).toInstant().toEpochMilli()
                }.getOrNull()
            }
            // Máy ảnh ghi (0,0) khi chưa có tín hiệu GPS
            val ll = e.latLong?.takeIf { it[0] != 0.0 || it[1] != 0.0 }
            fun d(t: String) = e.getAttributeDouble(t, Double.NaN).takeUnless { it.isNaN() }
            ExifFacts(
                at, ll?.get(0), ll?.get(1),
                if (ll != null) e.getAltitude(Double.NaN).takeUnless { it.isNaN() } else null,
                d(ExifInterface.TAG_GPS_IMG_DIRECTION)?.toFloat(),
                e.getAttribute(ExifInterface.TAG_MAKE)?.trim(), e.getAttribute(ExifInterface.TAG_MODEL)?.trim(),
                e.getAttribute(ExifInterface.TAG_PHOTOGRAPHIC_SENSITIVITY), d(ExifInterface.TAG_EXPOSURE_TIME),
                d(ExifInterface.TAG_F_NUMBER), d(ExifInterface.TAG_FOCAL_LENGTH), e.getAttribute(ExifInterface.TAG_FOCAL_LENGTH_IN_35MM_FILM),
            )
        }.getOrNull()
    }
}
