package com.vtp.music.source

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

class HttpStatusException(val code: Int) : IOException("HTTP $code")
class NotMediaException(type: String?) : IOException("Nội dung không phải âm thanh/video: $type")

/** Gọi HTTP và hủy kết nối ngay khi coroutine bị hủy (tạm dừng, mất mạng). */
suspend fun <T> OkHttpClient.fetch(request: Request, block: suspend (Response) -> T): T = coroutineScope {
    val call = newCall(request)
    val watcher = launch(Dispatchers.IO) { try { awaitCancellation() } finally { call.cancel() } }
    try {
        withContext(Dispatchers.IO) {
            try { call.execute().use { block(it) } }
            catch (e: IOException) {
                // Chỉ watcher mới hủy call: lỗi socket lúc này là do người dùng tạm dừng, không phải lỗi mạng.
                if (call.isCanceled()) throw CancellationException("Đã hủy", e)
                throw e
            }
        }
    } finally { watcher.cancel() }
}

object MediaTypes {
    fun isMedia(type: String?, fileName: String?): Boolean {
        val t = type?.substringBefore(';')?.trim()?.lowercase()
        return when {
            t == null || t.isEmpty() || t == "application/octet-stream" || t == "binary/octet-stream" -> com.vtp.music.domain.Links.hasMediaExtension(fileName)
            "mpegurl" in t -> false
            else -> t.startsWith("audio/") || t.startsWith("video/") || t == "application/ogg" || t == "application/mp4"
        }
    }
}

class HttpDownloader(private val client: OkHttpClient) {
    data class Result(val validator: String?, val total: Long)

    /**
     * Tải vào [file], nối tiếp phần đã có khi máy chủ hỗ trợ Range và nội dung chưa đổi (If-Range).
     * Máy chủ không hỗ trợ thì tải lại từ đầu chứ không ghép dữ liệu sai.
     */
    suspend fun download(url: String, file: File, validator: String?, fileName: String?, onStart: suspend (Result) -> Unit, onProgress: suspend (Long, Long) -> Unit) {
        val have = if (file.exists()) file.length() else 0
        val req = Request.Builder().url(url).header("Accept-Encoding", "identity")
        val resume = have > 0 && validator != null
        if (resume) req.header("Range", "bytes=$have-").header("If-Range", validator!!)
        client.fetch(req.build()) { r ->
            val append = r.code == 206 && resume && r.header("Content-Range")?.substringAfter("bytes ")?.substringBefore('-')?.toLongOrNull() == have
            if (r.code == 416 && resume) {
                val total = r.header("Content-Range")?.substringAfter('/')?.toLongOrNull()
                if (total == have) { onProgress(have, have); return@fetch }
                file.delete(); throw IOException("Phạm vi tải không hợp lệ, tải lại từ đầu")
            }
            if (!r.isSuccessful) throw HttpStatusException(r.code)
            if (r.code == 206 && !append) { file.delete(); throw IOException("Máy chủ trả sai phạm vi") }
            if (!MediaTypes.isMedia(r.header("Content-Type"), fileName)) throw NotMediaException(r.header("Content-Type"))
            val len = r.body.contentLength()
            var done = if (append) have else 0
            val total = if (len >= 0) done + len else -1
            onStart(Result(validatorOf(r), total))
            FileOutputStream(file, append).use { out ->
                val src = r.body.byteStream(); val buf = ByteArray(1 shl 16)
                while (true) {
                    val n = src.read(buf); if (n < 0) break
                    out.write(buf, 0, n); done += n
                    kotlin.coroutines.coroutineContext.ensureActive()
                    onProgress(done, total)
                }
                out.fd.sync()
            }
            if (total >= 0 && done != total) throw IOException("Thiếu dữ liệu: $done/$total")
        }
    }

    companion object {
        /** ETag mạnh hoặc Last-Modified; không có cả hai thì không an toàn để nối tiếp. */
        fun validatorOf(r: Response): String? =
            r.header("ETag")?.takeIf { !it.startsWith("W/") } ?: r.header("Last-Modified")
    }
}
