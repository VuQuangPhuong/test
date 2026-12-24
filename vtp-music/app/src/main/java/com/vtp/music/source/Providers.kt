package com.vtp.music.source

import android.media.MediaMetadataRetriever
import com.vtp.music.domain.AudioSourceProvider
import com.vtp.music.domain.Denial
import com.vtp.music.domain.Links
import com.vtp.music.domain.RemoteTrack
import com.vtp.music.domain.SourceInfo
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException

/**
 * YouTube: chỉ đọc thông tin công khai qua oEmbed (điểm truy cập chính thức, không cần đăng nhập).
 * YouTube không cấp cho ứng dụng bên thứ ba quyền tải âm thanh, nên provider này luôn trả về denial;
 * người dùng lưu link rồi liên kết với file nhạc của mình.
 */
class YouTubeProvider(private val client: OkHttpClient, private val endpoint: HttpUrl = "https://www.youtube.com/oembed".toHttpUrl()) : AudioSourceProvider {
    override val id = "youtube"
    override fun canHandle(url: String) = Links.isYoutube(url)

    override suspend fun analyze(url: String): SourceInfo {
        val videoId = Links.youtubeId(url) ?: return SourceInfo(id, url, Links.key(url), denial = Denial.NOT_FOUND)
        val canonical = Links.youtubeUrl(videoId)
        val base = SourceInfo(id, canonical, Links.key(url), videoId = videoId, denial = Denial.YOUTUBE_NO_LICENSED_DOWNLOAD)
        val req = Request.Builder().url(endpoint.newBuilder().addQueryParameter("format", "json").addQueryParameter("url", canonical).build()).build()
        return client.fetch(req) { r ->
            when {
                r.isSuccessful -> {
                    val o = Json.parseToJsonElement(r.body.string()).jsonObject
                    val channel = o.str("author_name")
                    base.copy(
                        title = o.str("title"), channel = channel, thumbnailUrl = o.str("thumbnail_url"),
                        // Kênh "Tên - Topic" do YouTube Music tự tạo từ dữ liệu nhà phát hành; kênh khác thì không suy đoán nghệ sĩ.
                        artist = channel?.takeIf { it.endsWith(" - Topic") }?.removeSuffix(" - Topic"),
                    )
                }
                r.code == 404 || r.code == 400 -> base.copy(denial = Denial.NOT_FOUND)
                r.code == 401 || r.code == 403 -> base // video riêng tư/không cho nhúng: vẫn lưu được link
                else -> throw HttpStatusException(r.code)
            }
        }
    }
}

/** Kho Internet Archive: nội dung công khai, API metadata chính thức, cho phép tải trực tiếp. */
class InternetArchiveProvider(private val client: OkHttpClient, private val base: HttpUrl = "https://archive.org/".toHttpUrl()) : AudioSourceProvider {
    override val id = "archive"
    private val rank = listOf("flac", "wav", "mp3", "m4a", "ogg", "opus")

    override fun canHandle(url: String) = itemId(url) != null

    private fun itemId(url: String): String? =
        if (Links.host(url) !in setOf("archive.org", "www.archive.org")) null
        else Regex("""/details/([A-Za-z0-9._-]+)""").find(url)?.groupValues?.get(1)

