package vn.donha3d.app

import android.graphics.Bitmap
import android.graphics.Color
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import vn.donha3d.core.AimResult
import vn.donha3d.core.Editor
import vn.donha3d.core.PhotoScope
import vn.donha3d.core.PointQuality
import vn.donha3d.core.PointSource
import vn.donha3d.core.Project
import vn.donha3d.core.QualityLevel
import vn.donha3d.core.Redaction
import vn.donha3d.core.SampleProject
import vn.donha3d.core.Surface
import vn.donha3d.core.Vec2
import vn.donha3d.core.Vec3
import java.io.File
import java.io.IOException
import javax.crypto.AEADBadTagException
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/** Chạy trên máy tính bằng Robolectric. Không có camera, ARCore hay Android Keystore thật. */
@RunWith(AndroidJUnit4::class)
class AppTest {
    @get:Rule val tmp = TemporaryFolder()
    @get:Rule val ui = createComposeRule()

    private class MemoryKey(private var k: SecretKey? = null) : MasterKey {
        override fun get(create: Boolean) = k ?: (if (create) KeyGenerator.getInstance("AES").apply { init(256) }.generateKey() else throw IOException("mất khóa")).also { k = it }
    }

    private lateinit var key: MemoryKey
    private lateinit var root: File
    private lateinit var s: AppState
    private val shots = File("build/anh-man-hinh").apply { mkdirs() }

    @Before fun setUp() {
        key = MemoryKey(); root = tmp.newFolder("kho")
        s = AppState(RuntimeEnvironment.getApplication(), key, root)
    }

    private fun settle() { repeat(5) { s.flush(); shadowOf(android.os.Looper.getMainLooper()).idle() } }

    private fun sample(): Project {
        s.createSample(); settle()
        val id = s.projects.single().id
        s.open(id); settle()
        return s.project!!
    }

