package com.vtp.shotcamera

import android.app.Application
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import androidx.exifinterface.media.ExifInterface
import androidx.test.core.app.ApplicationProvider
import com.vtp.shotcamera.data.JobInfo
import com.vtp.shotcamera.data.Profile
import com.vtp.shotcamera.data.Project
import com.vtp.shotcamera.data.Storage
import com.vtp.shotcamera.data.TimeSource
import com.vtp.shotcamera.imaging.CaptureFacts
import com.vtp.shotcamera.imaging.ExifFacts
import com.vtp.shotcamera.imaging.StampEngine
import com.vtp.shotcamera.imaging.Values
import com.vtp.shotcamera.location.GeoFix
import com.vtp.shotcamera.location.LocationRepository
import com.vtp.shotcamera.location.MapTiles
import com.vtp.shotcamera.report.Ooxml
import com.vtp.shotcamera.watermark.FieldItem
import com.vtp.shotcamera.watermark.FieldKey
import com.vtp.shotcamera.watermark.content
import com.vtp.shotcamera.watermark.LogoItem
import com.vtp.shotcamera.watermark.LogoTools
import com.vtp.shotcamera.watermark.Mark
import com.vtp.shotcamera.watermark.MarkKind
import com.vtp.shotcamera.watermark.Templates
import com.vtp.shotcamera.watermark.WatermarkRenderer
import com.vtp.shotcamera.watermark.storedToUpright
import org.junit.Assert.*
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.math.abs

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], application = Application::class)
class EngineTest {
    @get:Rule val tmp = TemporaryFolder()
    private val ctx = ApplicationProvider.getApplicationContext<Application>()
    private lateinit var renderer: WatermarkRenderer
    private lateinit var engine: StampEngine
    private val at = 1798000000000L // 23/12/2026 11:26:40 GMT+7

    private val values = Values.resolve(
        CaptureFacts(at, TimeSource.DEVICE, GeoFix(10.776543, 106.700123, 6f, 3.0, at, "Đường Thử Nghiệm, Phường Mẫu, Hồ Chí Minh"), 92f, "VTP-20261223-0001", 1),
        Profile("Nguyễn Văn Ấy", "Công ty Mẫu", "Phòng Kỹ thuật"), JobInfo(workItem = "Hệ thống điện – SCADA", task = "Lắp đặt cảm biến", device = "TĐ-01", status = "Đạt", note = "Đấu nối đầu cốt đúng cực tính", quantity = "4 bộ"),
        Project(name = "Dự án Mẫu", site = "Công trình Số 1"),
    )

    @Before fun setup() { renderer = WatermarkRenderer(ctx); engine = StampEngine(ctx, renderer) }

    private fun photo(w: Int, h: Int, orientation: Int, format: Bitmap.CompressFormat = Bitmap.CompressFormat.JPEG): File {
        val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(b)
        val p = Paint()
        for (y in 0 until h step 40) for (x in 0 until w step 40) { p.color = Color.rgb(x * 255 / w, y * 255 / h, (x + y) % 255); c.drawRect(x.toFloat(), y.toFloat(), x + 40f, y + 40f, p) }
        val f = tmp.newFile()
        f.outputStream().use { b.compress(format, 95, it) }
        if (orientation != 1) ExifInterface(f).apply { setAttribute(ExifInterface.TAG_ORIENTATION, "$orientation"); saveAttributes() }
        return f
    }

    @Test fun `ma tran xoay dung cho ca 8 huong EXIF`() {
        val w = 400; val h = 300
        // Điểm lưu (0,0) phải hiện ở góc nào khi xem, theo chuẩn EXIF
        val expect = mapOf(1 to (0f to 0f), 2 to (400f to 0f), 3 to (400f to 300f), 4 to (0f to 300f), 5 to (0f to 0f), 6 to (300f to 0f), 7 to (300f to 400f), 8 to (0f to 400f))
        // Điểm lưu (w,0): phân biệt xoay với lật
        val expectX = mapOf(1 to (400f to 0f), 2 to (0f to 0f), 3 to (0f to 300f), 4 to (400f to 300f), 5 to (0f to 400f), 6 to (300f to 400f), 7 to (300f to 0f), 8 to (0f to 0f))
        for (o in 1..8) {
            val pts = floatArrayOf(0f, 0f, w.toFloat(), 0f)
            storedToUpright(o, w, h).mapPoints(pts)
            assertEquals("hướng $o", expect[o]!!.first, pts[0], 0.01f); assertEquals("hướng $o", expect[o]!!.second, pts[1], 0.01f)
            assertEquals("hướng $o", expectX[o]!!.first, pts[2], 0.01f); assertEquals("hướng $o", expectX[o]!!.second, pts[3], 0.01f)
        }
    }

