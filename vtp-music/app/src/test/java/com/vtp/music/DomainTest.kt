package com.vtp.music

import com.vtp.music.domain.*
import org.junit.Assert.*
import org.junit.Test
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt

class LinksTest {
    @Test fun nhan_moi_dang_link_YouTube() {
        for (u in listOf(
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ?si=abc", "https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD",
            "https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share", "https://m.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ", "http://youtube.com/live/dQw4w9WgXcQ",
        )) { assertEquals(u, "dQw4w9WgXcQ", Links.youtubeId(u)); assertEquals("yt:dQw4w9WgXcQ", Links.key(u)) }
    }
    @Test fun khong_nhan_nham() {
        assertNull(Links.youtubeId("https://notyoutube.com/watch?v=dQw4w9WgXcQ")); assertNull(Links.youtubeId("https://www.youtube.com/@kenh"))
        assertNull(Links.youtubeId("https://youtube.com.evil.net/watch?v=dQw4w9WgXcQ")); assertNull(Links.extract("không có link")); assertNull(Links.extract("file:///data/x.mp3"))
    }
    @Test fun tach_link_khoi_van_ban_chia_se() {
        assertEquals("https://youtu.be/dQw4w9WgXcQ", Links.extract("Nghe bài này nhé: https://youtu.be/dQw4w9WgXcQ."))
        assertEquals("https://a.vn/b.mp3", Links.extract("(https://a.vn/b.mp3)"))
        assertEquals("https://a.vn/Bai_(goc)", Links.extract("xem https://a.vn/Bai_(goc)!"))
    }
    @Test fun khoa_chong_trung_bo_tham_so_theo_doi_va_fragment() {
        assertEquals(Links.key("https://A.vn/n.mp3"), Links.key("https://a.vn:443/n.mp3?utm_source=x#t=1")); assertNotEquals(Links.key("https://a.vn/n?id=1"), Links.key("https://a.vn/n?id=2"))
    }
    @Test fun ten_file_tieng_Viet_trong_URL() = assertEquals("Có Chắc.mp3", Links.fileName("https://a.vn/nh%E1%BA%A1c/C%C3%B3%20Ch%E1%BA%AFc.mp3?x=1"))
}

class NamesTest {
    private val t = "Có Chắc Yêu Là Đây - Sơn Tùng M-TP (Official MV)"
    @Test fun giu_nguyen_tieu_de_goc() = assertEquals("$t.mp3", Names.fileName(t, "mp3"))
    @Test fun thay_ky_tu_cam() = assertEquals("AC-DC- 'Live' (1).mp3", Names.fileName("AC/DC: \"Live\"? <1>*..", "mp3"))
    @Test fun ten_qua_dai_bi_cat_theo_byte_va_khong_vo_ky_tu() {
        val n = Names.fileName("Đường dài ".repeat(60), "mp3"); assertTrue(n.toByteArray().size <= 255); assertTrue(n.endsWith(".mp3")); assertFalse('\uFFFD' in String(n.toByteArray()))
        assertFalse(Names.fileName("🎵".repeat(100), "mp3").any { false }); assertEquals(0, Names.baseName(Names.fileName("🎵".repeat(100), "mp3")).length % 2)
    }
    @Test fun ten_rong_van_hop_le() = assertEquals("VTP Music.mp3", Names.fileName("???", "mp3"))
    @Test fun loai_bo_nhan_khi_bat_tuy_chon() {
        assertEquals("Có Chắc Yêu Là Đây - Sơn Tùng M-TP", Names.clean(t)); assertEquals("Bài A", Names.clean("Bài A [Lyrics Video] (4K)")); assertEquals("Bài B", Names.clean("Bài B | Official Music Video"))
        assertEquals("Bài C (Remix)", Names.clean("Bài C (Remix)")); assertEquals("Audio", Names.clean("Audio")); assertEquals("Movie Theme", Names.clean("Movie Theme"))
        assertEquals("Nàng (Thơ Ca Audiophile)", Names.clean("Nàng (Thơ Ca Audiophile)"))
    }
    @Test fun tim_co_dau_va_khong_dau() {
        assertTrue(Names.matches(t, "co chac yeu la day")); assertTrue(Names.matches(t, "Có Chắc")); assertTrue(Names.matches(t, "SON TUNG")); assertFalse(Names.matches(t, "cò chắc"))
        assertTrue("dạng tổ hợp NFD", Names.matches(java.text.Normalizer.normalize(t, java.text.Normalizer.Form.NFD), "Đây"))
    }
}

