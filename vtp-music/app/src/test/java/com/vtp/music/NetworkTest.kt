package com.vtp.music

import com.vtp.music.domain.Denial
import com.vtp.music.source.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import mockwebserver3.SocketEffect
import okhttp3.OkHttpClient
import okio.Buffer
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.random.Random

class NetworkTest {
    @get:Rule val dir = TemporaryFolder()
    private val server = MockWebServer(); private val client = OkHttpClient(); private val dl = HttpDownloader(client)
    private val data = Random(1).nextBytes(400_000)
    @Before fun up() = server.start()
    @After fun down() = server.close()
    private fun res(code: Int = 200, type: String? = "audio/mpeg", body: ByteArray = ByteArray(0), vararg h: Pair<String, String>) =
        MockResponse.Builder().code(code).apply { type?.let { setHeader("Content-Type", it) }; h.forEach { setHeader(it.first, it.second) }; body(Buffer().write(body)) }
    private fun url(p: String = "/a.mp3") = server.url(p).toString()
    private suspend fun get(f: File, v: String? = null, on: suspend (Long, Long) -> Unit = { _, _ -> }): String? { var out: String? = null; dl.download(url(), f, v, "a.mp3", { out = it.validator }, on); return out }

    /** Máy chủ giả có hỗ trợ Range giống máy chủ thật. */
    private fun ranged(etag: String = "\"v1\"", slow: Boolean = false) { server.dispatcher = object : Dispatcher() {
        override fun dispatch(request: RecordedRequest): MockResponse {
            val from = Regex("bytes=(\\d+)-").find(request.headers["Range"].orEmpty())?.groupValues?.get(1)?.toInt()
            val b = if (from != null && request.headers["If-Range"].let { it == null || it == etag }) res(206, body = data.copyOfRange(from, data.size), h = arrayOf("Content-Range" to "bytes $from-${data.size - 1}/${data.size}", "ETag" to etag))
            else res(body = data, h = arrayOf("ETag" to etag))
            return (if (slow) b.throttleBody(20_000, 50, TimeUnit.MILLISECONDS) else b).build()
        }
    } }

    @Test fun tai_du_va_dung_noi_dung() = runBlocking<Unit> { ranged(); val f = dir.newFile(); assertEquals("\"v1\"", get(f)); assertArrayEquals(data, f.readBytes()) }
    @Test fun tam_dung_roi_tiep_tuc_tu_cho_dung() = runBlocking<Unit> {
        ranged(slow = true); val f = dir.newFile(); val job = launch(Dispatchers.IO) { get(f) }; while (f.length() < 60_000) delay(10); val t = System.nanoTime(); job.cancelAndJoin(); assertTrue("hủy phải nhanh", System.nanoTime() - t < 1_500_000_000)
        val part = f.length(); assertTrue(part in 60_000 until data.size); server.takeRequest(); ranged(); get(f, "\"v1\""); assertArrayEquals(data, f.readBytes()); assertEquals("bytes=$part-", server.takeRequest().headers["Range"])
    }
    @Test fun file_tren_may_chu_da_doi_thi_tai_lai_tu_dau() = runBlocking<Unit> { ranged("\"v2\""); val f = dir.newFile().apply { writeBytes(ByteArray(1000)) }; assertEquals("\"v2\"", get(f, "\"v1\"")); assertArrayEquals(data, f.readBytes()) }
    @Test fun mat_mang_giua_chung_giu_lai_phan_da_tai() = runBlocking<Unit> {
        server.enqueue(res(body = data, h = arrayOf("ETag" to "\"v1\"")).onResponseBody(SocketEffect.CloseSocket()).build()); val f = dir.newFile()
        assertThrows(IOException::class.java) { runBlocking { get(f) } }; val part = f.length(); assertTrue("$part", part < data.size)
        ranged(); get(f, "\"v1\""); assertArrayEquals(data, f.readBytes())
    }
    @Test fun trang_HTML_khong_bao_gio_duoc_luu_thanh_nhac() = runBlocking<Unit> { server.enqueue(res(type = "text/html", body = "<html>".toByteArray()).build()); val f = dir.newFile(); assertThrows(NotMediaException::class.java) { runBlocking { get(f) } }; assertEquals(0, f.length()) }
    @Test fun loi_HTTP_bao_dung_ma() { server.enqueue(res(403).build()); assertEquals(403, assertThrows(HttpStatusException::class.java) { runBlocking { get(dir.newFile()) } }.code) }