    override suspend fun analyze(url: String): SourceInfo {
        val item = itemId(url)!!
        val info = SourceInfo(id, url, Links.key(url))
        return client.fetch(Request.Builder().url(base.newBuilder().addPathSegment("metadata").addPathSegment(item).build()).build()) { r ->
            if (!r.isSuccessful) throw HttpStatusException(r.code)
            val root = Json.parseToJsonElement(r.body.string()).jsonObject
            val meta = root["metadata"] as? JsonObject ?: return@fetch info.copy(denial = Denial.NOT_FOUND)
            if (meta.str("access-restricted-item") == "true") return@fetch info.copy(title = meta.str("title"), denial = Denial.ACCESS_RESTRICTED)
            val files = (root["files"] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
                .filter { it.str("private") != "true" && it.str("name")?.substringAfterLast('.', "")?.lowercase() in rank }
            // Mỗi bài thường có bản gốc và nhiều bản nén lại; chỉ lấy bản tốt nhất.
            val best = files.groupBy { (if (it.str("source") == "original") it.str("name") else it.str("original") ?: it.str("name"))!!.substringBeforeLast('.') }
                .values.map { g -> g.minBy { rank.indexOf(it.str("name")!!.substringAfterLast('.').lowercase()) * 2 + if (it.str("source") == "original") 0 else 1 } }
            val creator = meta.str("creator")
            info.copy(
                title = meta.str("title"), artist = creator, channel = creator,
                thumbnailUrl = base.newBuilder().addPathSegments("services/img").addPathSegment(item).build().toString(),
                denial = if (best.isEmpty()) Denial.NOT_MEDIA else null,
                tracks = best.map { f ->
                    val name = f.str("name")!!
                    RemoteTrack(
                        url = base.newBuilder().addPathSegment("download").addPathSegment(item).apply { name.split('/').forEach(::addPathSegment) }.build().toString(),
                        fileName = name.substringAfterLast('/'), title = f.str("title"), artist = f.str("creator") ?: f.str("artist") ?: creator,
                        album = f.str("album") ?: meta.str("title"), year = meta.str("year") ?: meta.str("date")?.take(4),
                        sizeBytes = f.str("size")?.toLongOrNull() ?: -1, durationMs = duration(f.str("length")),
                        bitrate = ((f.str("bitrate")?.toDoubleOrNull() ?: 0.0) * 1000).toInt(), resumable = true,
                    )
                },
            )
        }
    }

    private fun duration(s: String?): Long {
        s ?: return 0
        return if (':' in s) s.split(':').fold(0L) { a, b -> a * 60 + (b.toLongOrNull() ?: 0) } * 1000 else ((s.toDoubleOrNull() ?: 0.0) * 1000).toLong()
    }
}

/** Đọc thẻ và thời lượng của file ở xa mà không tải toàn bộ. */
fun interface RemoteProbe {
    data class Info(val title: String?, val artist: String?, val album: String?, val year: String?, val durationMs: Long, val bitrate: Int)
    fun probe(url: String): Info?
}

class AndroidRemoteProbe : RemoteProbe {
    override fun probe(url: String): RemoteProbe.Info? {
        val r = MediaMetadataRetriever()
        return try {
            r.setDataSource(url, emptyMap())
            fun g(k: Int) = r.extractMetadata(k)?.trim()?.ifEmpty { null }
            RemoteProbe.Info(
                g(MediaMetadataRetriever.METADATA_KEY_TITLE), g(MediaMetadataRetriever.METADATA_KEY_ARTIST), g(MediaMetadataRetriever.METADATA_KEY_ALBUM),
                g(MediaMetadataRetriever.METADATA_KEY_YEAR), g(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0,
                if (g(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO) == null) g(MediaMetadataRetriever.METADATA_KEY_BITRATE)?.toIntOrNull() ?: 0 else 0,
            )
        } catch (_: Exception) { null } finally { r.release() }
    }
}

/** Đường dẫn trực tiếp tới file âm thanh/video. Trang web thường bị từ chối rõ ràng thay vì tải nhầm HTML. */
class DirectProvider(private val client: OkHttpClient, private val remote: RemoteProbe) : AudioSourceProvider {
    override val id = "direct"
    override fun canHandle(url: String) = !Links.isYoutube(url)

