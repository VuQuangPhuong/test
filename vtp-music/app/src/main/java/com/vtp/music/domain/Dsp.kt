package com.vtp.music.domain

import kotlinx.serialization.Serializable
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

@Serializable
data class EqSettings(
    val enabled: Boolean = true,
    val preset: String = "Normal",
    val bands: List<Float> = List(10) { 0f },
    val bass: Float = 0f,        // 0..12 dB, kệ trầm 90 Hz
    val treble: Float = 0f,      // -12..12 dB, kệ bổng 8 kHz
    val virtualizer: Float = 0f, // 0..1, mở rộng âm trường
    val balance: Float = 0f,     // -1 trái .. 1 phải
) {
    companion object {
        val FREQS = listOf(31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000)
        val PRESETS: Map<String, List<Float>> = linkedMapOf(
            "Normal" to List(10) { 0f },
            "Acoustic" to listOf(3f, 3f, 2f, 1f, 1f, 1f, 2f, 2.5f, 2f, 1.5f),
            "Pop" to listOf(-1f, 0f, 1.5f, 3f, 3.5f, 2.5f, 1f, 0f, -0.5f, -1f),
            "Rock" to listOf(5f, 4f, 2.5f, 0.5f, -1f, -0.5f, 1.5f, 3f, 4f, 4f),
            "Ballad" to listOf(2f, 2f, 1f, 0f, 1f, 2f, 2f, 1.5f, 1f, 1f),
            "EDM" to listOf(6f, 5f, 2f, 0f, -1.5f, 0f, 1f, 2.5f, 4f, 4.5f),
            "Bass Boost" to listOf(7f, 6f, 4.5f, 2f, 0f, 0f, 0f, 0f, 0f, 0f),
            "Vocal" to listOf(-3f, -2f, -1f, 1f, 3f, 4f, 3.5f, 2f, 0.5f, -1f),
            "Bolero" to listOf(1.5f, 2f, 2.5f, 2f, 2f, 3f, 3f, 1.5f, 0.5f, 0f),
        )
        const val CUSTOM = "Custom"
    }
}

/** Bộ lọc biquad (RBJ Audio EQ Cookbook), dạng chuyển vị II, trạng thái riêng cho từng kênh. */
class Biquad(channels: Int) {
    var b0 = 1.0; var b1 = 0.0; var b2 = 0.0; var a1 = 0.0; var a2 = 0.0
    var active = false
    private val z1 = DoubleArray(channels)
    private val z2 = DoubleArray(channels)

    fun process(x: Double, ch: Int): Double {
        val y = b0 * x + z1[ch]
        z1[ch] = b1 * x - a1 * y + z2[ch]
        z2[ch] = b2 * x - a2 * y
        return y
    }

    fun reset() { z1.fill(0.0); z2.fill(0.0) }

    fun set(b0: Double, b1: Double, b2: Double, a0: Double, a1: Double, a2: Double) {
        this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0
        active = true
    }

    fun off() { if (active) { active = false; b0 = 1.0; b1 = 0.0; b2 = 0.0; a1 = 0.0; a2 = 0.0; reset() } }

    fun peaking(rate: Int, freq: Double, q: Double, db: Double) {
        if (abs(db) < 0.05 || freq >= rate * 0.47) return off()
        val a = 10.0.pow(db / 40); val w = 2 * PI * freq / rate; val al = sin(w) / (2 * q); val c = cos(w)
        set(1 + al * a, -2 * c, 1 - al * a, 1 + al / a, -2 * c, 1 - al / a)
    }

    fun shelf(rate: Int, freq: Double, db: Double, low: Boolean) {
        if (abs(db) < 0.05 || freq >= rate * 0.47) return off()
        val a = 10.0.pow(db / 40); val w = 2 * PI * freq / rate; val c = cos(w)
        val s = 2 * sqrt(a) * sin(w) / 2 * sqrt(2.0)
        if (low) set(a * ((a + 1) - (a - 1) * c + s), 2 * a * ((a - 1) - (a + 1) * c), a * ((a + 1) - (a - 1) * c - s),
            (a + 1) + (a - 1) * c + s, -2 * ((a - 1) + (a + 1) * c), (a + 1) + (a - 1) * c - s)
        else set(a * ((a + 1) + (a - 1) * c + s), -2 * a * ((a - 1) + (a + 1) * c), a * ((a + 1) + (a - 1) * c - s),
            (a + 1) - (a - 1) * c + s, 2 * ((a - 1) - (a + 1) * c), (a + 1) - (a - 1) * c - s)
    }
}

