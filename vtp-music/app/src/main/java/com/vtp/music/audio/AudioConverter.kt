package com.vtp.music.audio

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.os.ParcelFileDescriptor
import android.os.PowerManager
import com.vtp.music.domain.Codec
import com.vtp.music.domain.ConversionPlan
import com.vtp.music.domain.LoudnessMeter
import com.vtp.music.domain.OutputFormat
import com.vtp.music.domain.Resampler
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.sqrt

enum class ConvertError { NOT_AUDIO, CORRUPT, UNSUPPORTED, ENCODER }
class ConvertException(val error: ConvertError, cause: Throwable? = null) : IOException(error.name, cause)

data class Probe(
    val codec: Codec, val mime: String, val sampleRate: Int, val channels: Int, val bitrate: Int, val durationMs: Long,
    val audioOnlyFile: Boolean, val ext: String, val hasVideo: Boolean,
    val title: String?, val artist: String?, val album: String?, val albumArtist: String?, val year: String?, val genre: String?,
)

data class Converted(
    val codec: Codec, val ext: String, val mime: String, val bitrate: Int, val sampleRate: Int, val channels: Int,
    val durationMs: Long, val reencoded: Boolean, val lufs: Float?, val peak: Float,
)

/**
 * Tách và chuyển đổi âm thanh ngay trên máy: MediaExtractor/MediaCodec giải mã, LAME mã hóa MP3,
 * MediaCodec mã hóa AAC/Opus/FLAC. Luồng âm thanh được chép nguyên khi codec đã đúng định dạng đích.
 */
@Singleton
class AudioConverter @Inject constructor(@ApplicationContext private val context: Context) {

    private val power = context.getSystemService(PowerManager::class.java)