class LyricsM3uTest {
    @Test fun lrc() {
        val l = Lyrics.parse("\uFEFF[ar:X]\n[offset:+500]\n[00:12.50]Dòng một\n[00:20.5][01:00]Điệp khúc\n[00:15.123]<00:15.2>Dòng <00:16.0>hai")
        assertTrue(l.synced); assertEquals(listOf(12000L, 14623L, 20000L, 59500L), l.lines.map { it.timeMs }); assertEquals("Dòng hai", l.lines[1].text)
        assertEquals(-1, l.indexAt(5000)); assertEquals(0, l.indexAt(12001)); assertEquals(3, l.indexAt(999999))
    }
    @Test fun loi_thuong() { val l = Lyrics.parse("Dòng 1\nDòng 2"); assertFalse(l.synced); assertEquals(2, l.lines.size) }
    @Test fun m3u_khu_hoi() {
        val e = listOf(M3uEntry("/storage/emulated/0/Music/VTP Music/Bài 1.mp3", "Bài 1", "Ca sĩ", 200), M3uEntry("b.mp3", "Bài 2", null, 10))
        val (n, r) = M3u.parse(M3u.write("Của tôi", e)); assertEquals("Của tôi", n); assertEquals(e.map { it.path }, r.map { it.path }); assertEquals("Ca sĩ - Bài 1", r[0].title); assertEquals(200, r[0].durationSec)
    }
}

class PlanTest {
    @Test fun khong_ma_hoa_lai_khi_cung_codec() {
        assertEquals(ConversionPlan.Action.COPY, ConversionPlan.of(Codec.MP3, true, OutputFormat.MP3_320).action); assertEquals(ConversionPlan.Action.REMUX, ConversionPlan.of(Codec.AAC, false, OutputFormat.AAC).action)
        assertEquals(ConversionPlan.Action.ENCODE, ConversionPlan.of(Codec.AAC, false, OutputFormat.MP3_320).action)
    }
    @Test fun giu_nguyen_goc_khong_bao_gio_ma_hoa_lossy() {
        for (c in Codec.entries) for (only in listOf(true, false)) ConversionPlan.of(c, only, OutputFormat.ORIGINAL).let { if (it.action == ConversionPlan.Action.ENCODE) assertEquals(Codec.FLAC, it.codec) else assertEquals(c, it.codec) }
    }
    @Test fun uoc_luong_dung_luong() = assertEquals(9_600_000, OutputFormat.MP3_320.estimateBytes(240_000, 0))
}