    override suspend fun analyze(url: String): SourceInfo = coroutineScope {
        val info = SourceInfo(id, url, Links.key(url))
        val req = try { Request.Builder().url(url).header("Range", "bytes=0-0").header("Accept-Encoding", "identity").build() }
        catch (_: IllegalArgumentException) { return@coroutineScope info.copy(denial = Denial.NOT_FOUND) }
        val head = client.fetch(req) { r ->
            when (r.code) {
                401, 403, 451 -> return@fetch info.copy(denial = Denial.ACCESS_RESTRICTED)
                404, 410 -> return@fetch info.copy(denial = Denial.NOT_FOUND)
            }
            if (!r.isSuccessful) throw HttpStatusException(r.code)
            val name = disposition(r.header("Content-Disposition")) ?: Links.fileName(r.request.url.toString()) ?: Links.fileName(url) ?: "audio"
            val type = r.header("Content-Type")
            if (!MediaTypes.isMedia(type, name)) return@fetch info.copy(denial = Denial.NOT_MEDIA)
            val size = if (r.code == 206) r.header("Content-Range")?.substringAfter('/')?.toLongOrNull() ?: -1 else r.body.contentLength()
            info.copy(tracks = listOf(RemoteTrack(url, name, mimeType = type?.substringBefore(';'), sizeBytes = size, resumable = r.code == 206 && HttpDownloader.validatorOf(r) != null)))
        }
        val t = head.tracks.firstOrNull() ?: return@coroutineScope head
        // Thẻ trong file chỉ là thông tin thêm: quá 8 giây thì bỏ qua, sẽ đọc lại sau khi tải xong.
        val job = async(Dispatchers.IO) { remote.probe(url) }
        val m = withTimeoutOrNull(8_000) { job.await() }
        if (m == null) { job.cancel(); return@coroutineScope head }
        head.copy(title = m.title, artist = m.artist, tracks = listOf(t.copy(
            title = m.title, artist = m.artist, album = m.album, year = m.year, durationMs = m.durationMs,
            bitrate = if (m.bitrate > 0) m.bitrate else 0,
        )))
    }

    companion object {
        fun disposition(h: String?): String? {
            h ?: return null
            Regex("""filename\*\s*=\s*UTF-8''([^;]+)""", RegexOption.IGNORE_CASE).find(h)?.let { return Links.decode(it.groupValues[1].trim()).substringAfterLast('/') }
            val raw = Regex("""filename\s*=\s*"?([^";]+)"?""", RegexOption.IGNORE_CASE).find(h)?.groupValues?.get(1)?.trim() ?: return null
            // OkHttp đọc header theo ISO-8859-1; nhiều máy chủ gửi thẳng UTF-8.
            val utf = String(raw.toByteArray(Charsets.ISO_8859_1), Charsets.UTF_8)
            return (if ('\uFFFD' in utf || raw.any { it.code > 255 }) raw else utf).substringAfterLast('/')
        }
    }
}

/** Chọn provider phù hợp theo thứ tự đăng ký. */
class SourceRegistry(private val providers: List<AudioSourceProvider>) {
    suspend fun analyze(url: String): SourceInfo {
        val p = providers.firstOrNull { it.canHandle(url) } ?: throw IOException("Không có nguồn hỗ trợ")
        return try { p.analyze(url) } catch (e: CancellationException) { throw e }
        catch (e: IllegalArgumentException) { throw IOException("Dữ liệu nguồn không hợp lệ", e) }
    }

    suspend fun image(client: OkHttpClient, url: String): ByteArray? = withContext(Dispatchers.IO) {
        try {
            client.fetch(Request.Builder().url(url).build()) { r ->
                if (r.isSuccessful && r.header("Content-Type")?.startsWith("image/") == true && r.body.contentLength() < (10 shl 20)) r.body.bytes() else null
            }
        } catch (e: CancellationException) { throw e } catch (_: Exception) { null }
    }
}

private fun JsonObject.str(k: String): String? = when (val e: JsonElement? = this[k]) {
    is JsonPrimitive -> e.contentOrNull
    is JsonArray -> e.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }.joinToString(", ")
    else -> null
}?.trim()?.ifEmpty { null }