    fun probe(pfd: ParcelFileDescriptor): Probe {
        val ex = open(pfd)
        try {
            val track = audioTrack(ex)
            val f = ex.getTrackFormat(track)
            val mime = f.getString(MediaFormat.KEY_MIME)!!
            // Bộ trích xuất của Android tự giải mã FLAC và báo là audio/raw, nên phải nhận FLAC theo chữ ký file.
            val codec = if (mime == MediaFormat.MIMETYPE_AUDIO_RAW && magic(pfd).startsWith("fLaC")) Codec.FLAC else codecOf(mime)
            val hasVideo = (0 until ex.trackCount).any { ex.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true }
            val ext = nativeExtension(pfd, codec)
            val only = !hasVideo && ex.trackCount == 1 && ext != null
            val r = MediaMetadataRetriever()
            fun meta(k: Int) = runCatching { r.extractMetadata(k) }.getOrNull()?.trim()?.ifEmpty { null }
            try {
                runCatching { r.setDataSource(pfd.fileDescriptor, 0, pfd.statSize) }
                val dur = f.long(MediaFormat.KEY_DURATION) / 1000
                val durMs = if (dur > 0) dur else meta(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0
                val br = f.int(MediaFormat.KEY_BIT_RATE).takeIf { it > 0 }
                    ?: if (only && durMs > 0) (pfd.statSize * 8000 / durMs).toInt() else 0
                return Probe(
                    codec, mime, f.int(MediaFormat.KEY_SAMPLE_RATE), f.int(MediaFormat.KEY_CHANNEL_COUNT), br, durMs, only,
                    ext ?: "m4a", hasVideo,
                    meta(MediaMetadataRetriever.METADATA_KEY_TITLE), meta(MediaMetadataRetriever.METADATA_KEY_ARTIST),
                    meta(MediaMetadataRetriever.METADATA_KEY_ALBUM), meta(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST),
                    // Container video thường ghi ngày quay; chỉ nhận khi thực sự là năm.
                    meta(MediaMetadataRetriever.METADATA_KEY_YEAR)?.take(4)?.takeIf { it.toIntOrNull() in 1800..2999 },
                    meta(MediaMetadataRetriever.METADATA_KEY_GENRE),
                )
            } finally { r.release() }
        } finally { ex.release() }
    }

    /** [checkpoint] được gọi thường xuyên; ném CancellationException để hủy. */
    fun convert(pfd: ParcelFileDescriptor, probe: Probe, out: File, target: OutputFormat, onProgress: (Float) -> Unit, checkpoint: () -> Unit): Converted {
        val plan = ConversionPlan.of(probe.codec, probe.audioOnlyFile, target)
        val ok = when (plan.action) {
            ConversionPlan.Action.COPY -> copy(pfd, probe, out, onProgress, checkpoint)
            ConversionPlan.Action.REMUX -> remux(pfd, probe, out, onProgress, checkpoint)
            ConversionPlan.Action.ENCODE -> encode(pfd, probe, out, plan.codec, target.kbps, onProgress, checkpoint)
        }
        onProgress(1f)
        return ok
    }

    private fun copy(pfd: ParcelFileDescriptor, p: Probe, out: File, onProgress: (Float) -> Unit, checkpoint: () -> Unit): Converted {
        // Quét thử vài khung để phát hiện file hỏng trước khi báo thành công.
        decode(pfd, checkpoint, maxUs = 3_000_000) { _, _, _, _ -> }
        val total = pfd.statSize
        FileInputStream(pfd.fileDescriptor).let { input ->
            input.channel.position(0)
            FileOutputStream(out).use { o ->
                val buf = ByteArray(1 shl 16); var done = 0L
                while (true) {
                    val n = input.read(buf); if (n < 0) break
                    o.write(buf, 0, n); done += n; checkpoint(); if (total > 0) onProgress(done.toFloat() / total)
                }
            }
        }
        return Converted(p.codec, p.ext, mimeFor(p.ext), p.bitrate, p.sampleRate, p.channels, p.durationMs, false, null, 0f)
    }

    private fun remux(pfd: ParcelFileDescriptor, p: Probe, out: File, onProgress: (Float) -> Unit, checkpoint: () -> Unit): Converted {
        val ex = open(pfd)
        try {
            val track = audioTrack(ex)
            val f = ex.getTrackFormat(track)
            ex.selectTrack(track)
            var buf = ByteBuffer.allocate(maxOf(f.int(MediaFormat.KEY_MAX_INPUT_SIZE), 256 * 1024))
            val ext = when (p.codec) { Codec.MP3 -> "mp3"; Codec.OPUS -> "opus"; else -> "m4a" }
            val raw = if (p.codec == Codec.MP3) FileOutputStream(out) else null
            val mux = if (raw == null) MediaMuxer(out.path, if (p.codec == Codec.OPUS) MediaMuxer.OutputFormat.MUXER_OUTPUT_OGG else MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4) else null
            var bytes = 0L; var lastUs = 0L; var firstUs = -1L; var samples = 0
            try {
                val dst = mux?.addTrack(f) ?: 0
                mux?.start()
                val info = MediaCodec.BufferInfo()
                while (true) {
                    val size = ex.sampleSize
                    if (size > buf.capacity()) buf = ByteBuffer.allocate(size.toInt())
                    buf.clear()
                    val n = ex.readSampleData(buf, 0); if (n < 0) break
                    if (firstUs < 0) firstUs = ex.sampleTime
                    lastUs = ex.sampleTime - firstUs
                    if (raw != null) raw.write(buf.array(), 0, n)
                    else { info.set(0, n, lastUs.coerceAtLeast(0), MediaCodec.BUFFER_FLAG_KEY_FRAME); mux!!.writeSampleData(dst, buf, info) }
                    bytes += n; samples++
                    if (samples % 200 == 0) { checkpoint(); if (p.durationMs > 0) onProgress((lastUs / 1000f / p.durationMs).coerceIn(0f, 1f)) }
                    ex.advance()
                }
                if (samples == 0) throw ConvertException(ConvertError.CORRUPT)
                mux?.stop()
            } finally { raw?.close(); runCatching { mux?.release() } }
            checkComplete(lastUs / 1000, p.durationMs)
            val dur = lastUs / 1000
            return Converted(p.codec, ext, mimeFor(ext), if (dur > 0) (bytes * 8000 / dur).toInt() else p.bitrate, p.sampleRate, p.channels, dur, false, null, 0f)
        } catch (e: IllegalStateException) { throw ConvertException(ConvertError.CORRUPT, e)
        } catch (e: IllegalArgumentException) { throw ConvertException(ConvertError.UNSUPPORTED, e)
        } finally { ex.release() }
    }

    private fun encode(pfd: ParcelFileDescriptor, p: Probe, out: File, codec: Codec, kbps: Int, onProgress: (Float) -> Unit, checkpoint: () -> Unit): Converted {
        var sink: PcmSink? = null
        var resampler: Resampler? = null
        var meter: LoudnessMeter? = null
        var frames = 0L
        var outCh = 0; var inRate = 0
        try {
            decode(pfd, checkpoint) { pcm, samples, rate, ch ->
                if (sink == null) {
                    outCh = minOf(ch, 2); inRate = rate
                    val encRate = when {
                        codec == Codec.OPUS -> 48_000
                        codec == Codec.FLAC -> rate
                        rate > 48_000 -> if (rate % 44_100 == 0) 44_100 else 48_000
                        else -> rate
                    }
                    if (encRate != rate) resampler = Resampler(rate, encRate, outCh)
                    meter = LoudnessMeter(rate, outCh)
                    sink = if (codec == Codec.MP3) Mp3Sink(out, encRate, outCh, kbps) else CodecSink(out, codec, encRate, outCh, kbps)
                }
                val st = if (ch > 2) downmix(pcm, samples, ch) else pcm
                val n = if (ch > 2) st.size else samples
                meter!!.add(st, n)
                val rs = resampler
                if (rs != null) rs.process(st, n).let { sink!!.write(it, it.size) } else sink!!.write(st, n)
                frames += n / outCh
                if (p.durationMs > 0) onProgress((frames * 1000f / rate / p.durationMs).coerceIn(0f, 1f))
            }
            val s = sink ?: throw ConvertException(ConvertError.CORRUPT)
            resampler?.flush()?.let { s.write(it, it.size) }
            s.finish()
            val dur = frames * 1000 / inRate
            checkComplete(dur, p.durationMs)
            val ext = when (codec) { Codec.MP3 -> "mp3"; Codec.OPUS -> "opus"; Codec.FLAC -> "flac"; else -> "m4a" }
            s.close(); sink = null
            // Chuẩn MPEG-2 (dưới 32 kHz) chỉ cho tối đa 160 kbps, MPEG-2.5 tối đa 64 kbps.
            val br = if (codec == Codec.MP3) minOf(kbps, if (s.sampleRate < 16_000) 64 else if (s.sampleRate < 32_000) 160 else 320) * 1000 else if (dur > 0) (out.length() * 8000 / dur).toInt() else kbps * 1000
            return Converted(codec, ext, mimeFor(ext), br, s.sampleRate, outCh, dur, true, meter!!.integrated(), meter!!.peak.toFloat())
        } finally { runCatching { sink?.close() } }
    }

    /** Đo độ lớn cho bài đã có sẵn trên máy. */
    fun loudness(pfd: ParcelFileDescriptor, checkpoint: () -> Unit): Pair<Float?, Float> {
        var m: LoudnessMeter? = null
        decode(pfd, checkpoint) { pcm, n, rate, ch ->
            val st = if (ch > 2) downmix(pcm, n, ch) else pcm
            (m ?: LoudnessMeter(rate, minOf(ch, 2)).also { m = it }).add(st, if (ch > 2) st.size else n)
        }
        return m?.integrated() to (m?.peak?.toFloat() ?: 0f)
    }

    private fun decode(pfd: ParcelFileDescriptor, checkpoint: () -> Unit, maxUs: Long = Long.MAX_VALUE, onPcm: (ShortArray, Int, Int, Int) -> Unit) {
        val ex = open(pfd)
        var codec: MediaCodec? = null
        try {
            val track = audioTrack(ex)
            val format = ex.getTrackFormat(track)
            ex.selectTrack(track)
            val mime = format.getString(MediaFormat.KEY_MIME)!!
            var rate = format.int(MediaFormat.KEY_SAMPLE_RATE); var ch = format.int(MediaFormat.KEY_CHANNEL_COUNT)
            var enc = format.int(MediaFormat.KEY_PCM_ENCODING).takeIf { it > 0 } ?: AudioFormat.ENCODING_PCM_16BIT
            var produced = false
            var shorts = ShortArray(0)
            fun deliver(b: ByteBuffer) {
                b.order(ByteOrder.LITTLE_ENDIAN)
                val n = when (enc) {
                    AudioFormat.ENCODING_PCM_FLOAT, AudioFormat.ENCODING_PCM_32BIT -> b.remaining() / 4
                    AudioFormat.ENCODING_PCM_24BIT_PACKED -> b.remaining() / 3
                    AudioFormat.ENCODING_PCM_8BIT -> b.remaining()
                    else -> b.remaining() / 2
                }
                if (n == 0 || ch <= 0 || rate <= 0) return
                if (shorts.size < n) shorts = ShortArray(n)
                when (enc) {
                    AudioFormat.ENCODING_PCM_FLOAT -> { val fb = b.asFloatBuffer(); for (i in 0 until n) shorts[i] = Math.round(fb.get(i) * 32767f).coerceIn(-32768, 32767).toShort() }
                    AudioFormat.ENCODING_PCM_32BIT -> { val ib = b.asIntBuffer(); for (i in 0 until n) shorts[i] = (ib.get(i) shr 16).toShort() }
                    AudioFormat.ENCODING_PCM_24BIT_PACKED -> { val s = b.position(); for (i in 0 until n) shorts[i] = ((b.get(s + 3 * i + 2).toInt() shl 8) or (b.get(s + 3 * i + 1).toInt() and 255)).toShort() }
                    AudioFormat.ENCODING_PCM_8BIT -> { val s = b.position(); for (i in 0 until n) shorts[i] = (((b.get(s + i).toInt() and 255) - 128) shl 8).toShort() }
                    else -> b.asShortBuffer().get(shorts, 0, n)
                }
                produced = true
                onPcm(shorts, n, rate, ch)
            }

            var loops = 0
            if (mime == MediaFormat.MIMETYPE_AUDIO_RAW) { // WAV: không cần bộ giải mã
                val b = ByteBuffer.allocateDirect(maxOf(format.int(MediaFormat.KEY_MAX_INPUT_SIZE), 1 shl 18))
                while (ex.sampleTime in 0..maxUs) {
                    b.clear()
                    val n = ex.readSampleData(b, 0); if (n < 0) break
                    b.position(0); b.limit(n); deliver(b); ex.advance()
                    if (++loops % 16 == 0) guard(checkpoint)
                }
                if (!produced) throw ConvertException(ConvertError.CORRUPT)
                return
            }

            val name = MediaCodecList(MediaCodecList.REGULAR_CODECS).findDecoderForFormat(format)
            val c = try { if (name != null) MediaCodec.createByCodecName(name) else MediaCodec.createDecoderByType(mime) }
            catch (e: Exception) { throw ConvertException(ConvertError.UNSUPPORTED, e) }
            codec = c
            c.configure(format, null, null, 0)
            c.start()
            val info = MediaCodec.BufferInfo()
            var inputDone = false; var idle = 0
            while (true) {
                if (!inputDone) {
                    val i = c.dequeueInputBuffer(2_000)
                    if (i >= 0) {
                        val n = if (ex.sampleTime > maxUs) -1 else ex.readSampleData(c.getInputBuffer(i)!!, 0)
                        if (n < 0) { c.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inputDone = true }
                        else { c.queueInputBuffer(i, 0, n, ex.sampleTime.coerceAtLeast(0), 0); ex.advance() }
                    }
                }
                val o = c.dequeueOutputBuffer(info, 5_000)
                when {
                    o >= 0 -> {
                        idle = 0
                        if (info.size > 0) {
                            val b = c.getOutputBuffer(o)!!
                            b.position(info.offset); b.limit(info.offset + info.size); deliver(b)
                        }
                        c.releaseOutputBuffer(o, false)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
                    }
                    o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> c.outputFormat.let {
                        rate = it.int(MediaFormat.KEY_SAMPLE_RATE); ch = it.int(MediaFormat.KEY_CHANNEL_COUNT)
                        enc = it.int(MediaFormat.KEY_PCM_ENCODING).takeIf { e -> e > 0 } ?: AudioFormat.ENCODING_PCM_16BIT
                    }
                    else -> if (++idle > 3_000) throw ConvertException(ConvertError.CORRUPT)
                }
                if (++loops % 64 == 0) guard(checkpoint)
            }
            if (!produced) throw ConvertException(ConvertError.CORRUPT)
        } catch (e: IllegalStateException) { // gồm cả MediaCodec.CodecException
            if (e is java.util.concurrent.CancellationException) throw e
            throw ConvertException(ConvertError.CORRUPT, e)
        } finally {
            runCatching { codec?.stop() }; runCatching { codec?.release() }; ex.release()
        }
    }

    private var lastThermal = 0L

    /** Kiểm tra hủy, và nghỉ ngắn khi máy quá nóng thay vì ép CPU chạy tiếp. */
    private fun guard(checkpoint: () -> Unit) {
        checkpoint()
        val now = System.nanoTime()
        if (now - lastThermal < 2_000_000_000L) return
        lastThermal = now
        var rest = 0
        while ((power?.currentThermalStatus ?: 0) >= PowerManager.THERMAL_STATUS_SEVERE && rest++ < 60) { Thread.sleep(500); checkpoint() }
    }

    private fun checkComplete(gotMs: Long, expectedMs: Long) {
        if (expectedMs > 5_000 && gotMs < expectedMs / 2) throw ConvertException(ConvertError.CORRUPT)
    }

    private fun downmix(p: ShortArray, samples: Int, ch: Int): ShortArray {
        val frames = samples / ch
        val out = ShortArray(frames * 2)
        val k = 1 / sqrt(2f); val norm = 1 / (1 + 2 * k)
        for (i in 0 until frames) {
            val o = i * ch
            val c = if (ch >= 3) p[o + 2] * k else 0f
            var l = p[o] + c; var r = p[o + 1] + c
            if (ch == 4) { l = p[o] + p[o + 2] * k; r = p[o + 1] + p[o + 3] * k }
            if (ch == 5) { l += p[o + 3] * k; r += p[o + 4] * k }
            if (ch >= 6) { l += p[o + 4] * k; r += p[o + 5] * k }
            out[2 * i] = (l * norm).toInt().coerceIn(-32768, 32767).toShort(); out[2 * i + 1] = (r * norm).toInt().coerceIn(-32768, 32767).toShort()
        }
        return out
    }

    private fun open(pfd: ParcelFileDescriptor): MediaExtractor {
        val ex = MediaExtractor()
        try { ex.setDataSource(pfd.fileDescriptor, 0, pfd.statSize) }
        catch (e: Exception) { ex.release(); throw ConvertException(ConvertError.NOT_AUDIO, e) }
        return ex
    }

    private fun audioTrack(ex: MediaExtractor): Int =
        (0 until ex.trackCount).firstOrNull { ex.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true }
            ?: throw ConvertException(ConvertError.NOT_AUDIO)

    /** Phần mở rộng khi file nguồn đã ở đúng vỏ chứa chuẩn của codec; null nếu cần đóng gói lại. */
    private fun nativeExtension(pfd: ParcelFileDescriptor, codec: Codec): String? {
        val s = magic(pfd)
        return when {
            codec == Codec.MP3 && (s.startsWith("ID3") || (s[0].code == 0xFF && s[1].code and 0xE0 == 0xE0)) -> "mp3"
            s.startsWith("fLaC") -> "flac"
            s.startsWith("OggS") -> if (codec == Codec.OPUS) "opus" else "ogg"
            s.startsWith("RIFF") && codec == Codec.PCM -> "wav"
            s.substring(4, 8) == "ftyp" && (codec == Codec.AAC || codec == Codec.OTHER) -> "m4a"
            else -> null
        }
    }

    private fun magic(pfd: ParcelFileDescriptor): String {
        val h = ByteArray(12)
        val ch = FileInputStream(pfd.fileDescriptor).channel
        val old = ch.position(); ch.position(0); ch.read(ByteBuffer.wrap(h)); ch.position(old)
        return String(h, Charsets.ISO_8859_1)
    }

    companion object {
        fun codecOf(mime: String) = when (mime.lowercase()) {
            "audio/mpeg", "audio/mpeg-l2", "audio/mp3" -> Codec.MP3
            "audio/mp4a-latm", "audio/aac", "audio/aac-adts" -> Codec.AAC
            "audio/opus" -> Codec.OPUS
            "audio/flac", "audio/x-flac" -> Codec.FLAC
            "audio/vorbis" -> Codec.VORBIS
            "audio/raw", "audio/wav", "audio/x-wav" -> Codec.PCM
            else -> Codec.OTHER
        }

        fun mimeFor(ext: String) = when (ext) {
            "mp3" -> "audio/mpeg"; "m4a" -> "audio/mp4"; "opus", "ogg" -> "audio/ogg"; "flac" -> "audio/flac"; "wav" -> "audio/x-wav"; else -> "audio/*"
        }

        internal fun MediaFormat.int(k: String) = runCatching { if (containsKey(k)) getInteger(k) else 0 }.getOrDefault(0)
        internal fun MediaFormat.long(k: String) = runCatching { if (containsKey(k)) getLong(k) else 0 }.getOrDefault(0)
    }
}

/** Mã hóa bằng bộ mã hóa có sẵn của Android. */
private class CodecSink(private val file: File, private val codec: Codec, override val sampleRate: Int, private val ch: Int, kbps: Int) : PcmSink {
    private val enc: MediaCodec
    private var mux: MediaMuxer? = null
    private var raw: FileOutputStream? = null
    private var track = -1
    private var headerWritten = false
    private var frames = 0L
    private val info = MediaCodec.BufferInfo()

