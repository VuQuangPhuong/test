package com.vtp.music.domain

import java.net.URI
import java.net.URLDecoder

/** Nhận diện và chuẩn hóa đường dẫn. Không phụ thuộc Android để kiểm thử được bằng JVM. */
object Links {
    private val url = Regex("""https?://[^\s<>"']+""", RegexOption.IGNORE_CASE)
    private val ytId = Regex("[A-Za-z0-9_-]{11}")
    private val ytHosts = setOf("youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "www.youtube-nocookie.com")
    private val mediaExt = setOf(
        "mp3", "m4a", "aac", "ogg", "oga", "opus", "flac", "wav", "weba", "mka", "amr", "3gp",
        "mp4", "m4v", "mkv", "mov", "webm",
    )

    /** Văn bản chia sẻ thường kèm tiêu đề; lấy URL đầu tiên và bỏ dấu câu dính ở cuối. */
    fun extract(text: String): String? =
        url.find(text)?.value?.let(::trimTail)?.takeIf { host(it) != null }

    /** Chỉ bỏ ngoặc đóng khi nó không có ngoặc mở tương ứng trong URL, ví dụ ".../Bai_hat_(ban_goc)" được giữ nguyên. */
    private fun trimTail(link: String): String {
        var s = link
        while (s.isNotEmpty()) {
            val c = s.last()
            val open = when (c) { ')' -> '('; ']' -> '['; '}' -> '{'; else -> null }
            s = if (c in ".,;!?…" || (open != null && s.count { it == c } > s.count { it == open })) s.dropLast(1) else return s
        }
        return s
    }

    private fun uri(link: String): URI? = runCatching { URI(link.replace(" ", "%20").replace("|", "%7C").replace("[", "%5B").replace("]", "%5D")) }.getOrNull()

    fun host(link: String): String? = uri(link)?.host?.lowercase()

    fun youtubeId(link: String): String? {
        val u = uri(link) ?: return null
        val host = u.host?.lowercase() ?: return null
        val parts = u.path.orEmpty().split('/').filter { it.isNotEmpty() }
        val id = when {
            host == "youtu.be" -> parts.firstOrNull()
            host !in ytHosts -> null
            parts.firstOrNull() == "watch" -> query(u)["v"]
            parts.size >= 2 && parts[0] in setOf("shorts", "embed", "live", "v") -> parts[1]
            else -> null
        }
        return id?.takeIf { ytId.matches(it) }
    }

    fun isYoutube(link: String) = host(link).let { it == "youtu.be" || it in ytHosts }

    fun youtubeUrl(id: String) = "https://www.youtube.com/watch?v=$id"

    /** Khóa chống tải trùng: cùng một bài thì mọi dạng link đều cho cùng khóa. */
    fun key(link: String): String {
        youtubeId(link)?.let { return "yt:$it" }
        val u = uri(link) ?: return "url:$link"
        val port = if (u.port == -1 || (u.scheme == "https" && u.port == 443) || (u.scheme == "http" && u.port == 80)) "" else ":${u.port}"
        val q = u.rawQuery?.split('&')?.filterNot { it.startsWith("utm_") || it.startsWith("fbclid=") }?.joinToString("&")
        return "url:${u.host?.lowercase()}$port${u.rawPath.orEmpty()}" + if (q.isNullOrEmpty()) "" else "?$q"
    }

    fun fileName(link: String): String? =
        uri(link)?.rawPath?.substringAfterLast('/')?.takeIf { it.isNotBlank() }?.let(::decode)

    fun hasMediaExtension(name: String?) = name?.substringAfterLast('.', "")?.lowercase() in mediaExt

    fun decode(s: String): String = runCatching { URLDecoder.decode(s.replace("+", "%2B"), "UTF-8") }.getOrDefault(s)

    private fun query(u: URI) = u.rawQuery.orEmpty().split('&').mapNotNull {
        val i = it.indexOf('='); if (i > 0) it.substring(0, i) to decode(it.substring(i + 1)) else null
    }.toMap()
}
