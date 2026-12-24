package com.vtp.music.playback

import android.content.Context
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import com.vtp.music.data.EqProfile
import com.vtp.music.data.MusicDao
import com.vtp.music.domain.DspEngine
import com.vtp.music.domain.EqSettings
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import java.nio.ByteBuffer
import java.util.concurrent.atomic.AtomicInteger
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.log10
import kotlin.math.sin
import kotlin.math.sqrt

enum class OutputKind { SPEAKER, WIRED, BLUETOOTH }
data class OutputDevice(val key: String, val name: String, val kind: OutputKind)

/** Cấu hình âm thanh theo từng thiết bị đầu ra; tự đổi khi cắm tai nghe hoặc nối Bluetooth. */
@Singleton
class EqController @Inject constructor(@ApplicationContext context: Context, private val dao: MusicDao, private val scope: CoroutineScope) {
    private val audio = context.getSystemService(AudioManager::class.java)
    private val _device = MutableStateFlow(current())
    val device: StateFlow<OutputDevice> = _device
    private val _settings = MutableStateFlow(EqSettings())
    val settings: StateFlow<EqSettings> = _settings
    private var saver: Job? = null
    private var loader: Job? = null

    init {
        load(_device.value)
        audio.registerAudioDeviceCallback(object : AudioDeviceCallback() {
            override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>?) = refresh()
            override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>?) = refresh()
        }, Handler(Looper.getMainLooper()))
    }

    private fun refresh() { val d = current(); if (d != _device.value) { _device.value = d; load(d) } }

    private fun load(d: OutputDevice) {
        loader?.cancel()
        loader = scope.launch {
            _settings.value = dao.eqProfile(d.key)?.let { runCatching { Json.decodeFromString(EqSettings.serializer(), it.json) }.getOrNull() } ?: EqSettings()
        }
    }

    fun set(s: EqSettings) {
        loader?.cancel()
        _settings.value = s
        val d = _device.value
        saver?.cancel()
        saver = scope.launch { delay(400); dao.upsert(EqProfile(d.key, d.name, Json.encodeToString(EqSettings.serializer(), s))) }
    }

    private fun current(): OutputDevice {
        val out = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
        fun pick(vararg t: Int) = out.firstOrNull { it.type in t }
        val bt = intArrayOf(AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, 26 /* BLE_HEADSET */, 27 /* BLE_SPEAKER */)
        pick(*bt)?.let { val n = it.productName?.toString().orEmpty().ifBlank { "Bluetooth" }; return OutputDevice("bt:$n", n, OutputKind.BLUETOOTH) }
        pick(AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_USB_DEVICE)
            ?.let { return OutputDevice("wired", it.productName?.toString().orEmpty(), OutputKind.WIRED) }
        return OutputDevice("speaker", "", OutputKind.SPEAKER)
    }
}