    init {
        val mime = when (codec) { Codec.OPUS -> MediaFormat.MIMETYPE_AUDIO_OPUS; Codec.FLAC -> MediaFormat.MIMETYPE_AUDIO_FLAC; else -> MediaFormat.MIMETYPE_AUDIO_AAC }
        val f = MediaFormat.createAudioFormat(mime, sampleRate, ch)
        f.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 65536)
        when (codec) {
            Codec.FLAC -> { f.setInteger(MediaFormat.KEY_FLAC_COMPRESSION_LEVEL, 5); f.setInteger(MediaFormat.KEY_BIT_RATE, 0) }
            Codec.AAC -> { f.setInteger(MediaFormat.KEY_BIT_RATE, kbps * 1000 / if (ch == 1) 2 else 1); f.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC) }
            else -> f.setInteger(MediaFormat.KEY_BIT_RATE, kbps * 1000 / if (ch == 1) 2 else 1)
        }
        enc = try { MediaCodec.createEncoderByType(mime) } catch (e: Exception) { throw ConvertException(ConvertError.ENCODER, e) }
        try {
            enc.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            if (codec == Codec.FLAC) raw = FileOutputStream(file)
            else mux = MediaMuxer(file.path, if (codec == Codec.OPUS) MediaMuxer.OutputFormat.MUXER_OUTPUT_OGG else MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            enc.start()
        } catch (e: Exception) { enc.release(); throw ConvertException(ConvertError.ENCODER, e) }
    }