    private val direct = DirectProvider(client) { RemoteProbe.Info("Tiêu đề", "Ca sĩ", null, "2020", 6000, 192000) }
    @Test fun link_truc_tiep_nhan_dien_du_thong_tin() = runBlocking<Unit> {
        ranged(); val t = direct.analyze(url("/C%C3%B3%20Ch%E1%BA%AFc.mp3")).tracks.single()
        assertEquals("Có Chắc.mp3", t.fileName); assertEquals(data.size.toLong(), t.sizeBytes); assertTrue(t.resumable); assertEquals("Ca sĩ", t.artist); assertEquals(6000, t.durationMs)
    }
    @Test fun nguon_khong_duoc_phep_bi_tu_choi_ro_rang() = runBlocking<Unit> {
        for ((r, d) in listOf(res(403) to Denial.ACCESS_RESTRICTED, res(404) to Denial.NOT_FOUND, res(type = "text/html; charset=utf-8") to Denial.NOT_MEDIA, res(type = "application/vnd.apple.mpegurl") to Denial.NOT_MEDIA)) { server.enqueue(r.build()); val i = direct.analyze(url()); assertEquals(d, i.denial); assertFalse(i.downloadable) }
        server.enqueue(res(500).build()); assertThrows(IOException::class.java) { runBlocking { direct.analyze(url()) } }
    }
    @Test fun ten_file_trong_Content_Disposition() {
        assertEquals("Nhạc.mp3", DirectProvider.disposition("attachment; filename=\"x.mp3\"; filename*=UTF-8''Nh%E1%BA%A1c.mp3")); assertEquals("a b.mp3", DirectProvider.disposition("attachment; filename=\"a b.mp3\"")); assertEquals("e.mp3", DirectProvider.disposition("attachment; filename=\"../../e.mp3\""))
    }
    @Test fun YouTube_doc_thong_tin_nhung_khong_bao_gio_cho_tai() = runBlocking<Unit> {
        val p = YouTubeProvider(client, server.url("/oembed"))
        server.enqueue(res(type = "application/json", body = """{"title":"Có Chắc Yêu Là Đây | Official MV","author_name":"Sơn Tùng M-TP Official","thumbnail_url":"https://i.ytimg.com/x.jpg"}""".toByteArray()).build())
        val i = p.analyze("https://youtu.be/dQw4w9WgXcQ?si=1"); assertEquals("Có Chắc Yêu Là Đây | Official MV", i.title); assertEquals("Sơn Tùng M-TP Official", i.channel); assertNull("không suy đoán nghệ sĩ", i.artist); assertEquals("dQw4w9WgXcQ", i.videoId)
        assertFalse(i.downloadable); assertEquals(Denial.YOUTUBE_NO_LICENSED_DOWNLOAD, i.denial); assertNull("không gửi cookie", server.takeRequest().headers["Cookie"])
        server.enqueue(res(type = "application/json", body = """{"title":"A","author_name":"Mỹ Tâm - Topic"}""".toByteArray()).build()); assertEquals("Mỹ Tâm", p.analyze("https://music.youtube.com/watch?v=dQw4w9WgXcQ").artist)
        server.enqueue(res(404, null).build()); assertEquals(Denial.NOT_FOUND, p.analyze("https://youtu.be/dQw4w9WgXcQ").denial)
    }
    @Test fun Internet_Archive_chon_ban_tot_nhat_cua_tung_bai() = runBlocking<Unit> {
        val p = InternetArchiveProvider(client, server.url("/"))
        server.enqueue(res(type = "application/json", body = """{"metadata":{"title":"Album","creator":["A","B"],"date":"1999-01-01"},"files":[{"name":"d1/01 Bài.flac","source":"original","title":"Bài","length":"61.5","size":"900"},{"name":"d1/01 Bài.mp3","source":"derivative","original":"d1/01 Bài.flac","length":"01:01"},{"name":"02.mp3","source":"original","length":"02:03"},{"name":"x.png","source":"original"},{"name":"03.mp3","source":"original","private":"true"}]}""".toByteArray()).build())
        val i = p.analyze("https://archive.org/details/item_1"); assertEquals(listOf("01 Bài.flac", "02.mp3"), i.tracks.map { it.fileName }); assertEquals("A, B", i.tracks[0].artist); assertEquals(61500, i.tracks[0].durationMs); assertEquals(123000, i.tracks[1].durationMs); assertTrue(i.tracks[0].url.endsWith("/download/item_1/d1/01%20B%C3%A0i.flac")); assertEquals("1999", i.tracks[0].year)
        server.enqueue(res(type = "application/json", body = """{"metadata":{"title":"X","access-restricted-item":"true"},"files":[{"name":"a.mp3"}]}""".toByteArray()).build()); assertEquals(Denial.ACCESS_RESTRICTED, p.analyze("https://archive.org/details/y").denial)
    }
}
