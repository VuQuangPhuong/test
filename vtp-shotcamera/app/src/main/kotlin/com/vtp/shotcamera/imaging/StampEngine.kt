package com.vtp.shotcamera.imaging

import android.app.ActivityManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapRegionDecoder
import android.graphics.Canvas
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.graphics.Rect
import androidx.exifinterface.media.ExifInterface
import com.vtp.shotcamera.jpeg.CancelledTranscodeException
import com.vtp.shotcamera.jpeg.JpegBandWriter
import com.vtp.shotcamera.jpeg.JpegStamper
import com.vtp.shotcamera.jpeg.Progress
import com.vtp.shotcamera.jpeg.UnsupportedJpegException
import com.vtp.shotcamera.watermark.MarkKind
import com.vtp.shotcamera.watermark.SceneOverlay
import com.vtp.shotcamera.watermark.WatermarkConfig
import com.vtp.shotcamera.watermark.WatermarkRenderer
import com.vtp.shotcamera.watermark.WatermarkValues
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.ByteArrayOutputStream
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.max

class NotEnoughMemoryException(message: String) : Exception(message)

data class ImageSize(val storedW: Int, val storedH: Int, val orientation: Int) {
    private val swapped get() = orientation in 5..8
    val width get() = if (swapped) storedH else storedW
    val height get() = if (swapped) storedW else storedH
}

