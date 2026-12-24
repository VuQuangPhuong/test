package com.vtp.music.domain

import java.text.Normalizer

object Names {
    private val marks = Regex("\\p{Mn}+")
    private const val NOISE = """official|m/?v|music\s+video|lyrics?|lyric\s+video|audio|visuali[sz]er|4k|hd|1080p|2160p"""
    private val bracketed = Regex("""\s*[(\[【{][^)\]】}]*(?<![\p{L}\p{N}])(?:$NOISE)(?![\p{L}\p{N}])[^)\]】}]*[)\]】}]""", RegexOption.IGNORE_CASE)
    private val trailing = Regex("""\s*(?:[|\-–—]\s*)?(?:(?:official|music|lyrics?|audio|video|visuali[sz]er|m/?v|4k|hd)\s*)+$""", RegexOption.IGNORE_CASE)

    /** Bỏ dấu tiếng Việt để tìm kiếm: "Có Chắc Yêu" -> "co chac yeu". */
    fun fold(s: String): String =
        Normalizer.normalize(s, Normalizer.Form.NFD).replace(marks, "").replace('đ', 'd').replace('Đ', 'D').lowercase()

    /** Khớp không dấu; nếu người dùng gõ có dấu thì chỉ nhận kết quả đúng dấu. */
    fun matches(text: String, query: String): Boolean {
        val q = Normalizer.normalize(query.trim(), Normalizer.Form.NFC).lowercase()
        if (q.isEmpty()) return true
        val folded = fold(q)
        return if (folded == q) fold(text).contains(q)
        else Normalizer.normalize(text, Normalizer.Form.NFC).lowercase().contains(q)
    }

    /** Tùy chọn: bỏ Official MV, Lyrics, Audio, 4K. Không bao giờ trả về chuỗi rỗng. */
    fun clean(title: String): String {
        val a = title.replace(bracketed, "")
        val b = a.replace(trailing, "").trim()
        return b.ifEmpty { a.trim().ifEmpty { title } }
    }

    /** Tên file hợp lệ, giữ Unicode; chỉ cắt khi vượt giới hạn 255 byte của hệ thống file. */
    fun fileName(title: String, ext: String): String {
        val safe = Normalizer.normalize(title, Normalizer.Form.NFC)
            .replace(Regex("[\\\\/|]"), "-").replace(':', '-')
            .replace('"', '\'').replace('<', '(').replace('>', ')')
            .replace(Regex("[?*\\p{Cntrl}]"), "")
            .replace(Regex("\\s+"), " ").trim().trim('.', ' ')
            .ifEmpty { "VTP Music" }
        val max = 240 - ext.length
        var out = safe
        while (out.toByteArray().size > max) out = out.substring(0, out.offsetByCodePoints(out.length, -1))
        return "${out.trimEnd('.', ' ')}.$ext"
    }

    fun baseName(fileName: String) = if ('.' in fileName) fileName.substringBeforeLast('.') else fileName
}