class DspTest {
    private val rate = 48000
    private fun sine(f: Double, amp: Double, frames: Int, r: Int = rate) = DoubleArray(frames * 2) { amp * sin(2 * PI * f * (it / 2) / r) }
    private fun rmsDb(x: DoubleArray, from: Int): Double { var s = 0.0; for (i in from until x.size) s += x[i] * x[i]; return 20 * log10(sqrt(s / (x.size - from))) }
    private fun gain(f: Double, s: EqSettings, extra: Float = 0f, amp: Double = 0.05): Double {
        val x = sine(f, amp, rate); val before = rmsDb(x, rate); DspEngine(rate).apply { configure(s, extra) }.process(x, rate); return rmsDb(x, rate) - before
    }
    @Test fun EQ_phang_truyen_nguyen_ven_tung_mau() {
        val x = sine(997.0, 1.0, 4000); val y = x.copyOf(); DspEngine(rate).apply { configure(EqSettings(), 0f) }.process(y, 4000)
        for (i in 0 until (4000 - DspEngine.LOOKAHEAD) * 2) assertEquals(x[i], y[i + DspEngine.LOOKAHEAD * 2], 1e-12)
    }
    @Test fun moi_bang_tang_dung_tai_tan_so_cua_no() = EqSettings.FREQS.forEachIndexed { i, f ->
        val s = EqSettings(bands = List(10) { if (it == i) 6f else 0f }); assertEquals("$f Hz", 6.0, gain(f.toDouble(), s), 0.4)
    }
    @Test fun bass_va_treble_dung_huong() {
        assertEquals(9.0, gain(30.0, EqSettings(bass = 9f)), 1.0); assertEquals(0.0, gain(2000.0, EqSettings(bass = 9f)), 0.3)
        assertEquals(6.0, gain(16000.0, EqSettings(treble = 6f)), 1.0); assertEquals(0.0, gain(300.0, EqSettings(treble = -6f)), 0.3)
    }
    @Test fun limiter_khong_de_vuot_nguong_khi_tang_qua_muc() {
        for (f in listOf(40.0, 997.0, 9000.0)) { val x = sine(f, 0.9, rate); DspEngine(rate).apply { configure(EqSettings(bass = 12f, bands = List(10) { 12f }), 9f) }.process(x, rate); assertTrue("$f", x.all { abs(it) <= 1.0 }); val clipped = x.count { abs(it) >= 0.99999 }; assertTrue("$f cắt $clipped", clipped < rate / 50) }
    }
    @Test fun can_bang_trai_phai() { val x = sine(500.0, 0.3, 2000); DspEngine(rate).apply { configure(EqSettings(balance = 1f), 0f) }.process(x, 2000); assertTrue((400 until 2000).all { abs(x[2 * it]) < 1e-9 }); assertTrue((400 until 2000).any { abs(x[2 * it + 1]) > 0.2 }) }
    @Test fun moi_preset_on_dinh() = EqSettings.PRESETS.forEach { (n, b) -> assertEquals(10, b.size); val x = sine(100.0, 0.5, rate); DspEngine(rate).apply { configure(EqSettings(bands = b), 0f) }.process(x, rate); assertTrue(n, x.all { it.isFinite() }) }

    /** Tín hiệu chuẩn EBU Tech 3341: sin 1 kHz stereo -23 dBFS phải đọc -23 LUFS. */
    @Test fun do_LUFS_theo_EBU_3341() = listOf(44100, 48000).forEach { r ->
        val a = Math.pow(10.0, -23 / 20.0); val pcm = ShortArray(r * 20 * 2) { Math.round(a * sin(2 * PI * 1000 * (it / 2) / r) * 32768).toInt().toShort() }
        assertEquals(-23.0, LoudnessMeter(r, 2).apply { add(pcm, pcm.size) }.integrated()!!.toDouble(), 0.1)
    }
    @Test fun gain_chuan_hoa_khong_vuot_dinh() { assertEquals(0f, LoudnessMeter.gainDb(null, 0f)); assertEquals(-6f, LoudnessMeter.gainDb(-8f, 1f), 0.01f); assertEquals(0f, LoudnessMeter.gainDb(-20f, 1f), 0.01f); assertEquals(5.02f, LoudnessMeter.gainDb(-20f, 0.5f), 0.01f) }

    @Test fun doi_sample_rate_giu_dung_do_dai_bien_do_va_khong_meo() {
        for ((a, b) in listOf(44100 to 48000, 96000 to 48000, 88200 to 44100, 22050 to 48000)) {
            val f = 997.0; val n = a * 2; val src = ShortArray(n * 2) { (16000 * sin(2 * PI * f * (it / 2) / a)).toInt().toShort() }
            val rs = Resampler(a, b, 2); val out = ArrayList<Short>(); var i = 0
            while (i < src.size) { val k = minOf(2048 * 2 + 2 * (i % 7), src.size - i); val part = src.copyOfRange(i, i + k); rs.process(part, k).forEach(out::add); i += k }
            rs.flush().forEach(out::add)
            assertEquals("$a->$b", b * 2.0, out.size / 2.0, 3.0)
            var err = 0.0; for (k in 2000 until b) { val e = out[2 * k] - 16000 * sin(2 * PI * f * k / b); err = max(err, abs(e)) }
            assertTrue("$a->$b sai số $err", err < 16000 * 0.001 + 2)
        }
    }
}