    override fun write(pcm: ShortArray, samples: Int) {
        var off = 0; var idle = 0
        while (off < samples) {
            val i = enc.dequeueInputBuffer(5_000)
            if (i >= 0) {
                idle = 0
                val b = enc.getInputBuffer(i)!!.order(ByteOrder.LITTLE_ENDIAN)
                b.clear()
                val n = minOf(b.capacity() / 2 / ch * ch, samples - off)
                b.asShortBuffer().put(pcm, off, n)
                enc.queueInputBuffer(i, 0, n * 2, frames * 1_000_000 / sampleRate, 0)
                frames += n / ch; off += n
            } else if (++idle > 2_000) throw ConvertException(ConvertError.ENCODER)
            drain(false)
        }
    }

    override fun finish() {
        var idle = 0
        while (true) {
            val i = enc.dequeueInputBuffer(5_000)
            if (i >= 0) { enc.queueInputBuffer(i, 0, 0, frames * 1_000_000 / sampleRate, MediaCodec.BUFFER_FLAG_END_OF_STREAM); break }
            drain(false)
            if (++idle > 2_000) throw ConvertException(ConvertError.ENCODER)
        }
        drain(true)
        if (codec == Codec.FLAC) { raw?.close(); patchFlacLength() } else mux?.stop()
    }

