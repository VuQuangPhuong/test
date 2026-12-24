package com.vtp.music

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessingPipeline
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import com.google.common.collect.ImmutableList
import com.vtp.music.domain.DspEngine
import com.vtp.music.domain.EqSettings
import com.vtp.music.playback.DspAudioProcessor
import com.vtp.music.playback.Levels
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.sin

class PlaybackDspTest {
    private class PassThrough : BaseAudioProcessor() {
        override fun onConfigure(f: AudioProcessor.AudioFormat) = f
        override fun queueInput(b: ByteBuffer) { replaceOutputBuffer(b.remaining()).put(b).flip() }
    }
    private fun pcm(frames: Int, ch: Int) = ByteBuffer.allocateDirect(frames * ch * 2).order(ByteOrder.nativeOrder()).apply { for (i in 0 until frames) repeat(ch) { putShort((9000 * sin(2 * PI * 440 * i / 44100)).toInt().toShort()) }; flip() }

    /** Hồi quy: có bộ xử lý đứng trước (cắt gapless) thì đuôi DSP từng bị phát lặp vô hạn, nhạc đứng khi sang bài khác định dạng. */
    @Test fun ket_thuc_bai_dung_mot_lan_va_du_mau() {
        for (ch in 1..2) for (before in listOf(false, true)) {
            val dsp = DspAudioProcessor(MutableStateFlow(EqSettings()), null)
            val p = AudioProcessingPipeline(if (before) ImmutableList.of<AudioProcessor>(PassThrough(), dsp) else ImmutableList.of<AudioProcessor>(dsp))
            assertEquals(2, p.configure(AudioProcessor.AudioFormat(44100, ch, C.ENCODING_PCM_16BIT)).channelCount); p.flush()
            var out = 0; val src = pcm(20_000, ch); var loops = 0
            fun drain() { while (true) { val b = p.output; if (!b.hasRemaining()) break; out += b.remaining(); b.position(b.limit()); if (++loops > 1000) fail("lặp vô hạn, before=$before") } }
            while (src.hasRemaining()) { p.queueInput(src); drain() }
            p.queueEndOfStream(); while (!p.isEnded) { drain(); if (++loops > 1000) fail("không kết thúc, before=$before") }
            assertEquals("ch=$ch before=$before", (20_000 + DspEngine.LOOKAHEAD) * 4, out)
        }
    }

    @Test fun pho_song_am_dung_tan_so() {
        val l = Levels(); l.watchers.set(1); fun peak(f: Double): Int { l.push(DoubleArray(4096) { 0.5 * sin(2 * PI * f * (it / 2) / 44100) }, 2048, 44100); return l.bars.indices.maxBy { l.bars[it] } }
        val a = peak(200.0); val b = peak(1500.0); val c = peak(9000.0); assertTrue("$a $b $c", a < b && b < c)
    }
}