    private fun shot(name: String) {
        ui.waitForIdle(); settle(); ui.waitForIdle()
        val roots = ui.onAllNodes(isRoot())
        val n = roots.fetchSemanticsNodes().size
        File(shots, "$name.png").outputStream().use { roots[n - 1].captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    // ---- Lưu trữ ------------------------------------------------------------

    @Test fun luuMaHoaVaMoLai() {
        val p = sample()
        val again = ProjectStore(root, key)
        assertEquals(p, again.load(p.id))
        assertEquals(4, p.photos.size)
        // Không có chữ hay ảnh dạng rõ trên đĩa.
        root.walk().filter { it.isFile }.forEach { f ->
            val raw = f.readBytes().toString(Charsets.ISO_8859_1)
            assertFalse(f.name, raw.contains("Kh\u00e3o") || raw.contains("points") || raw.contains("JFIF"))
        }
        val copy = again.duplicate(p.id, "ban-sao", "Bản sao", 5)
        assertArrayEquals(again.readPhoto(p.id, p.photos[0].id), again.readPhoto(copy.id, p.photos[0].id))
        again.delete(p.id)
        assertEquals(listOf("ban-sao"), again.list().map { it.id })
    }

    @Test fun phatHienSuaTepTraoTepVaMatKhoa() {
        val p = sample()
        val a = File(root, "${p.id}/anh/${p.photos[0].id}.bin"); val b = File(root, "${p.id}/anh/${p.photos[1].id}.bin")
        a.copyTo(b, overwrite = true)
        assertThrows(AEADBadTagException::class.java) { s.store.readPhoto(p.id, p.photos[1].id) }
        val bytes = a.readBytes(); bytes[bytes.size / 2] = (bytes[bytes.size / 2] + 1).toByte(); a.writeBytes(bytes)
        assertThrows(AEADBadTagException::class.java) { s.store.readPhoto(p.id, p.photos[0].id) }
        // Mất khóa Keystore: báo dự án không đọc được, không ghi đè.
        val lost = ProjectStore(root, MemoryKey())
        assertTrue(lost.list().single().broken)
        File(root, "khoa.bin").delete()
        assertTrue(ProjectStore(root, key).list().single().broken)
        assertFalse(File(root, "khoa.bin").exists())
    }

    @Test fun tuLuuSauMoiThaoTac() {
        s.create("Thử", ""); settle()
        val id = s.project!!.id
        assertTrue(s.addManual(Vec3.ZERO, null, vn.donha3d.core.DimKind.LENGTH, null))
        assertTrue(s.addManual(Vec3(3.0, 0.0, 0.0), null, vn.donha3d.core.DimKind.LENGTH, null))
        settle()
        val back = ProjectStore(root, key).load(id)
        assertEquals(1, back.edges.size)
        assertTrue(back.points.all { it.source == PointSource.MANUAL })
        s.finish(); settle()
        assertEquals(1, ProjectStore(root, key).loadVersion(id, 1).version)
    }

    // ---- Chụp ---------------------------------------------------------------

    @Test fun chupKhongLamThayDoiNetDo() {
        val p = sample()
        s.liveFrame = p.frames.first().id
        s.act { continueFrom(p.points[1].id) }
        val pen = s.pen; val pts = s.project!!.points
        val cam = SimulatedPhoto.shots(p)[1].first
        val jpeg = SimulatedPhoto.jpeg(cam)
        val col = p.objects.single { it.code == "C01" }.id
        s.addCapture(Capture(jpeg, cam.width, cam.height, cam, "Đang bám vị trí", emptyMap(), { 50.0 }), PhotoScope.CURRENT, col) {}
        settle()
        val ph = s.project!!.photos.last()
        assertEquals(listOf("Cột C01 · Cao 3,00 m"), ph.dims.map { it.label })
        assertEquals(pen, s.pen); assertEquals(pts, s.project!!.points)
        assertArrayEquals(jpeg, s.store.readPhoto(p.id, ph.id)) // ảnh gốc giữ nguyên từng byte
        s.addCapture(Capture(jpeg, cam.width, cam.height, null, "Thiếu sáng", emptyMap(), null), PhotoScope.CURRENT, col) {}
        settle()
        assertTrue(s.project!!.photos.last().reference)
        s.deletePhoto(ph.id); settle()
        assertEquals(pts, s.project!!.points)
        assertThrows(Exception::class.java) { s.store.readPhoto(p.id, ph.id) }
    }

    @Test fun vungCheAnVaoAnhXuat() {
        val b = SimulatedPhoto.bitmap(SimulatedPhoto.shots(sample())[1].first)
        val r = Raster.redact(b, listOf(Redaction(0.25, 0.25, 0.75, 0.5)))
        assertEquals(Color.rgb(30, 30, 30), r.getPixel(b.width / 2, b.height * 3 / 8))
        assertEquals(b.getPixel(5, 5), r.getPixel(5, 5))
    }

    // ---- Giao diện ----------------------------------------------------------

    @Test fun anhManHinhDuAn() {
        val p = sample()
        ui.setContent { DoNhaTheme { AppRoot(s, {}, {}) } }
        shot("02-mo-hinh")
        s.selected = p.edges.single { it.objectId == p.objects.single { o -> o.code == "C01" }.id }.id
        shot("03-chon-cot")
        s.homeTab = 1; shot("04-bang-kich-thuoc")
        s.homeTab = 2; shot("05-anh")
        s.homeTab = 3; shot("06-doi-tuong")
        s.selected = null
        s.go(Screen.PhotoView(p.photos[1].id)); shot("07-anh-kem-so-do")
        s.back(); s.go(Screen.Export); shot("08-xuat")
        s.back(); s.go(Screen.About); shot("09-thong-tin")
        s.back(); leave(s); shot("01-danh-sach")
    }

    @Test fun manHinhDo() {
        val p = sample()
        val cam = SimulatedPhoto.shots(p)[0].first
        val small = cam.copy(fx = 900.0, fy = 900.0, cx = 384.0, cy = 832.0, width = 768, height = 1664)
        val bg = SimulatedPhoto.bitmap(small).asImageBitmap()
        s.liveFrame = p.frames.first().id
        s.act { continueFrom(p.points.single { it.name == "B" }.id) }
        val target = Vec3(4.6, 2.2, 0.0)
        val state = androidx.compose.runtime.mutableStateOf(
            ArUi(true, QualityLevel.STABLE, "Sẵn sàng đặt điểm", "", AimResult(target, target, PointSource.AR, Surface.PLANE, PointQuality(QualityLevel.STABLE)), Vec2(384.0, 832.0), p.points.mapNotNull { q -> small.project(q.pos)?.let { q.id to it } }.toMap(), depth = true, hasOrigin = true),
        )
        ui.setContent {
            DoNhaTheme { MeasureContent(s, state.value, false, {}, { a, done -> done(Result.success(a)) }, { _, done -> done(Result.failure(Exception("Chưa lấy được ảnh, hãy chụp lại"))) }, {}, {}, {}) { Image(bg, null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds) } }
        }
        shot("10-man-hinh-do")
        val before = s.project!!
        ui.onNodeWithContentDescription("Đặt điểm").performClick(); settle(); ui.waitForIdle()
        assertEquals(before.points.size + 1, s.project!!.points.size)
        assertEquals(before.edges.size + 1, s.project!!.edges.size)
        ui.onNodeWithContentDescription("Chụp kèm số đo").performClick(); settle(); ui.waitForIdle()
        assertEquals(before.points.size + 1, s.project!!.points.size)
        assertNotNull(s.message)
        ui.onNodeWithText("Hoàn\ntác").performClick(); ui.waitForIdle()
        assertEquals(before.points, s.project!!.points)
        ui.onNodeWithText("Ngắt\nnét").performClick(); ui.waitForIdle()
        assertEquals(null, s.pen.tail)
        // Bắt dính: dùng lại đỉnh cũ, không tạo điểm.
        s.act { continueFrom(p.points.single { it.name == "B" }.id) }
        state.value = state.value.copy(snapId = p.points.single { it.name == "D" }.id); ui.waitForIdle()
        shot("11-bat-dinh")
        ui.onNodeWithContentDescription("Đặt điểm").performClick(); settle(); ui.waitForIdle()
        assertEquals(before.points.size, s.project!!.points.size)
        assertEquals(before.edges.size + 1, s.project!!.edges.size)
        // Mất bám: khóa nút đặt điểm, không sinh điểm giả.
        state.value = ArUi(reason = "Thiếu sáng", action = "Bật thêm đèn hoặc chuyển sang chỗ sáng hơn"); ui.waitForIdle()
        ui.onNodeWithContentDescription("Đặt điểm").assertIsNotEnabled()
        shot("12-mat-bam")
        ui.onNodeWithText("Công cụ").performClick(); shot("13-cong-cu")
        ui.onNodeWithText("Mở khu vực mới").assertExists()
    }
}