/**
 * Chuỗi xử lý stereo: EQ 10 băng → bass/treble → âm trường → cân bằng → gain → limiter chống vỡ tiếng.
 * Không phụ thuộc hiệu ứng phần cứng nên hoạt động giống nhau trên loa, tai nghe dây và Bluetooth.
 */
class DspEngine(private val rate: Int) {
    private val eq = List(10) { Biquad(2) }
    private val bass = Biquad(2)
    private val treble = Biquad(2)
    private var width = 0.0
    private var gl = 1.0
    private var gr = 1.0
    private var bypass = true

    private val delay = DoubleArray(LOOKAHEAD * 2)
    private var pos = 0
    private var env = 0.0
    private var gain = 1.0
    private val release = exp(-1.0 / (0.12 * rate))
    private val attack = 1 - exp(-1.0 / (LOOKAHEAD / 4.0))

    fun configure(s: EqSettings, extraGainDb: Float) {
        val on = s.enabled
        eq.forEachIndexed { i, b -> b.peaking(rate, EqSettings.FREQS[i].toDouble(), 1.41, if (on) s.bands[i].toDouble() else 0.0) }
        bass.shelf(rate, 90.0, if (on) s.bass.toDouble() else 0.0, true)
        treble.shelf(rate, 8000.0, if (on) s.treble.toDouble() else 0.0, false)
        width = if (on) s.virtualizer.toDouble() else 0.0
        val g = 10.0.pow(extraGainDb / 20.0)
        val bal = if (on) s.balance.toDouble() else 0.0
        gl = g * min(1.0, 1 - bal); gr = g * min(1.0, 1 + bal)
        bypass = eq.none { it.active } && !bass.active && !treble.active && width == 0.0 && gl == 1.0 && gr == 1.0
    }

    /** Xử lý tại chỗ mảng stereo xen kẽ, biên độ ±1. Đầu ra trễ [LOOKAHEAD] mẫu. */
    fun process(x: DoubleArray, frames: Int) {
        for (i in 0 until frames) {
            var l = x[2 * i]; var r = x[2 * i + 1]
            if (!bypass) {
                for (b in eq) if (b.active) { l = b.process(l, 0); r = b.process(r, 1) }
                if (bass.active) { l = bass.process(l, 0); r = bass.process(r, 1) }
                if (treble.active) { l = treble.process(l, 0); r = treble.process(r, 1) }
                if (width > 0) {
                    val m = (l + r) * 0.5 * (1 - 0.15 * width); val s = (l - r) * 0.5 * (1 + 1.2 * width)
                    l = m + s; r = m - s
                }
                l *= gl; r *= gr
            }
            env = max(max(abs(l), abs(r)), env * release)
            val target = if (env > CEILING) CEILING / env else 1.0
            gain += (target - gain) * if (target < gain) attack else 0.002
            val dl = delay[pos]; val dr = delay[pos + 1]
            delay[pos] = l; delay[pos + 1] = r
            pos = (pos + 2) % delay.size
            // Tín hiệu gốc trong ngưỡng đi qua nguyên vẹn; limiter chỉ can thiệp khi tăng âm quá mức.
            val g = if (bypass) 1.0 else gain
            x[2 * i] = (dl * g).coerceIn(-1.0, 1.0); x[2 * i + 1] = (dr * g).coerceIn(-1.0, 1.0)
        }
    }

    fun reset() { (eq + bass + treble).forEach { it.reset() }; delay.fill(0.0); env = 0.0; gain = 1.0; pos = 0 }

    companion object { const val LOOKAHEAD = 96; const val CEILING = 0.98 }
}

/** Đo độ lớn cảm nhận theo ITU-R BS.1770 / EBU R128 (integrated, có gating). */
class LoudnessMeter(private val rate: Int, private val channels: Int) {
    private val pre = Biquad(channels)
    private val rlb = Biquad(channels)
    private val step = rate / 10
    private var sum = 0.0
    private var n = 0
    private val hops = ArrayList<Double>()
    var peak = 0.0; private set

    init {
        run {
            val g = 3.999843853973347; val q = 0.7071752369554196; val k = tan(PI * 1681.974450955533 / rate)
            val vh = 10.0.pow(g / 20); val vb = vh.pow(0.4996667741545416); val a0 = 1 + k / q + k * k
            pre.set(vh + vb * k / q + k * k, 2 * (k * k - vh), vh - vb * k / q + k * k, a0, 2 * (k * k - 1), 1 - k / q + k * k)
        }
        run {
            val q = 0.5003270373238773; val k = tan(PI * 38.13547087602444 / rate); val a0 = 1 + k / q + k * k
            rlb.set(a0, -2 * a0, a0, a0, 2 * (k * k - 1), 1 - k / q + k * k) // tử số chuẩn: 1, -2, 1
        }
    }

