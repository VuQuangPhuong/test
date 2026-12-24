package com.vtp.music

import android.net.Uri
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.vtp.music.data.AppSettings
import com.vtp.music.data.Song
import com.vtp.music.data.TaskStatus
import com.vtp.music.domain.EqSettings
import com.vtp.music.domain.OutputFormat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** Phát nhạc thật qua PlaybackService, ExoPlayer và chuỗi DSP. */
@RunWith(AndroidJUnit4::class)
class PlaybackTest {
    @get:Rule val rule = createEmptyComposeRule()
    private val inst = InstrumentationRegistry.getInstrumentation()
    private val app = inst.targetContext
    private val e = entry()
    private val p = e.player()
    private lateinit var songs: List<Song>
    private lateinit var activity: ActivityScenario<MainActivity>

    private suspend fun <T> ui(b: suspend () -> T) = withContext(Dispatchers.Main) { b() }
    private suspend fun until(what: String, ms: Long = 60_000, c: suspend () -> Boolean) = try { withTimeout(ms) { while (!c()) delay(50) } } catch (x: kotlinx.coroutines.TimeoutCancellationException) { fail("Quá thời gian chờ: $what, trạng thái ${p.state.value.copy(queue = emptyList())}") }
    /** Đưa giao diện xuống nền như khi người dùng về màn hình chính; nhạc phải tiếp tục phát. */
    private suspend fun background() { activity.moveToState(androidx.lifecycle.Lifecycle.State.CREATED); delay(300); ui { p.connect() } }
    private suspend fun start(i: Int = 0) { ui { p.play(songs, i) }; until("phát") { p.state.value.isPlaying }; background() }
    private suspend fun pos() = ui { p.position }

    @Before fun up() = runBlocking {
        e.settings().update { AppSettings(format = OutputFormat.ORIGINAL) }
        val uris = listOf("tone.mp3", "tone.flac", "tone.m4a").map { n -> File(app.cacheDir, n).apply { writeBytes(inst.context.assets.open(n).use { it.readBytes() }) }.let(Uri::fromFile) }
        if (e.music().songsNow().size < 3) {
            e.engine().submitFiles(uris, true)
            withTimeout(120_000) { while (e.tasks().allNow().any { it.status !in setOf(TaskStatus.COMPLETED, TaskStatus.FAILED) } || e.music().songsNow().size < 3) delay(200) }
        }
        songs = e.music().songsNow().take(3); assertEquals(3, songs.size)
        // Android 15 chỉ cấp audio focus khi giao diện đang mở hoặc service phát nhạc đang chạy, giống lúc dùng thật.
        activity = ActivityScenario.launch(MainActivity::class.java)
        until("kết nối service") { runCatching { ui { p.connect() } }.isSuccess }
    }

