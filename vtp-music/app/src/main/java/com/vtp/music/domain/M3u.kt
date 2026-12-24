package com.vtp.music.domain

data class M3uEntry(val path: String, val title: String? = null, val artist: String? = null, val durationSec: Long = -1)

object M3u {
    fun write(name: String, entries: List<M3uEntry>) = buildString {
        append("#EXTM3U\n#PLAYLIST:").append(name).append('\n')
        for (e in entries) {
            val label = listOfNotNull(e.artist?.takeIf { it.isNotBlank() }, e.title).joinToString(" - ")
            append("#EXTINF:").append(e.durationSec).append(',').append(label).append('\n').append(e.path).append('\n')
        }
    }

    fun parse(raw: String): Pair<String?, List<M3uEntry>> {
        var name: String? = null
        var dur = -1L
        var label: String? = null
        val out = ArrayList<M3uEntry>()
        for (l in raw.removePrefix("\uFEFF").lineSequence().map { it.trim() }.filter { it.isNotEmpty() }) when {
            l.startsWith("#PLAYLIST:") -> name = l.substringAfter(':').trim()
            l.startsWith("#EXTINF:") -> {
                dur = l.substringAfter(':').substringBefore(',').trim().substringBefore(' ').toDoubleOrNull()?.toLong() ?: -1
                label = l.substringAfter(',', "").ifBlank { null }
            }
            l.startsWith("#") -> Unit
            else -> { out += M3uEntry(l, title = label, durationSec = dur); dur = -1; label = null }
        }
        return name to out
    }
}