    @Test fun `dong dau JPEG giu nguyen pixel ngoai watermark o moi huong xoay`() {
        val cfg = Templates.all.first { it.id == "work" }
        for (o in listOf(1, 3, 6, 8)) {
            val src = photo(1600, 1200, o)
            val sha = Storage.sha256(src.inputStream())
            val dst = tmp.newFile()
            val r = engine.stamp(src, dst, cfg, values)
            assertTrue(r.lossless)
            assertEquals(sha, Storage.sha256(src.inputStream()))
            assertEquals(o, ExifInterface(dst).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1).coerceAtLeast(1))
            val a = BitmapFactory.decodeFile(src.path)
            val b = BitmapFactory.decodeFile(dst.path)
            assertEquals(1600, b.width); assertEquals(1200, b.height)
            val size = engine.size(src)
            val rects = renderer.layout(cfg, values, size.width, size.height).bounds
            val m = storedToUpright(o, 1600, 1200)
            var changed = 0
            for (y in 0 until 1200 step 3) for (x in 0 until 1600 step 3) {
                if (a.getPixel(x, y) == b.getPixel(x, y)) continue
                changed++
                val p = floatArrayOf(x + 0.5f, y + 0.5f).also(m::mapPoints)
                assertTrue("hướng $o: pixel ($x,$y) đổi ngoài vùng watermark", rects.any { p[0] in it.left - 18..it.right + 18 && p[1] in it.top - 18..it.bottom + 18 })
            }
            assertTrue("watermark không hiện", changed > 5000)
        }
    }

    @Test fun `chu thich ve dung cho va vung che den kin ca khi anh xoay`() {
        val marks = listOf(
            Mark(MarkKind.COVER, listOf(0.1f, 0.1f, 0.3f, 0.2f)), Mark(MarkKind.ARROW, listOf(0.5f, 0.5f, 0.8f, 0.6f)), Mark(MarkKind.TEXT, listOf(0.9f, 0.4f), text = "Nứt mép bê tông"),
            Mark(MarkKind.PEN, listOf(0.2f, 0.3f, 0.3f, 0.35f, 0.4f, 0.3f)), Mark(MarkKind.OVAL, listOf(0.6f, 0.1f, 0.8f, 0.2f)), Mark(MarkKind.RECT, listOf(0.4f, 0.1f, 0.5f, 0.2f)),
        )
        val cfg = Templates.all.first { it.id == "site" }.copy(marks = marks)
        for (o in listOf(1, 6)) {
            val src = photo(1600, 1200, o)
            val dst = tmp.newFile()
            assertTrue(engine.stamp(src, dst, cfg, values).lossless)
            val b = BitmapFactory.decodeFile(dst.path)
            val size = engine.size(src)
            val inv = Matrix().also { storedToUpright(o, 1600, 1200).invert(it) }
            fun at(x: Float, y: Float): Int { val p = floatArrayOf(x * size.width, y * size.height).also(inv::mapPoints); return b.getPixel(p[0].toInt(), p[1].toInt()) }
            for (x in listOf(0.11f, 0.2f, 0.29f)) for (y in listOf(0.11f, 0.15f, 0.19f)) assertTrue("hướng $o chưa che kín", Color.luminance(at(x, y)) < 0.01f)
            assertTrue("mũi tên", Color.red(at(0.6f, 0.5333f)) > 180 && Color.green(at(0.6f, 0.5333f)) < 110)
        }
        // Chú thích phải đi qua được JSON trong cơ sở dữ liệu
        val json = com.vtp.shotcamera.data.AppJson.encodeToString(com.vtp.shotcamera.watermark.WatermarkConfig.serializer(), cfg)
        assertEquals(cfg, com.vtp.shotcamera.data.AppJson.decodeFromString(com.vtp.shotcamera.watermark.WatermarkConfig.serializer(), json))
    }

    @Test fun `duong du phong PNG giu so pixel va noi dung`() {
        val src = photo(1000, 750, 1, Bitmap.CompressFormat.PNG)
        val dst = tmp.newFile()
        val r = engine.stamp(src, dst, Templates.all.first { it.id == "site" }, values)
        assertFalse(r.lossless)
        val a = BitmapFactory.decodeFile(src.path)
        val b = BitmapFactory.decodeFile(dst.path)
        assertEquals(1000, b.width); assertEquals(750, b.height)
        var e = 0L
        for (x in 0 until 1000) { val p = a.getPixel(x, 20); val q = b.getPixel(x, 20); e += abs(Color.red(p) - Color.red(q)) + abs(Color.blue(p) - Color.blue(q)) }
        assertTrue("sai số ${e / 2000.0}", e / 2000.0 < 2)
    }

    @Test fun `moi mau deu ve duoc o ca khung doc va ngang, khong tran khung`() {
        for (t in Templates.all) for ((w, h) in listOf(3000 to 4000, 4000 to 3000, 1080 to 1920)) {
            val s = renderer.layout(t, values, w, h)
            s.draw(Canvas(Bitmap.createBitmap(w / 4, h / 4, Bitmap.Config.ARGB_8888)))
            val p = s.panel
            assertNotNull(t.name, p)
            assertTrue("${t.name} $w×$h tràn: $p", p!!.left >= 0 && p.top >= 0 && p.right <= w && p.bottom <= h)
        }
    }

    @Test fun `thieu du lieu thi khong bia ra`() {
        val v = Values.resolve(CaptureFacts(null, TimeSource.MISSING, null, null, "X", 1), Profile(), JobInfo(), null)
        assertEquals("", v.time); assertEquals("", v.date)
        assertEquals("Ảnh không có thời gian chụp", v.timeNote)
        assertNull(v.fields[FieldKey.ADDRESS]); assertNull(v.fields[FieldKey.COORDS])
    }

    @Test fun `gio Viet Nam va toa do`() {
        assertEquals("11:26", values.time); assertEquals("23/12/2026", values.date); assertEquals("Thứ Tư", values.weekday)
        assertEquals("10°46'35.6\"N 106°42'00.4\"E", Values.dms(10.776543, 106.700123))
        assertEquals("92° Đông", values.fields[FieldKey.HEADING]); assertEquals("359° Bắc", Values.direction(359f))
    }

    @Test fun `EXIF thieu tra ve null, co thi doc dung`() {
        val f = photo(64, 64, 1)
        assertNull(ExifFacts.read(f)!!.takenAt); assertNull(ExifFacts.read(f)!!.lat)
        ExifInterface(f).apply { setAttribute(ExifInterface.TAG_DATETIME_ORIGINAL, "2026:12:23 09:06:00"); setAttribute(ExifInterface.TAG_OFFSET_TIME_ORIGINAL, "+07:00"); setLatLong(10.75, 106.72); saveAttributes() }
        val e = ExifFacts.read(f)!!
        assertEquals("23/12/2026 09:06:00", Values.dateTime(e.takenAt!!)); assertEquals(10.75, e.lat!!, 1e-4)
    }

    @Test fun `xoa nen logo`() {
        val b = Bitmap.createBitmap(200, 100, Bitmap.Config.ARGB_8888)
        val c = Canvas(b); c.drawColor(Color.WHITE)
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF003865.toInt() }
        c.drawCircle(100f, 50f, 40f, p); p.color = Color.WHITE; c.drawCircle(100f, 50f, 15f, p)
        val out = LogoTools.process(b, LogoTools.Options(trim = false), true)
        assertEquals(0, Color.alpha(out.getPixel(2, 2)))
        assertEquals(0xFF003865.toInt(), out.getPixel(100, 20))
        assertEquals("lỗ kín giữ nguyên", Color.WHITE, out.getPixel(100, 50))
        val all = LogoTools.process(b, LogoTools.Options(trim = false, everywhere = true), true)
        assertEquals(0, Color.alpha(all.getPixel(100, 50)))
        // Mép không còn quầng trắng: pixel bán trong suốt phải mang màu logo
        for (x in 50..75) { val q = out.getPixel(x, 50); if (Color.alpha(q) in 40..220) assertTrue("quầng tại $x: ${Integer.toHexString(q)}", Color.red(q) < 90) }
        val cut = LogoTools.process(b, LogoTools.Options(), true)
        assertTrue(cut.width in 78..84 && cut.height in 78..84)
    }

    @Test fun `ten file va dia chi`() {
        assertEquals("CONGBENMAU", Storage.slug("Cống Bến Mẫu")); assertEquals("DEKE", Storage.slug("Đê kè"))
        assertEquals("12 Đường Ví Dụ, Phường Mẫu, Hồ Chí Minh", LocationRepository.tidy("12 Đường Ví Dụ, Phường Mẫu, Hồ Chí Minh 700000, Việt Nam"))
        val (x, y) = MapTiles.pixel(10.7769, 106.7009)
        assertEquals(52192, (x / 256).toInt()); assertEquals(30794, (y / 256).toInt())
        assertEquals("a&amp;b&lt;", Ooxml.esc("a&b\u0001<"))
    }

    @Test fun `ma anh khong trung khi nhap anh cu`() = kotlinx.coroutines.runBlocking {
        val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO)
        val repo = com.vtp.shotcamera.data.SettingsRepository(ctx, scope)
        val today = java.time.LocalDate.of(2026, 12, 23); val old = today.minusDays(3)
        val codes = listOf(today, today, old, today, old, today).map { repo.nextSequence(it).first }
        assertEquals(listOf("VTP-20261223-0001", "VTP-20261223-0002", "VTP-20261220-0001", "VTP-20261223-0003", "VTP-20261220-0002", "VTP-20261223-0004"), codes)
    }

    @Test fun `dong thong tin in dung chu nguoi dung go`() {
        val v = com.vtp.shotcamera.watermark.WatermarkValues(time = "08:00", date = "23/12/2026", fields = mapOf(FieldKey.WORK_ITEM to "Tủ điện", FieldKey.COORDS to "10.1, 106.2"))
        fun line(i: FieldItem) = i.content(v)?.let { it.prefix to it.text }
        val item = { k: FieldKey, l: String, t: String -> FieldItem(k, label = l, value = t) }
        assertEquals("nhãn tự đặt, chưa có ghi chú: vẫn phải in", "" to "Cống Bến Mẫu", line(item(FieldKey.NOTE, "Cống Bến Mẫu", "")))
        assertEquals("Ghi chú" to "Đã nghiệm thu", line(item(FieldKey.NOTE, "", "Đã nghiệm thu")))
        assertEquals("" to "Chữ tự do", line(item(FieldKey.CUSTOM, "", "Chữ tự do")))
        assertEquals("chữ cố định thay dữ liệu tự động", "Hạng mục" to "Trạm bơm", line(item(FieldKey.WORK_ITEM, "", "Trạm bơm")))
        assertEquals("Hạng mục" to "Tủ điện", line(item(FieldKey.WORK_ITEM, "", "")))
        assertNull("dòng trống thì không in", line(item(FieldKey.NOTE, "", "")))
        // Không cho gõ tay tọa độ, địa chỉ GPS
        assertEquals("Tọa độ" to "10.1, 106.2", line(item(FieldKey.COORDS, "", "1.0, 2.0")))
        assertNull(line(item(FieldKey.ADDRESS, "Vị trí", "Địa chỉ tự bịa")))
        val cfg = Templates.all.first { it.id == "site" }
        fun height(f: List<FieldItem>) = renderer.layout(cfg.copy(fields = f), v, 1000, 1000).panel!!.height()
        assertTrue("bộ vẽ phải có thêm một dòng", height(listOf(item(FieldKey.NOTE, "Cống Bến Mẫu", ""))) > height(emptyList()) + 10)
    }

    @Test fun `anh goc cat an nguyen byte, trung ten khong ghi de, xoa duoc`() {
        val st = Storage(ctx)
        val f = File(ctx.cacheDir, "a.jpg").apply { writeBytes(ByteArray(5000) { it.toByte() }) }
        val a = st.saveHidden("x_001.jpg", f); val b = st.saveHidden("x_001.jpg", f)
        assertTrue(a != b); assertTrue(st.isHidden(a.toString())); assertFalse(st.isHidden("content://media/external/images/media/1"))
        assertEquals(Storage.sha256(f.inputStream()), Storage.sha256(st.open(b)))
        assertEquals(2 to 10000L, st.hiddenUsage())
        assertTrue(st.delete(a.toString())); assertFalse(st.exists(a.toString())); assertTrue(st.exists(b.toString()))
    }

    @Test fun `zoom chon dung ong kinh`() {
        fun l(id: String, r: Float, near: Float = 0f) = com.vtp.shotcamera.camera.LensInfo(id, false, id, 24 * r, null, r, near)
        val main = l("0", 1f, 10f); val wide = l("2", 0.5f); val tele = l("3", 3f, 3f)
        fun pick(z: Float, cur: com.vtp.shotcamera.camera.LensInfo = main, seen: Float = cur.ratio, focus: Float? = 1f, open: List<com.vtp.shotcamera.camera.LensInfo> = listOf(main, wide, tele), min: Float = 1f) =
            com.vtp.shotcamera.camera.LensPicker.pick(z, open, main, min, cur, seen, focus).id
        assertEquals("0", pick(1f)); assertEquals("0", pick(2f))
        assertEquals("3", pick(3f)); assertEquals("3", pick(5f)); assertEquals("giữ tele khi zoom tiếp", "3", pick(10f, tele))
        assertEquals("về ống chính khi thu nhỏ", "0", pick(2f, tele)); assertEquals("2", pick(0.5f))
        assertEquals("máy đã tự đổi sang tele thì không can thiệp", "0", pick(5f, main, seen = 3f))
        assertEquals("vật quá gần, tele không lấy nét được", "0", pick(5f, focus = 4f)); assertEquals("0", pick(5f, tele, focus = 3f))
        assertEquals("không nhảy qua lại ở ngưỡng", "0", pick(5f, main, focus = 2.7f)); assertEquals("3", pick(5f, tele, focus = 2.7f))
        assertEquals("máy không mở tele", "0", pick(5f, open = listOf(main)))
        assertEquals("camera gộp tự lo góc rộng", "0", pick(0.6f, open = listOf(main), min = 0.5f))
    }

    /** Xuất ảnh minh họa để kiểm tra bằng mắt; chỉ chạy khi đặt VTP_OUT và VTP_PHOTO. */
    @Test fun `xuat anh minh hoa`() {
        val out = System.getProperty("vtp.out").orEmpty()
        val photo = System.getProperty("vtp.photo").orEmpty()
        org.junit.Assume.assumeTrue(out.isNotEmpty() && photo.isNotEmpty())
        val logos = File(ctx.filesDir, "logos").apply { mkdirs() }
        val lb = Bitmap.createBitmap(600, 260, Bitmap.Config.ARGB_8888)
        Canvas(lb).apply { drawColor(Color.WHITE); drawText("LOGO", 60f, 180f, Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 190f; color = 0xFF003865.toInt(); isFakeBoldText = true }) }
        File(logos, "t.png").outputStream().use { LogoTools.process(lb, LogoTools.Options(outline = 14), true).compress(Bitmap.CompressFormat.PNG, 100, it) }
        for (t in Templates.all) engine.stamp(File(photo), File(out, "${t.id}.jpg"), t.copy(logos = listOf(LogoItem("t.png", 1f, 0f, 0.2f))), values)
    }
}