    fun add(pcm: ShortArray, samples: Int) {
        var i = 0
        while (i + channels <= samples) {
            for (c in 0 until channels) {
                val x = pcm[i + c] / 32768.0
                if (abs(x) > peak) peak = abs(x)
                val y = rlb.process(pre.process(x, c), c)
                sum += y * y
            }
            i += channels
            if (++n == step) { hops += sum / step; sum = 0.0; n = 0 }
        }
    }

    /** LUFS, hoặc null nếu quá ngắn hoặc im lặng. */
    fun integrated(): Float? {
        if (hops.size < 4) return null
        val blocks = (0..hops.size - 4).map { (hops[it] + hops[it + 1] + hops[it + 2] + hops[it + 3]) / 4 }
        fun lufs(p: Double) = -0.691 + 10 * log10(p)
        val a = blocks.filter { it > 0 && lufs(it) > -70 }
        if (a.isEmpty()) return null
        val rel = lufs(a.average()) - 10
        val b = a.filter { lufs(it) > rel }
        return if (b.isEmpty()) null else lufs(b.average()).toFloat()
    }

    companion object {
        const val TARGET = -14f
        /** Gain đưa về -14 LUFS; phần tăng bị chặn theo đỉnh để không gây vỡ tiếng. */
        fun gainDb(lufs: Float?, peak: Float): Float {
            if (lufs == null) return 0f
            val g = TARGET - lufs
            if (g <= 0) return max(g, -15f)
            val headroom = if (peak > 0) (-20 * log10(peak)) - 1f else 0f
            return min(g, headroom.coerceIn(0f, 9f))
        }
    }
}

/** Đổi sample rate bằng bộ lọc sinc đa pha (cửa sổ Blackman). Dùng khi bộ mã hóa đích không nhận rate gốc. */
class Resampler(inRate: Int, outRate: Int, private val ch: Int) {
    private val l: Int
    private val m: Int
    private val half: Int
    private val table: Array<FloatArray>
    private var hist = ShortArray(0)
    private var histFrames: Int
    private var phase = 0 // vị trí đầu ra tính theo đơn vị 1/l mẫu vào
    private var index = 0

    init {
        fun gcd(a: Int, b: Int): Int = if (b == 0) a else gcd(b, a % b)
        val g = gcd(inRate, outRate)
        l = outRate / g; m = inRate / g
        val scale = min(1.0, l.toDouble() / m)
        half = (24 / scale).toInt()
        val cut = scale * 0.94
        table = Array(l) { p ->
            val f = p.toDouble() / l
            val w = DoubleArray(2 * half) { k ->
                val t = k - half + 1 - f
                val s = if (abs(t) < 1e-9) cut else sin(PI * cut * t) / (PI * t)
                val u = (t / half + 1) / 2
                s * if (u <= 0 || u >= 1) 0.0 else 0.42 - 0.5 * cos(2 * PI * u) + 0.08 * cos(4 * PI * u)
            }
            val sum = w.sum(); FloatArray(w.size) { (w[it] / sum).toFloat() }
        }
        histFrames = half - 1
        hist = ShortArray(histFrames * ch)
    }

    fun process(input: ShortArray, samples: Int): ShortArray {
        val buf = ShortArray(histFrames * ch + samples)
        System.arraycopy(hist, 0, buf, 0, histFrames * ch)
        System.arraycopy(input, 0, buf, histFrames * ch, samples)
        val frames = buf.size / ch
        val out = ShortArray((((frames - index).coerceAtLeast(0).toLong() * l / m + 2) * ch).toInt())
        var o = 0
        while (index + 2 * half <= frames) {
            val w = table[phase]
            for (c in 0 until ch) {
                var acc = 0f
                var p = index * ch + c
                for (k in w.indices) { acc += w[k] * buf[p]; p += ch }
                out[o++] = Math.round(acc).coerceIn(-32768, 32767).toShort()
            }
            phase += m
            index += phase / l
            phase %= l
        }
        val drop = min(index, frames)
        hist = buf.copyOfRange(drop * ch, frames * ch)
        histFrames = frames - drop
        index -= drop
        return if (o == out.size) out else out.copyOf(o)
    }

    fun flush(): ShortArray = process(ShortArray(half * ch), half * ch)
}
