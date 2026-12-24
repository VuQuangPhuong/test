package com.vtp.music.audio

import java.io.Closeable
import java.io.File
import java.io.RandomAccessFile

internal object LameEncoder {
    init { System.loadLibrary("vtplame") }
    @JvmStatic external fun nativeInit(sampleRate: Int, channels: Int, kbps: Int): Long
    @JvmStatic external fun nativeOutRate(handle: Long): Int
    @JvmStatic external fun nativeEncode(handle: Long, pcm: ShortArray, frames: Int, channels: Int, out: ByteArray): Int
    @JvmStatic external fun nativeFlush(handle: Long, out: ByteArray): Int
    @JvmStatic external fun nativeInfoTag(handle: Long, out: ByteArray): Int
    @JvmStatic external fun nativeClose(handle: Long)
}

/** Đích nhận PCM 16-bit xen kẽ. */
interface PcmSink : Closeable {
    val sampleRate: Int
    fun write(pcm: ShortArray, samples: Int)
    fun finish()
}

class Mp3Sink(file: File, inputRate: Int, private val channels: Int, kbps: Int) : PcmSink {
    private var handle = LameEncoder.nativeInit(inputRate, channels, kbps)
    private val out: RandomAccessFile
    private val buf = ByteArray(CHUNK * 5 / 4 + 7200 + CHUNK * 5)
    override val sampleRate: Int

    init {
        if (handle == 0L) throw ConvertException(ConvertError.ENCODER)
        sampleRate = LameEncoder.nativeOutRate(handle)
        out = RandomAccessFile(file, "rw").apply { setLength(0) }
    }

    override fun write(pcm: ShortArray, samples: Int) {
        var off = 0
        while (off < samples) {
            val n = minOf(CHUNK * channels, samples - off)
            val part = if (off == 0 && n == samples) pcm else pcm.copyOfRange(off, off + n)
            emit(LameEncoder.nativeEncode(handle, part, n / channels, channels, buf))
            off += n
        }
    }

    override fun finish() {
        emit(LameEncoder.nativeFlush(handle, buf))
        // Khung Info chứa encoder delay/padding, trình phát dùng để nối bài liền mạch (gapless).
        val n = LameEncoder.nativeInfoTag(handle, buf)
        if (n in 1..buf.size) { out.seek(0); out.write(buf, 0, n) }
    }

    private fun emit(n: Int) {
        if (n < 0) throw ConvertException(ConvertError.ENCODER)
        if (n > 0) out.write(buf, 0, n)
    }

    override fun close() {
        if (handle != 0L) { LameEncoder.nativeClose(handle); handle = 0 }
        out.close()
    }

    private companion object { const val CHUNK = 4608 }
}