    @After fun down() = runBlocking { e.sleep().cancel(); if (p.state.value.isPlaying) ui { p.toggle() }; e.settings().update { AppSettings() }; ui { e.eq().set(EqSettings()) }; delay(300); activity.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED); activity.close() }

    @Test fun phat_tua_va_tu_chuyen_bai() = runBlocking {
        e.levels().watchers.incrementAndGet()
        start(); until("chạy") { p.state.value.songId == songs[0].id && pos() > 800 }
        assertTrue("phổ sóng âm phải có dữ liệu thật", e.levels().bars.any { it > 0.2f }); e.levels().watchers.decrementAndGet()
        ui { p.seek(4500) }; until("tự chuyển bài 2") { p.state.value.songId == songs[1].id && p.state.value.isPlaying }
        ui { p.previous() }; ui { p.toggle() }; until("tạm dừng") { !p.state.value.isPlaying }
        delay(800); val a = pos(); delay(700); assertEquals(a, pos())
        assertTrue(e.music().song(songs[0].id)!!.lastPlayed > 0)
        ui { p.play(songs, 0) }; until("đếm lượt nghe sau nửa bài") { e.music().song(songs[0].id)!!.playCount > 0 }
    }

    @Test fun phat_khi_tat_man_hinh() = runBlocking {
        ui { p.play(songs, 0) }; until("phát") { p.state.value.isPlaying }
        inst.uiAutomation.executeShellCommand("input keyevent 223").close(); delay(2500)
        ui { p.connect() } // giao diện đã ngắt kết nối khi tắt màn hình; nối lại chỉ để đọc trạng thái
        val a = p.state.value.songId to pos(); delay(2500); val b = p.state.value.songId to pos()
        assertTrue("dừng khi tắt màn hình: $a -> $b", b.first != a.first || b.second > a.second + 500)
        inst.uiAutomation.executeShellCommand("input keyevent 224").close(); Unit
    }

    @Test fun crossfade_chuyen_bai_som_va_phat_tiep() = runBlocking {
        e.settings().update { it.copy(crossfadeSec = 2) }; delay(500)
        start()
        var last = 0L; until("chuyển bài bằng crossfade") { if (p.state.value.songId == songs[0].id) last = maxOf(last, pos()); p.state.value.songId == songs[1].id }
        assertTrue("phải chuyển trước khi hết bài, tại $last ms", last in 3000..5400)
        until("bài sau vẫn phát sau khi hòa âm xong") { p.state.value.songId == songs[1].id && pos() > 2300 && p.state.value.isPlaying }
    }

    @Test fun hen_gio_het_bai_va_eq() = runBlocking {
        ui { e.eq().set(EqSettings(bass = 8f, virtualizer = 0.5f, bands = List(10) { 3f })) }
        e.settings().update { it.copy(normalize = true, speed = 2f) }
        start(); until("chạy") { pos() > 500 }
        e.sleep().endOfTrack(); until("dừng khi hết bài") { !p.state.value.isPlaying && !e.sleep().state.value.active }
        until("đo độ lớn") { e.music().song(songs[0].id)!!.let { it.analyzed && it.lufs != null } }
        delay(700); val prof = e.music().eqProfilesNow(); assertTrue("cấu hình lưu theo thiết bị", prof.any { it.deviceKey == e.eq().device.value.key && "8.0" in it.json })
    }

    @Test fun hang_doi_ngau_nhien_va_khoi_phuc() = runBlocking {
        start(1); until("đủ hàng đợi") { p.state.value.queue.size == 3 }
        ui { p.move(0, 2) }; until("đổi thứ tự") { p.state.value.queue.map { it.songId } == listOf(songs[1].id, songs[2].id, songs[0].id) }
        ui { p.toggleShuffle() }; until("ngẫu nhiên") { p.state.value.shuffle && p.state.value.queue.map { it.songId }.toSet().size == 3 }; ui { p.toggleShuffle() }
        ui { p.toggle() }; until("tạm dừng") { !p.state.value.isPlaying }
        until("lưu hàng đợi") { e.settings().queue().ids == listOf(songs[1].id, songs[2].id, songs[0].id) }
        ui { p.remove(2) }; until("bỏ bài") { p.state.value.queue.size == 2 }
    }

    @Test fun man_hinh_dang_nghe_du_nut() = runBlocking {
        e.library().setLyrics(songs[0].id, "[00:00.50]Dòng lời thứ nhất\n[00:03.00]Dòng lời thứ hai")
        ui { p.play(songs, 0) }; until("phát") { p.state.value.isPlaying }; ui { p.cycleRepeat() }; ui { p.cycleRepeat() }
        activity.onActivity { it.startActivity(android.content.Intent(it, MainActivity::class.java).setAction(MainActivity.ACTION_PLAYER)) }
        for (label in listOf("Bài trước", "Bài tiếp", "Yêu thích", "Lặp lại một bài", "Ngẫu nhiên", "Sửa thông tin bài hát")) rule.waitUntil(20_000) { rule.onAllNodesWithContentDescription(label).fetchSemanticsNodes().isNotEmpty() }
        shot("dang-nghe")
        for ((tool, expect) in listOf("Hẹn giờ" to "Khi hết bài hiện tại", "Lời bài hát" to "Dòng lời thứ nhất", "Danh sách chờ" to "Danh sách chờ (3)")) {
            rule.onNodeWithText(tool).performClick(); rule.waitUntil(20_000) { rule.onAllNodesWithText(expect).fetchSemanticsNodes().isNotEmpty() }; shot("sheet-" + tool.length)
            inst.uiAutomation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK); rule.waitUntil(20_000) { rule.onAllNodesWithText(expect).fetchSemanticsNodes().isEmpty() }
        }
        rule.onNodeWithText("Equalizer").performClick(); rule.waitUntil(20_000) { rule.onAllNodesWithText("Bolero").fetchSemanticsNodes().isNotEmpty() || rule.onAllNodesWithText("Bass Boost").fetchSemanticsNodes().isNotEmpty() }; shot("equalizer")
        ui { p.cycleRepeat() }
    }

    private fun shot(name: String) {
        rule.waitForIdle(); Thread.sleep(900)
        val dir = File(app.getExternalFilesDir(null), "shots").apply { mkdirs() }
        inst.uiAutomation.takeScreenshot()?.let { b -> File(dir, "$name.png").outputStream().use { b.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) } }
    }

    @Test fun m3u_va_sao_luu() = runBlocking {
        val pid = e.library().createPlaylist("Nhạc trữ tình", songs.map { it.id }); val pl = com.vtp.music.data.PlaylistWithSongs(e.music().playlistsNow().first { it.id == pid }, songs)
        val m = File(app.cacheDir, "x.m3u8"); e.library().exportM3u(pl, Uri.fromFile(m)); e.library().deletePlaylist(pid); assertEquals(3 to 3, e.library().importM3u(Uri.fromFile(m), "x"))
        val imported = e.music().playlistsNow().single(); assertEquals("Nhạc trữ tình", imported.name)
        e.library().setFavorite(listOf(songs[0].id), true); val b = File(app.cacheDir, "b.json"); e.backup().export(Uri.fromFile(b))
        e.library().setFavorite(listOf(songs[0].id), false); e.library().deletePlaylist(imported.id)
        val r = e.backup().restore(Uri.fromFile(b)); assertEquals(r.total, r.matched); assertTrue(e.music().song(songs[0].id)!!.favorite); assertEquals(songs.map { it.id }, e.music().playlistSongsNow(e.music().playlistsNow().single().id).map { it.songId })
        e.library().deletePlaylist(e.music().playlistsNow().single().id)
    }
}