/** Đóng watermark lên BẢN SAO ở đúng độ phân giải nguồn. File nguồn chỉ được mở để đọc. */
@Singleton
class StampEngine @Inject constructor(
    @param:ApplicationContext private val context: Context,
    private val renderer: WatermarkRenderer,
) {
    /** [lossless]: phần ảnh ngoài watermark không bị nén lại. */
    data class Outcome(val width: Int, val height: Int, val lossless: Boolean, val description: String)

    fun stamp(src: File, dst: File, cfg: WatermarkConfig, values: WatermarkValues, progress: Progress = Progress { true }): Outcome {
        val size = size(src)
        val head = ByteArray(12).also { b -> src.inputStream().use { it.read(b) } }
        val isJpeg = head[0] == 0xFF.toByte() && head[1] == 0xD8.toByte()
        val isPng = head[1] == 'P'.code.toByte() && head[2] == 'N'.code.toByte()
        val scene = renderer.layout(cfg, values, size.width, size.height)
        if (isJpeg) {
            try {
                val r = SceneOverlay(scene, size.orientation, size.storedW, size.storedH).use { ov ->
                    JpegStamper.stamp(src, dst, ov, progress, app1Override = { updateThumbnail(src, it, size, cfg, values) },
                        keepExtras = cfg.marks.none { it.kind == MarkKind.COVER })
                }
                val pct = 100.0 * (r.totalBlocks - r.touchedBlocks) / r.totalBlocks
                return Outcome(size.width, size.height, true,
                    "Giữ nguyên %.1f%% khối ảnh gốc, chỉ mã hóa lại vùng watermark%s".format(pct, if (r.gainMapKept) "; giữ dữ liệu HDR" else ""))
            } catch (_: UnsupportedJpegException) {
                // JPEG lũy tiến hoặc biến thể hiếm → đường dự phòng bên dưới
            }
        }
        if (isJpeg || isPng) {
            stampByRegions(src, dst, size, cfg, values, progress)
            return Outcome(size.width, size.height, false, "Mã hóa lại toàn ảnh JPEG 100 (4:4:4) vì nguồn không phải JPEG tuần tự")
        }
        return stampDecoded(src, dst, cfg, values, progress)
    }

    fun size(src: File): ImageSize {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(src.path, o)
        require(o.outWidth > 0) { "Không đọc được kích thước ảnh" }
        val orientation = if (o.outMimeType?.contains("hei") == true) 1 else {
            runCatching { ExifInterface(src).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) }.getOrDefault(1).coerceIn(1, 8)
        }
        return ImageSize(o.outWidth, o.outHeight, orientation)
    }

    /** Giải mã và mã hóa theo dải 32 MB, không bao giờ giữ trọn ảnh trong RAM. */
    private fun stampByRegions(src: File, dst: File, size: ImageSize, cfg: WatermarkConfig, values: WatermarkValues, progress: Progress) {
        val w = size.storedW
        val h = size.storedH
        @Suppress("DEPRECATION")
        val dec = BitmapRegionDecoder.newInstance(src.path, false) ?: error("Không giải mã được ảnh")
        val bandH = (8_000_000 / w / 16 * 16).coerceIn(16, 1024)
        val pixels = IntArray(w * bandH)
        val over = IntArray(w * bandH)
        val scene = renderer.layout(cfg, values, size.width, size.height)
        try {
            SceneOverlay(scene, size.orientation, w, h).use { ov ->
                dst.outputStream().use { out ->
                    val jw = JpegBandWriter(out, w, h, 100)
                    val opt = BitmapFactory.Options().apply {
                        inPreferredConfig = Bitmap.Config.ARGB_8888
                        inPreferredColorSpace = ColorSpace.get(ColorSpace.Named.SRGB)
                    }
                    var y = 0
                    while (y < h) {
                        if (!progress.update(y.toFloat() / h)) throw CancelledTranscodeException()
                        val rows = minOf(bandH, h - y)
                        val b = dec.decodeRegion(Rect(0, y, w, y + rows), opt) ?: error("Ảnh hỏng tại dòng $y")
                        b.getPixels(pixels, 0, w, 0, 0, w, rows)
                        b.recycle()
                        flattenOnWhite(pixels, w * rows)
                        if (ov.intersects(y, y + rows)) {
                            ov.render(y, rows, w, over)
                            blend(pixels, over, w * rows)
                        }
                        jw.writeBand(pixels, rows)
                        y += rows
                    }
                    jw.finish()
                }
            }
        } finally {
            dec.recycle()
        }
        copyExif(src, dst, size.orientation)
        progress.update(1f)
    }

    /** HEIC/HEIF/WebP/DNG: cần giải mã trọn ảnh nên kiểm tra RAM trước. */
    private fun stampDecoded(src: File, dst: File, cfg: WatermarkConfig, values: WatermarkValues, progress: Progress): Outcome {
        val b = decodeUpright(src)
        try {
            val scene = renderer.layout(cfg, values, b.width, b.height)
            scene.draw(Canvas(b))
            dst.outputStream().use { out ->
                val jw = JpegBandWriter(out, b.width, b.height, 100)
                val rows = 256
                val px = IntArray(b.width * rows)
                for (y in 0 until b.height step rows) {
                    if (!progress.update(y.toFloat() / b.height)) throw CancelledTranscodeException()
                    val n = minOf(rows, b.height - y)
                    b.getPixels(px, 0, b.width, 0, y, b.width, n)
                    jw.writeBand(px, n)
                }
                jw.finish()
            }
            copyExif(src, dst, 1)
            progress.update(1f)
            return Outcome(b.width, b.height, false, "Chuyển sang JPEG 100 (4:4:4) từ định dạng nguồn; dữ liệu HDR (nếu có) không giữ được")
        } finally {
            b.recycle()
        }
    }

    private fun decodeUpright(src: File): Bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(src)) { d, info, _ ->
        val need = info.size.width.toLong() * info.size.height * 4
        val mem = ActivityManager.MemoryInfo().also { context.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }
        if (need > mem.availMem - mem.threshold) {
            throw NotEnoughMemoryException("Ảnh ${info.size.width}×${info.size.height} cần ${need / 1_048_576} MB RAM. Ảnh gốc được giữ nguyên; hãy đóng bớt ứng dụng rồi thử lại, hoặc đặt camera lưu ảnh JPEG.")
        }
        d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        d.isMutableRequired = true
        d.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
    }

    /** Ảnh thu nhỏ cho giao diện và báo cáo, đúng chiều xem. */
    fun preview(open: () -> java.io.InputStream, maxSide: Int): Bitmap? = runCatching {
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(java.nio.ByteBuffer.wrap(open().use { it.readBytes() }))) { d, i, _ ->
            var s = 1
            while (max(i.size.width, i.size.height) / (s * 2) >= maxSide) s *= 2
            d.setTargetSampleSize(s)
            d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        }
    }.getOrNull()

    fun lightCopy(src: File, dst: File) {
        val b = ImageDecoder.decodeBitmap(ImageDecoder.createSource(src)) { d, i, _ ->
            val k = 2048f / max(i.size.width, i.size.height)
            if (k < 1f) d.setTargetSize((i.size.width * k).toInt().coerceAtLeast(1), (i.size.height * k).toInt().coerceAtLeast(1))
            d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        }
        dst.outputStream().use { b.compress(Bitmap.CompressFormat.JPEG, 88, it) }
        b.recycle()
    }

    /** Thay ảnh thu nhỏ nhúng trong EXIF để thư viện ảnh không hiện bản chưa đóng dấu. Giữ nguyên độ dài đoạn. */
    private fun updateThumbnail(src: File, app1: ByteArray, size: ImageSize, cfg: WatermarkConfig, values: WatermarkValues): ByteArray {
        val cover = cfg.marks.any { it.kind == MarkKind.COVER }
        try {
            val old = ExifInterface(src).thumbnailBytes ?: return app1
            val at = indexOf(app1, old)
            if (at < 0) return app1
            // Có vùng che mà không vẽ lại được ảnh thu nhỏ thì xóa trắng nó, không để lộ nội dung
            fun fallback() = if (cover) app1.copyOf().also { it.fill(0, at, at + old.size) } else app1
            val b = BitmapFactory.decodeByteArray(old, 0, old.size)?.copy(Bitmap.Config.ARGB_8888, true) ?: return fallback()
            val s = ImageSize(b.width, b.height, size.orientation)
            val c = Canvas(b)
            android.graphics.Matrix().also { com.vtp.shotcamera.watermark.storedToUpright(size.orientation, b.width, b.height).invert(it); c.concat(it) }
            renderer.layout(cfg, values, s.width, s.height).draw(c)
            for (q in listOf(85, 70, 55, 40, 25, 10)) {
                val o = ByteArrayOutputStream()
                b.compress(Bitmap.CompressFormat.JPEG, q, o)
                if (o.size() <= old.size) {
                    val out = app1.copyOf()
                    out.fill(0, at, at + old.size)
                    o.toByteArray().copyInto(out, at)
                    return out
                }
            }
            return fallback()
        } catch (e: Exception) {
            // Không cập nhật được ảnh thu nhỏ thì giữ nguyên EXIF
            if (cover) throw IllegalStateException("Không che được ảnh thu nhỏ trong EXIF", e)
        }
        return app1
    }

    companion object {
        private fun indexOf(a: ByteArray, b: ByteArray): Int {
            outer@ for (i in 0..a.size - b.size) {
                for (j in b.indices) if (a[i + j] != b[j]) continue@outer
                return i
            }
            return -1
        }

        private fun flattenOnWhite(p: IntArray, n: Int) {
            for (i in 0 until n) {
                val a = p[i] ushr 24
                if (a == 255) continue
                fun f(s: Int) = ((p[i] shr s and 255) * a + 255 * (255 - a)) / 255
                p[i] = (255 shl 24) or (f(16) shl 16) or (f(8) shl 8) or f(0)
            }
        }

        private fun blend(p: IntArray, o: IntArray, n: Int) {
            for (i in 0 until n) {
                val a = o[i] ushr 24
                if (a == 0) continue
                val d = p[i]
                val s = o[i]
                fun f(k: Int) = ((s shr k and 255) * a + (d shr k and 255) * (255 - a) + 127) / 255
                p[i] = (255 shl 24) or (f(16) shl 16) or (f(8) shl 8) or f(0)
            }
        }

        private val COPY_TAGS = listOf(
            ExifInterface.TAG_MAKE, ExifInterface.TAG_MODEL, ExifInterface.TAG_SOFTWARE, ExifInterface.TAG_DATETIME,
            ExifInterface.TAG_DATETIME_ORIGINAL, ExifInterface.TAG_DATETIME_DIGITIZED, ExifInterface.TAG_OFFSET_TIME,
            ExifInterface.TAG_OFFSET_TIME_ORIGINAL, ExifInterface.TAG_SUBSEC_TIME_ORIGINAL, ExifInterface.TAG_EXPOSURE_TIME,
            ExifInterface.TAG_F_NUMBER, ExifInterface.TAG_PHOTOGRAPHIC_SENSITIVITY, ExifInterface.TAG_FOCAL_LENGTH,
            ExifInterface.TAG_FOCAL_LENGTH_IN_35MM_FILM, ExifInterface.TAG_APERTURE_VALUE, ExifInterface.TAG_SHUTTER_SPEED_VALUE,
            ExifInterface.TAG_EXPOSURE_BIAS_VALUE, ExifInterface.TAG_METERING_MODE, ExifInterface.TAG_FLASH,
            ExifInterface.TAG_WHITE_BALANCE, ExifInterface.TAG_LENS_MAKE, ExifInterface.TAG_LENS_MODEL,
            ExifInterface.TAG_GPS_LATITUDE, ExifInterface.TAG_GPS_LATITUDE_REF, ExifInterface.TAG_GPS_LONGITUDE,
            ExifInterface.TAG_GPS_LONGITUDE_REF, ExifInterface.TAG_GPS_ALTITUDE, ExifInterface.TAG_GPS_ALTITUDE_REF,
            ExifInterface.TAG_GPS_TIMESTAMP, ExifInterface.TAG_GPS_DATESTAMP, ExifInterface.TAG_GPS_IMG_DIRECTION,
            ExifInterface.TAG_GPS_IMG_DIRECTION_REF,
        )

        private fun copyExif(src: File, dst: File, orientation: Int) {
            runCatching {
                val a = ExifInterface(src)
                val b = ExifInterface(dst)
                for (t in COPY_TAGS) a.getAttribute(t)?.let { b.setAttribute(t, it) }
                b.setAttribute(ExifInterface.TAG_ORIENTATION, orientation.toString())
                b.saveAttributes()
            }
        }
    }
}
