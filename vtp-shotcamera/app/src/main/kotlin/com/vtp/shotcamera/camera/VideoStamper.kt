@file:androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)

package com.vtp.shotcamera.camera

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.TextureOverlay
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import com.vtp.shotcamera.watermark.WatermarkScene
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/** Tạo bản video có watermark bằng Media3 (bộ mã hóa phần cứng). Video gốc không bị đụng tới. */
class VideoStamper(private val context: Context) {
    data class Info(val width: Int, val height: Int, val durationMs: Long, val bitrate: Int)

    fun info(f: File): Info = MediaMetadataRetriever().run {
        setDataSource(f.path)
        fun k(i: Int) = extractMetadata(i)?.toLongOrNull() ?: 0
        val rot = k(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION).toInt()
        val w = k(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH).toInt()
        val h = k(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT).toInt()
        val r = Info(if (rot % 180 == 0) w else h, if (rot % 180 == 0) h else w, k(MediaMetadataRetriever.METADATA_KEY_DURATION), k(MediaMetadataRetriever.METADATA_KEY_BITRATE).toInt())
        release()
        r
    }

    /** [scene] được gọi lại mỗi giây video để đồng hồ chạy đúng thời gian quay. */
    suspend fun stamp(src: File, dst: File, scene: (seconds: Int, w: Int, h: Int) -> WatermarkScene, onProgress: (Float) -> Unit) {
        val i = info(src)
        val overlay = object : BitmapOverlay() {
            var sec = -1
            var bmp: Bitmap? = null
            override fun getBitmap(presentationTimeUs: Long): Bitmap {
                val s = (presentationTimeUs / 1_000_000).toInt()
                if (s != sec) {
                    sec = s
                    // Bitmap mới mỗi giây để Media3 nhận biết nội dung đổi mà nạp lại texture
                    bmp = Bitmap.createBitmap(i.width, i.height, Bitmap.Config.ARGB_8888).also { scene(s, i.width, i.height).draw(Canvas(it)) }
                }
                return bmp!!
            }
        }
        val done = CompletableDeferred<Unit>()
        withContext(Dispatchers.Main) {
            val enc = DefaultEncoderFactory.Builder(context).setRequestedVideoEncoderSettings(
                VideoEncoderSettings.Builder().apply { if (i.bitrate > 0) setBitrate(i.bitrate) }.build(),
            ).build()
            val t = Transformer.Builder(context).setVideoMimeType(MimeTypes.VIDEO_H264)
                .setMaxDelayBetweenMuxerSamplesMs(120_000) // mặc định 10 giây dễ hủy oan khi máy nóng hoặc đang bận.setEncoderFactory(enc)
                .addListener(object : Transformer.Listener {
                    override fun onCompleted(c: Composition, r: ExportResult) { done.complete(Unit) }
                    override fun onError(c: Composition, r: ExportResult, e: ExportException) { done.completeExceptionally(e) }
                }).build()
            val item = EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(src)))
                .setEffects(Effects(emptyList(), listOf(OverlayEffect(listOf<TextureOverlay>(overlay))))).build()
            coroutineScope {
                t.start(item, dst.path)
                val ticker = launch {
                    val h = ProgressHolder()
                    while (true) { if (t.getProgress(h) == Transformer.PROGRESS_STATE_AVAILABLE) onProgress(h.progress / 100f); delay(300) }
                }
                try { done.await() } catch (e: kotlinx.coroutines.CancellationException) { t.cancel(); throw e } finally { ticker.cancel() }
            }
        }
    }
}
