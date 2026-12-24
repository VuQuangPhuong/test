package com.vtp.music

import android.content.Intent
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.ParcelFileDescriptor
import androidx.core.net.toUri
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.vtp.music.audio.AudioConverter
import com.vtp.music.audio.ConvertError
import com.vtp.music.audio.ConvertException
import com.vtp.music.audio.Tagger
import com.vtp.music.audio.Tags
import com.vtp.music.data.LibraryRepository
import com.vtp.music.data.MediaFiles
import com.vtp.music.data.MusicDao
import com.vtp.music.data.SettingsRepository
import com.vtp.music.data.Song
import com.vtp.music.data.Task
import com.vtp.music.data.TaskDao
import com.vtp.music.data.TaskError
import com.vtp.music.data.TaskStatus
import com.vtp.music.domain.Codec
import com.vtp.music.domain.OutputFormat
import com.vtp.music.download.Submit
import com.vtp.music.download.TaskEngine
import dagger.hilt.android.EntryPointAccessors
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okio.Buffer
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.concurrent.TimeUnit
import kotlin.math.abs

fun entry(): TestEntry = EntryPointAccessors.fromApplication(InstrumentationRegistry.getInstrumentation().targetContext.applicationContext, TestEntry::class.java)

/** Chạy trên Android thật/máy ảo: MediaCodec, LAME native, MediaStore, WorkManager đều là bản thật. */
@RunWith(AndroidJUnit4::class)
class PipelineTest {
    private val app = InstrumentationRegistry.getInstrumentation().targetContext
    private val assets = InstrumentationRegistry.getInstrumentation().context.assets
    private val e = entry()
    private val server = MockWebServer()
    @Volatile private var served = mutableMapOf<String, Pair<String, ByteArray>>()
    @Volatile private var slow = false