    private fun drain(toEnd: Boolean) {
        var idle = 0
        while (true) {
            val o = enc.dequeueOutputBuffer(info, if (toEnd) 10_000 else 0)
            when {
                o >= 0 -> {
                    idle = 0
                    val b = enc.getOutputBuffer(o)!!
                    b.position(info.offset); b.limit(info.offset + info.size)
                    val config = info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0
                    if (info.size > 0) {
                        if (codec == Codec.FLAC) { if (!config || !headerWritten) { if (config) header(b) else raw!!.channel.write(b) } }
                        else if (!config && track >= 0) mux!!.writeSampleData(track, b, info)
                    }
                    enc.releaseOutputBuffer(o, false)
                    if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
                }
                o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                    if (codec == Codec.FLAC) enc.outputFormat.getByteBuffer("csd-0")?.let { if (!headerWritten) header(it.duplicate()) }
                    else { track = mux!!.addTrack(enc.outputFormat); mux!!.start() }
                }
                !toEnd -> return
                ++idle > 1_000 -> throw ConvertException(ConvertError.ENCODER)
            }
        }
    }

    private fun header(b: ByteBuffer) {
        val h = ByteArray(b.remaining()).also { b.get(it) }
        if (h.size < 4 || String(h, 0, 4, Charsets.ISO_8859_1) != "fLaC") raw!!.write("fLaC".toByteArray())
        raw!!.write(h); headerWritten = true
    }

    /** Bộ mã hóa FLAC không biết trước độ dài; điền tổng số mẫu vào STREAMINFO để trình phát tua được. */
    private fun patchFlacLength() = RandomAccessFile(file, "rw").use { f ->
        if (f.length() < 42) throw ConvertException(ConvertError.ENCODER)
        f.seek(21); val b = f.read()
        f.seek(21); f.write((b and 0xF0) or ((frames ushr 32).toInt() and 0x0F)); f.writeInt(frames.toInt())
    }

    override fun close() {
        runCatching { enc.stop() }; runCatching { enc.release() }
        runCatching { mux?.release() }; runCatching { raw?.close() }
    }
}
