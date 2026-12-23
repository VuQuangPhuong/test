package com.vtp.shotcamera.location

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.PI
import kotlin.math.asinh
import kotlin.math.floor
import kotlin.math.tan

/** Bản đồ thu nhỏ từ OpenStreetMap; chỉ chạy khi mẫu watermark bật bản đồ. Kết quả được lưu đệm. */
@Singleton
class MapTiles @Inject constructor(@param:ApplicationContext private val context: Context) {
    private val dir get() = File(context.filesDir, "maps").apply { mkdirs() }

    /** Trả về đường dẫn ảnh bản đồ, hoặc "" nếu không có mạng. */
    suspend fun snapshot(lat: Double, lng: Double): String = withContext(Dispatchers.IO) {
        val f = File(dir, "%.4f_%.4f.png".format(java.util.Locale.US, lat, lng))
        if (f.exists()) return@withContext f.path
        runCatching {
            val (px, py) = pixel(lat, lng)
            val size = 512
            val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val c = Canvas(out)
            val x0 = px - size / 2
            val y0 = py - size / 2
            for (tx in floor(x0 / 256).toInt()..floor((x0 + size) / 256).toInt()) for (ty in floor(y0 / 256).toInt()..floor((y0 + size) / 256).toInt()) {
                c.drawBitmap(tile(tx, ty), (tx * 256 - x0).toFloat(), (ty * 256 - y0).toFloat(), null)
            }
            val p = Paint(Paint.ANTI_ALIAS_FLAG)
            val m = size / 2f
            val pin = Path().apply { moveTo(m, m); cubicTo(m - 34, m - 40, m - 28, m - 84, m, m - 84); cubicTo(m + 28, m - 84, m + 34, m - 40, m, m); close() }
            p.color = 0xFFFF8A00.toInt(); c.drawPath(pin, p)
            p.color = Color.WHITE; c.drawCircle(m, m - 54, 12f, p)
            // Ghi nguồn theo điều khoản của OpenStreetMap
            p.color = 0xD0FFFFFF.toInt(); c.drawRect(0f, size - 30f, size.toFloat(), size.toFloat(), p)
            p.color = 0xFF333333.toInt(); p.textSize = 21f; c.drawText("© OpenStreetMap contributors", 8f, size - 8f, p)
            f.outputStream().use { out.compress(Bitmap.CompressFormat.PNG, 100, it) }
            f.path
        }.getOrDefault("")
    }

    private fun tile(x: Int, y: Int): Bitmap {
        val con = URL("https://tile.openstreetmap.org/$ZOOM/$x/$y.png").openConnection() as HttpURLConnection
        con.setRequestProperty("User-Agent", "VTPShotCamera/1.0 (Android; com.vtp.shotcamera)")
        con.connectTimeout = 4000
        con.readTimeout = 4000
        return con.inputStream.use { BitmapFactory.decodeStream(it) } ?: error("tile")
    }

    companion object {
        const val ZOOM = 16

        fun pixel(lat: Double, lng: Double): Pair<Double, Double> {
            val n = 256.0 * (1 shl ZOOM)
            return (lng + 180) / 360 * n to (1 - asinh(tan(lat * PI / 180)) / PI) / 2 * n
        }
    }
}