/** Cắm [DspEngine] vào đường tín hiệu của ExoPlayer. */
@OptIn(UnstableApi::class)
class DspAudioProcessor(private val settings: StateFlow<EqSettings>, private val levels: Levels?) : BaseAudioProcessor() {
    /** Gain chuẩn hóa độ lớn của bài hiện tại. */
    @Volatile var gainDb = 0f
    private var engine: DspEngine? = null
    private var rate = 0
    private var applied: EqSettings? = null
    private var appliedGain = Float.NaN
    private var buf = DoubleArray(0)
    private var tailSent = false

    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT) throw AudioProcessor.UnhandledAudioFormatException(inputAudioFormat)
        if (inputAudioFormat.channelCount !in 1..2) return AudioProcessor.AudioFormat.NOT_SET
        return AudioProcessor.AudioFormat(inputAudioFormat.sampleRate, 2, C.ENCODING_PCM_16BIT)
    }

    private fun engine(): DspEngine {
        val r = inputAudioFormat.sampleRate
        var e = engine
        if (e == null || r != rate) { e = DspEngine(r); engine = e; rate = r; applied = null }
        val s = settings.value; val g = gainDb
        if (s !== applied || g != appliedGain) { e.configure(s, g); applied = s; appliedGain = g }
        return e
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val ch = inputAudioFormat.channelCount
        val frames = inputBuffer.remaining() / (2 * ch)
        if (frames == 0) return
        if (buf.size < frames * 2) buf = DoubleArray(frames * 2)
        val p = inputBuffer.position()
        for (i in 0 until frames) {
            val l = inputBuffer.getShort(p + i * 2 * ch) / 32768.0
            buf[2 * i] = l
            buf[2 * i + 1] = if (ch == 2) inputBuffer.getShort(p + i * 4 + 2) / 32768.0 else l
        }
        inputBuffer.position(p + frames * 2 * ch)
        render(frames)
    }

    private fun render(frames: Int) {
        engine().process(buf, frames)
        levels?.push(buf, frames, rate)
        val out = replaceOutputBuffer(frames * 4)
        for (i in 0 until frames * 2) out.putShort(Math.round(buf[i] * 32768.0).coerceIn(-32768, 32767).toInt().toShort())
        out.flip()
    }

    /** Đẩy nốt phần đang nằm trong bộ trễ của limiter để không cụt cuối bài. */
    override fun onQueueEndOfStream() {
        // AudioProcessingPipeline gọi lặp lại hàm này khi bộ xử lý đứng trước đã xong; chỉ được đẩy đuôi đúng một lần.
        if (engine == null || tailSent) return
        tailSent = true
        val n = DspEngine.LOOKAHEAD
        if (buf.size < n * 2) buf = DoubleArray(n * 2)
        buf.fill(0.0, 0, n * 2)
        render(n)
    }

    override fun onFlush() { engine?.reset(); tailSent = false }
    override fun onReset() { engine = null; tailSent = false; buf = DoubleArray(0) }
}

/** Phổ tần thật của âm thanh đang phát cho hiệu ứng sóng; chỉ tính khi màn hình đang hiển thị. Không cần quyền micro. */
class Levels {
    val watchers = AtomicInteger(0)
    @Volatile var bars = FloatArray(BARS); private set
    private val re = DoubleArray(N); private val im = DoubleArray(N); private val acc = DoubleArray(N)
    private var fill = 0
    private val win = DoubleArray(N) { 0.5 - 0.5 * cos(2 * PI * it / (N - 1)) }

    fun push(x: DoubleArray, frames: Int, rate: Int) {
        if (watchers.get() <= 0) return
        for (i in 0 until frames) {
            acc[fill++] = (x[2 * i] + x[2 * i + 1]) * 0.5
            if (fill == N) { fill = 0; compute(rate) }
        }
    }

    fun clear() { bars = FloatArray(BARS) }

    private fun compute(rate: Int) {
        for (i in 0 until N) { re[i] = acc[i] * win[i]; im[i] = 0.0 }
        fft()
        val out = FloatArray(BARS)
        for (b in 0 until BARS) {
            val f0 = 50.0 * Math.pow(14000.0 / 50, b.toDouble() / BARS); val f1 = 50.0 * Math.pow(14000.0 / 50, (b + 1.0) / BARS)
            val a = (f0 * N / rate).toInt().coerceIn(1, N / 2 - 1); val z = (f1 * N / rate).toInt().coerceIn(a, N / 2 - 1)
            var m = 0.0
            for (k in a..z) m = maxOf(m, sqrt(re[k] * re[k] + im[k] * im[k]) / (N / 4))
            out[b] = ((20 * log10(m + 1e-6) + 62 + b * 0.4) / 58).coerceIn(0.0, 1.0).toFloat()
        }
        bars = out
    }

    private fun fft() {
        var j = 0
        for (i in 1 until N) {
            var bit = N shr 1
            while (j and bit != 0) { j = j xor bit; bit = bit shr 1 }
            j = j xor bit
            if (i < j) { val t = re[i]; re[i] = re[j]; re[j] = t; val u = im[i]; im[i] = im[j]; im[j] = u }
        }
        var len = 2
        while (len <= N) {
            val ang = -2 * PI / len; val wr = cos(ang); val wi = sin(ang)
            var i = 0
            while (i < N) {
                var cr = 1.0; var ci = 0.0
                for (k in 0 until len / 2) {
                    val a = i + k; val b = a + len / 2
                    val tr = re[b] * cr - im[b] * ci; val ti = re[b] * ci + im[b] * cr
                    re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti
                    val nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr
                }
                i += len
            }
            len = len shl 1
        }
    }

    companion object { const val BARS = 36; private const val N = 1024 }
}
