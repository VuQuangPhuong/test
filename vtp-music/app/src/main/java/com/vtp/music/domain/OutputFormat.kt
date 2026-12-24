package com.vtp.music.domain

enum class Codec(val label: String) { MP3("MP3"), AAC("AAC"), OPUS("Opus"), FLAC("FLAC"), VORBIS("Vorbis"), PCM("PCM"), OTHER("?") }

enum class OutputFormat(val label: String, val codec: Codec?, val kbps: Int) {
    MP3_128("MP3 128 kbps", Codec.MP3, 128),
    MP3_192("MP3 192 kbps", Codec.MP3, 192),
    MP3_256("MP3 256 kbps", Codec.MP3, 256),
    MP3_320("MP3 320 kbps", Codec.MP3, 320),
    AAC("M4A / AAC 256 kbps", Codec.AAC, 256),
    OPUS("Opus 160 kbps", Codec.OPUS, 160),
    FLAC("FLAC (lossless)", Codec.FLAC, 0),
    ORIGINAL("Best Original Quality", null, 0);

    /** Dung lượng dự kiến; 0 khi không ước lượng được trước. */
    fun estimateBytes(durationMs: Long, sourceBytes: Long): Long = when {
        kbps > 0 && durationMs > 0 -> durationMs * kbps / 8
        this == ORIGINAL -> sourceBytes
        this == FLAC && durationMs > 0 -> durationMs * 900 / 8
        else -> 0
    }
}

object ConversionPlan {
    enum class Action { COPY, REMUX, ENCODE }
    data class Plan(val action: Action, val codec: Codec)

    /**
     * Nguyên tắc: không mã hóa lại khi codec nguồn đã đúng định dạng đích, vì mã hóa lossy lần hai chỉ làm giảm chất lượng.
     * [audioOnlyFile] = file nguồn chỉ có một luồng âm thanh, đúng vỏ chứa chuẩn của codec.
     */
    fun of(source: Codec, audioOnlyFile: Boolean, target: OutputFormat): Plan {
        if (target.codec == null) return when {
            audioOnlyFile -> Plan(Action.COPY, source)
            source == Codec.AAC || source == Codec.OPUS || source == Codec.MP3 -> Plan(Action.REMUX, source)
            else -> Plan(Action.ENCODE, Codec.FLAC) // không có vỏ chứa phù hợp: dùng lossless để không mất chất lượng
        }
        return when {
            source != target.codec -> Plan(Action.ENCODE, target.codec)
            audioOnlyFile -> Plan(Action.COPY, source)
            source == Codec.FLAC -> Plan(Action.ENCODE, Codec.FLAC)
            else -> Plan(Action.REMUX, source)
        }
    }
}
