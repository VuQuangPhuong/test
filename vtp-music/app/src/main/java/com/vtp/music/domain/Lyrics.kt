package com.vtp.music.domain

data class LyricLine(val timeMs: Long, val text: String)

/** Lời có mốc thời gian (LRC) hoặc lời thường khi [synced] = false. */
data class Lyrics(val lines: List<LyricLine>, val synced: Boolean) {
    fun indexAt(positionMs: Long): Int = if (!synced) -1 else lines.indexOfLast { it.timeMs <= positionMs }

    companion object {
        private val stamp = Regex("""\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?]""")
        private val offsetTag = Regex("""\[offset:\s*([+-]?\d+)\s*]""", RegexOption.IGNORE_CASE)
        private val anyTag = Regex("""^\[[a-zA-Z#]+:.*]$""")
        private val wordStamp = Regex("""<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>""")

        fun parse(raw: String): Lyrics {
            val text = raw.removePrefix("\uFEFF")
            val offset = offsetTag.find(text)?.groupValues?.get(1)?.toLongOrNull() ?: 0
            val out = ArrayList<LyricLine>()
            for (line in text.lineSequence()) {
                val stamps = stamp.findAll(line).toList()
                if (stamps.isEmpty()) continue
                val body = line.replace(stamp, "").replace(wordStamp, "").trim()
                for (m in stamps) {
                    val (mm, ss, f) = m.destructured
                    val frac = if (f.isEmpty()) 0L else f.padEnd(3, '0').toLong()
                    out += LyricLine((mm.toLong() * 60_000 + ss.toLong() * 1000 + frac - offset).coerceAtLeast(0), body)
                }
            }
            if (out.isNotEmpty()) return Lyrics(out.sortedBy { it.timeMs }, true)
            return Lyrics(text.lines().map { it.trim() }.filterNot { anyTag.matches(it) }.map { LyricLine(0, it) }, false)
        }
    }
}
