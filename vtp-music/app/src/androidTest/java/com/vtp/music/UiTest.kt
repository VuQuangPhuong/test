package com.vtp.music

import android.content.Intent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.vtp.music.data.TaskStatus
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class UiTest {
    @get:Rule val rule = createEmptyComposeRule()
    private val app = InstrumentationRegistry.getInstrumentation().targetContext
    private val e = entry()
    private fun wait(text: String) = rule.waitUntil(60_000) { rule.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty() }
    /** Ảnh màn hình để xem lại bằng mắt; CI kéo về cùng báo cáo. */
    private fun shot(name: String) {
        rule.waitForIdle(); Thread.sleep(700)
        val dir = java.io.File(app.getExternalFilesDir(null), "shots").apply { mkdirs() }
        InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()?.let { b -> java.io.File(dir, "$name.png").outputStream().use { b.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) } }
    }
    private fun intent() = Intent(app, MainActivity::class.java)

    @After fun down() = runBlocking { e.tasks().allNow().forEach { e.engine().cancel(it.id) } }

    @Test fun mo_ung_dung_va_di_qua_moi_man_hinh() {
        ActivityScenario.launch<MainActivity>(intent()).use {
            wait("Trang chủ")
            rule.onNodeWithText("Tìm kiếm").performClick(); wait("Tên bài, nghệ sĩ, album"); shot("tim-kiem")
            rule.onNodeWithText("Thêm nhạc").performClick(); wait("Định dạng đầu ra"); shot("them-nhac")
            rule.onNodeWithText("Thư viện").performClick(); wait("Nghe nhiều nhất"); shot("thu-vien")
            for (t in listOf("Tất cả bài hát", "Mới tải xuống", "Bài hát yêu thích", "Nghe gần đây", "Nghe nhiều nhất", "Nghệ sĩ", "Album", "Thư mục", "Danh sách phát", "Đường dẫn đã lưu", "File trùng")) {
                rule.onNode(hasText(t)).performScrollTo().performClick(); shot("tv-" + com.vtp.music.domain.Names.fold(t).replace(' ', '-')); it.onActivity { a -> a.onBackPressedDispatcher.onBackPressed() }; wait("Nghe nhiều nhất")
            }
            rule.onNodeWithText("Cài đặt").performClick(); wait("Chế độ hiển thị"); shot("cai-dat")
            for (t in listOf("Equalizer", "Nhạc tự tắt trên MagicOS?", "Giới thiệu")) { rule.onAllNodesWithText(t).onFirst().performScrollTo().performClick(); shot("cd-" + com.vtp.music.domain.Names.fold(t).filter { it.isLetter() }); it.onActivity { a -> a.onBackPressedDispatcher.onBackPressed() }; wait("Chế độ hiển thị") }
            runBlocking { e.settings().update { p -> p.copy(theme = com.vtp.music.data.ThemeMode.LIGHT) } }; Thread.sleep(500); shot("sang-cai-dat")
            rule.onNodeWithText("Trang chủ").performClick(); shot("sang-trang-chu"); rule.onNodeWithText("Thư viện").performClick(); shot("sang-thu-vien")
            runBlocking { e.settings().update { p -> p.copy(theme = com.vtp.music.data.ThemeMode.AMOLED) } }
        }
    }

    /** Đúng dạng intent mà YouTube gửi khi bấm Chia sẻ. */
    @Test fun nhan_link_chia_se_tu_youtube_khong_mat_link() {
        val share = intent().setAction(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, "Xem video này").putExtra(Intent.EXTRA_TEXT, "https://youtu.be/dQw4w9WgXcQ?si=abcdef")
        ActivityScenario.launch<MainActivity>(share).use {
            wait("Định dạng đầu ra")
            rule.waitUntil(90_000) { runBlocking { e.tasks().allNow().any { it.sourceKey == "yt:dQw4w9WgXcQ" } } }
            val t = runBlocking { e.tasks().allNow().single() }; assertEquals("dQw4w9WgXcQ", t.videoId); assertNotEquals("không được báo thành công giả", TaskStatus.COMPLETED, t.status)
        }
    }

    @Test fun yeu_cau_chia_se_hien_trong_danh_sach_he_thong() {
        for (type in listOf("text/plain", "audio/mpeg", "video/mp4")) assertTrue(type, app.packageManager.queryIntentActivities(Intent(Intent.ACTION_SEND).setType(type).setPackage(app.packageName), 0).isNotEmpty())
    }

    @Test fun nhap_link_sai_khong_lam_hong_ung_dung() {
        val before = runBlocking { e.tasks().allNow().size }
        ActivityScenario.launch<MainActivity>(intent()).use {
            wait("Dán link bài hát hoặc file nhạc"); rule.onNodeWithText("Dán link bài hát hoặc file nhạc").performTextInput("abc xyz"); rule.onNodeWithText("Phân tích").performClick()
            wait("Đường dẫn chưa đúng. Link cần bắt đầu bằng http:// hoặc https://"); assertEquals(before, runBlocking { e.tasks().allNow().size })
        }
    }
}