    private fun asset(n: String) = assets.open(n).use { it.readBytes() }
    private fun temp(n: String) = File(app.cacheDir, n).apply { writeBytes(asset(n)) }
    private fun pfd(f: File) = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)

    @Before fun up() = runBlocking {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val (type, body) = served[request.url.encodedPath] ?: return MockResponse(code = 404)
                val from = Regex("bytes=(\\d+)-(\\d*)").find(request.headers["Range"].orEmpty())
                val b = MockResponse.Builder().setHeader("Content-Type", type).setHeader("ETag", "\"${body.size}\"")
                if (from != null) {
                    val a = from.groupValues[1].toInt(); val z = from.groupValues[2].toIntOrNull()?.coerceAtMost(body.size - 1) ?: (body.size - 1)
                    b.code(206).setHeader("Content-Range", "bytes $a-$z/${body.size}").body(Buffer().write(body, a, z - a + 1))
                } else b.body(Buffer().write(body))
                if (slow) b.throttleBody(8_000, 200, TimeUnit.MILLISECONDS)
                return b.build()
            }
        }
        server.start()
        e.settings().update { com.vtp.music.data.AppSettings() }
        clean()
    }

    @After fun down() = runBlocking { server.close(); clean() }

    private suspend fun clean() {
        e.tasks().allNow().forEach { e.engine().cancel(it.id) }
        val songs = e.music().songsNow(); e.files().delete(songs); e.music().deleteSongs(songs.map { it.id })
    }

    private suspend fun await(id: Long, vararg want: TaskStatus = arrayOf(TaskStatus.COMPLETED)): Task = withTimeout(120_000) {
        while (true) { val t = e.tasks().get(id)!!; if (t.status in want) return@withTimeout t; if (t.status == TaskStatus.FAILED) fail("Thất bại: ${t.error} ${t.errorDetail}"); delay(100) }
        @Suppress("UNREACHABLE_CODE") error("")
    }

    private fun durationOf(uri: String): Long = MediaMetadataRetriever().run { setDataSource(app, uri.toUri()); extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)!!.toLong().also { release() } }

    // ---- Chuyển đổi ----

    private fun convert(name: String, f: OutputFormat): Pair<File, com.vtp.music.audio.Converted> {
        val src = temp(name); val before = src.readBytes(); val out = File(app.cacheDir, "out-$name-$f")
        val r = pfd(src).use { p -> e.converter().convert(p, e.converter().probe(p), out, f, {}, {}) }
        assertArrayEquals("File gốc bị thay đổi", before, src.readBytes())
        val final = File(out.path + "." + r.ext).also { assertTrue(out.renameTo(it)) }
        // Đọc lại bằng bộ giải mã của Android.
        pfd(final).use { p -> val q = e.converter().probe(p); assertEquals("$name $f", r.codec, q.codec); assertFalse(q.hasVideo); assertEquals("$name $f thời lượng", 6000.0, q.durationMs.toDouble(), 150.0); val (lufs, peak) = e.converter().loudness(p) {}; assertNotNull(lufs); assertTrue("im lặng?", peak > 0.05f) }
        return final to r
    }

    @Test fun tach_mp3_320_tu_moi_loai_video() { for (v in listOf("video.mp4", "video.webm", "video.mov")) { val (_, r) = convert(v, OutputFormat.MP3_320); assertEquals(Codec.MP3, r.codec); assertEquals(320_000, r.bitrate); assertEquals(2, r.channels); assertTrue(r.reencoded) } }
    @Test fun video_mkv_co_san_mp3_khong_bi_nen_lai() { val (_, r) = convert("video.mkv", OutputFormat.MP3_320); assertFalse(r.reencoded); assertEquals(Codec.MP3, r.codec) }
    @Test fun moi_bitrate_mp3() { for (f in listOf(OutputFormat.MP3_128, OutputFormat.MP3_192, OutputFormat.MP3_256)) { val (file, r) = convert("tone.wav", f); assertEquals(44100, r.sampleRate); assertEquals(f.kbps * 6000.0 / 8, file.length().toDouble(), 6000.0) } }
    @Test fun ma_hoa_aac() { convert("tone.wav", OutputFormat.AAC) }
    @Test fun ma_hoa_opus() { val (_, r) = convert("tone.wav", OutputFormat.OPUS); assertEquals(48000, r.sampleRate) }
    @Test fun ma_hoa_flac_khong_mat_du_lieu() {
        val (f, _) = convert("tone.wav", OutputFormat.FLAC)
        assertTrue(f.length() < temp("tone.wav").length())
        val a = pfd(temp("tone.wav")).use { e.converter().loudness(it) {} }; val b = pfd(f).use { e.converter().loudness(it) {} }; assertEquals(a.first!!, b.first!!, 0.001f); assertEquals(a.second, b.second, 0.0001f)
    }
    @Test fun wav_96khz_24bit_va_am_thanh_5_1() { convert("hires.wav", OutputFormat.MP3_320).second.let { assertEquals(48000, it.sampleRate) }; convert("surround.m4a", OutputFormat.MP3_320).second.let { assertEquals(2, it.channels) } }
    @Test fun giu_nguyen_goc() {
        assertArrayEquals(asset("tone.mp3"), convert("tone.mp3", OutputFormat.ORIGINAL).first.readBytes())
        convert("video.mp4", OutputFormat.ORIGINAL).second.let { assertEquals(Codec.AAC, it.codec); assertFalse(it.reencoded) }
        convert("video.webm", OutputFormat.ORIGINAL).second.let { assertEquals(Codec.OPUS, it.codec); assertFalse(it.reencoded) }
    }
    @Test fun ghi_the_len_file_do_android_tao() {
        val cover = asset("cover.jpg")
        for ((n, f) in listOf("tone.wav" to OutputFormat.MP3_320, "tone.wav" to OutputFormat.AAC, "tone.wav" to OutputFormat.OPUS, "tone.wav" to OutputFormat.FLAC, "video.mp4" to OutputFormat.ORIGINAL)) {
            val (file, r) = convert(n, f); Tagger.write(file, r.codec, Tags("Có Chắc Yêu Là Đây", "Sơn Tùng M-TP", sourceUrl = "https://a.vn/x", cover = cover))
            val m = MediaMetadataRetriever().apply { setDataSource(file.path) }
            assertEquals("$f", "Có Chắc Yêu Là Đây", m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)); assertEquals("$f", "Sơn Tùng M-TP", m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST)); assertNotNull("$f bìa", m.embeddedPicture)
            assertEquals(6000.0, m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)!!.toDouble(), 150.0); m.release()
        }
    }
    @Test fun file_hong_va_video_khong_tieng() {
        for (n in listOf("corrupt.mp3", "truncated.mp4", "silent.mp4")) {
            val x = assertThrows(n, ConvertException::class.java) { convert(n, OutputFormat.MP3_320) }; assertTrue("$n ${x.error}", x.error in setOf(ConvertError.CORRUPT, ConvertError.NOT_AUDIO))
        }
    }

    // ---- Tải → chuyển đổi → lưu ----

    private suspend fun link(path: String, type: String, file: String, title: String? = null, force: Boolean = false): Submit { served[path] = type to asset(file); return e.engine().submitLink(server.url(path).toString(), title = title, force = force) }

    @Test fun tai_link_truc_tiep_ra_mp3_co_dau_va_metadata() = runBlocking<Unit> {
        val name = "Có Chắc Yêu Là Đây - Sơn Tùng M-TP (Official MV)"
        val t = await((link("/v.mp4", "video/mp4", "video.mp4", name) as Submit.Added).taskId)
        val s = e.music().song(t.resultSongId!!)!!
        assertEquals("$name.mp3", s.fileName); assertEquals("Music/VTP Music", s.folder); assertEquals(320_000, s.bitrate); assertEquals(Codec.MP3, s.codec); assertTrue(durationOf(s.uri) in 5850..6150)
        // File có thật trong bộ nhớ dùng chung và MediaStore thấy nó là nhạc.
        assertTrue(e.files().exists(s.uri)); assertTrue(e.files().scan().any { it.uri == s.uri })
        assertTrue("còn file tạm", e.files().workDir.listFiles().isNullOrEmpty())
        // Tải lại cùng link thì nhận ra bài đã có.
        assertTrue(e.engine().submitLink(server.url("/v.mp4").toString() + "?utm_source=x") is Submit.SongExists)
        // Link khác nhưng cùng nội dung: không tạo file thứ hai.
        val d = await((link("/khac.mp4", "video/mp4", "video.mp4") as Submit.Added).taskId); assertTrue(d.duplicate); assertEquals(s.id, d.resultSongId); assertEquals(1, e.music().songsNow().count { it.downloaded })
    }

    @Test fun the_va_anh_bia_co_san_duoc_giu() = runBlocking<Unit> {
        val s = e.music().song(await((link("/t.mp3", "audio/mpeg", "tagged.mp3") as Submit.Added).taskId).resultSongId!!)!!
        assertEquals("Có Chắc Yêu Là Đây", s.title); assertEquals("Sơn Tùng M-TP", s.artist); assertEquals("Đĩa đơn", s.album); assertNotNull(e.files().embeddedCover(s.uri)); assertEquals("Có Chắc Yêu Là Đây.mp3", s.fileName)
    }

    @Test fun tam_dung_tiep_tuc_va_huy() = runBlocking<Unit> {
        slow = true
        val id = (link("/s.wav", "audio/x-wav", "tone.wav") as Submit.Added).taskId
        withTimeout(60_000) { while ((e.engine().live.value[id]?.done ?: 0) < 50_000) delay(50) }
        e.engine().pause(id); delay(1500); val p = e.tasks().get(id)!!; assertEquals(TaskStatus.PAUSED, p.status); val have = File(p.tempPath!!).length(); assertTrue(have > 0); delay(800); assertEquals(have, File(p.tempPath).length())
        slow = false; e.engine().resume(id); await(id)
        slow = true; val id2 = (link("/s2.wav", "audio/x-wav", "hires.wav") as Submit.Added).taskId
        withTimeout(60_000) { while ((e.engine().live.value[id2]?.done ?: 0) < 20_000) delay(50) }
        e.engine().cancel(id2); assertNull(e.tasks().get(id2)); assertTrue(e.files().workDir.listFiles().orEmpty().none { it.name.startsWith("$id2.") })
    }

    /** Hồi quy: worker bị hệ thống hủy giữa lúc tải (mất mạng) từng làm bài đó kẹt mãi trong hàng đợi. */
    @Test fun worker_bi_huy_giua_chung_van_tai_tiep() = runBlocking<Unit> {
        slow = true
        val id = (link("/m.wav", "audio/x-wav", "tone.wav") as Submit.Added).taskId
        withTimeout(60_000) { while ((e.engine().live.value[id]?.done ?: 0) < 50_000) delay(50) }
        androidx.work.WorkManager.getInstance(app).cancelUniqueWork("vtp-network")
        withTimeout(20_000) { while (e.tasks().get(id)!!.status != TaskStatus.WAITING_NETWORK) delay(50) }
        val part = File(e.tasks().get(id)!!.tempPath!!).length(); assertTrue("$part", part in 50_000 until asset("tone.wav").size.toLong())
        slow = false; e.engine().onNetworkRuleChanged(); await(id)
    }

    @Test fun nguon_khong_duoc_phep_va_file_hong_bao_that_bai_that() = runBlocking<Unit> {
        served["/web"] = "text/html" to "<html></html>".toByteArray()
        val w = await((e.engine().submitLink(server.url("/web").toString()) as Submit.Added).taskId, TaskStatus.WAITING_SOURCE); assertEquals(TaskError.NOT_MEDIA, w.error)
        val c = (link("/c.mp3", "audio/mpeg", "corrupt.mp3") as Submit.Added).taskId
        withTimeout(60_000) { while (e.tasks().get(c)!!.status != TaskStatus.FAILED) delay(100) }
        assertTrue(e.tasks().get(c)!!.error in setOf(TaskError.CORRUPT, TaskError.NOT_AUDIO)); assertEquals(0, e.music().songsNow().count { it.downloaded })
    }

    @Test fun nhap_file_tren_may_va_gan_vao_link_dang_cho() = runBlocking<Unit> {
        val src = temp("video.mov"); val uri = Uri.fromFile(src)
        val id = e.tasks().insert(Task(sourceUrl = "https://www.youtube.com/watch?v=dQw4w9WgXcQ", sourceKey = "yt:dQw4w9WgXcQ", title = "Bài từ YouTube", channel = "Kênh", format = OutputFormat.MP3_192, status = TaskStatus.WAITING_SOURCE, createdAt = 1))
        e.engine().attach(id, uri)
        val s = e.music().song(await(id).resultSongId!!)!!; assertEquals("Bài từ YouTube.mp3", s.fileName); assertEquals("yt:dQw4w9WgXcQ", s.sourceKey); assertTrue("file gốc phải còn", src.exists()); assertEquals("https://www.youtube.com/watch?v=dQw4w9WgXcQ", s.sourceUrl)
        assertTrue(e.engine().submitLink("https://youtu.be/dQw4w9WgXcQ") is Submit.SongExists)
    }

    @Test fun khoi_phuc_hang_doi_sau_khi_bi_tat_dot_ngot() = runBlocking<Unit> {
        served["/r.mp3"] = "audio/mpeg" to asset("tone.mp3")
        val id = e.tasks().insert(Task(sourceUrl = server.url("/r.mp3").toString(), sourceKey = "url:r", downloadUrl = server.url("/r.mp3").toString(), fileName = "r.mp3", format = OutputFormat.MP3_320, status = TaskStatus.DOWNLOADING, createdAt = 1))
        e.engine().recover(); await(id)
    }

    @Test fun sua_thong_tin_playlist_va_xoa_file() = runBlocking<Unit> {
        val s = e.music().song(await((link("/e.mp3", "audio/mpeg", "tone.mp3") as Submit.Added).taskId).resultSongId!!)!!
        assertEquals(com.vtp.music.data.EditResult.Saved, e.library().edit(s, Tags("Tên mới", "Nghệ sĩ", "Album", "", "2024", "Pop"), asset("cover.jpg")))
        MediaMetadataRetriever().run { setDataSource(app, s.uri.toUri()); assertEquals("Tên mới", extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)); assertNotNull(embeddedPicture); release() }
        val p = e.library().createPlaylist("Của tôi", listOf(s.id)); e.library().removeFromPlaylist(p, listOf(s.id)); assertTrue("xóa khỏi playlist không được xóa file", e.files().exists(s.uri)); e.library().deletePlaylist(p)
        assertNull(e.library().delete(listOf(e.music().song(s.id)!!))); assertFalse(e.files().exists(s.uri)); assertNull(e.music().song(s.id))
    }
}
