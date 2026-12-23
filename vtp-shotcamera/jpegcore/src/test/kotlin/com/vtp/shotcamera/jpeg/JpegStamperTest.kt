package com.vtp.shotcamera.jpeg

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.awt.image.BufferedImage
import java.io.File
import javax.imageio.ImageIO
import kotlin.math.abs

/** ImageIO (libjpeg) đóng vai trò bộ giải mã độc lập để đối chiếu. */
class JpegStamperTest {
    @get:Rule val tmp = TemporaryFolder()

    class Box(val l: Int, val t: Int, val r: Int, val b: Int, val argb: Int) : Overlay {
        override fun intersects(y0: Int, y1: Int) = y0 < b && y1 > t
        override fun render(y0: Int, h: Int, width: Int, out: IntArray) {
            for (y in 0 until h) for (x in 0 until width)
                out[y * width + x] = if (y0 + y in t until b && x in l until r) argb else 0
        }
    }

    private fun fixture(name: String) = tmp.newFile("in_$name").apply {
        writeBytes(JpegStamperTest::class.java.getResourceAsStream("/jpeg/$name")!!.readBytes())
    }

    private fun decode(f: File): BufferedImage = ImageIO.read(f)

    private fun check(name: String, mcu: Int, tolerance: Double) {
        val src = fixture(name)
        val before = src.readBytes()
        val dst = File(tmp.root, "out_$name")
        val box = Box(37, 61, 203, 157, 0x80FF8A00.toInt())
        val r = JpegStamper.stamp(src, dst, box)
        assertArrayEquals("ảnh gốc bị thay đổi", before, src.readBytes())
        val a = decode(src)
        val b = decode(dst)
        assertEquals(a.width, b.width); assertEquals(a.height, b.height)
        // Ngoài vùng watermark (nới theo lưới MCU, cộng 1px nội suy màu): phải giống hệt từng bit
        val l = box.l / mcu * mcu - 1
        val t = box.t / mcu * mcu - 1
        var inside = 0.0
        var n = 0
        for (y in 0 until a.height) for (x in 0 until a.width) {
            val p = a.getRGB(x, y)
            val q = b.getRGB(x, y)
            if (x < l || y < t) assertEquals("$name lệch tại $x,$y", p, q)
            else if (x >= box.l + 1 && y >= box.t + 1) {
                for ((s, o) in listOf(16 to 0xFF, 8 to 0x8A, 0 to 0)) {
                    val want = (p shr s and 255) * (1 - 128 / 255.0) + o * (128 / 255.0)
                    inside += abs(want - (q shr s and 255)); n++
                }
            }
        }
        if (!name.startsWith("gray")) {
            println("$name: khối chạm ${r.touchedBlocks}/${r.totalBlocks}, sai số vùng watermark ${"%.2f".format(inside / n)}")
            assertTrue("$name sai số ${inside / n}", inside / n < tolerance)
        }
    }

    @Test fun `420 giu nguyen pixel ngoai watermark`() = check("420.jpg", 16, 6.0)
    @Test fun `422`() = check("422.jpg", 16, 6.0)
    @Test fun `444`() = check("444.jpg", 8, 2.0)
    @Test fun `bang huffman toi uu`() = check("420_opt.jpg", 16, 12.0)
    @Test fun `restart marker`() = check("420_rst.jpg", 16, 7.0)
    @Test fun `anh xam`() = check("gray.jpg", 8, 9.0)

    @Test fun `overlay rong thi anh giai ma giong het`() {
        for (n in listOf("420.jpg", "422.jpg", "444.jpg", "420_opt.jpg", "420_rst.jpg", "gray.jpg")) {
            val src = fixture(n)
            val dst = File(tmp.root, "e_$n")
            assertEquals(0, JpegStamper.stamp(src, dst, Box(0, 0, 0, 0, 0)).touchedBlocks)
            val a = decode(src); val b = decode(dst)
            for (y in 0 until a.height) for (x in 0 until a.width) assertEquals(a.getRGB(x, y), b.getRGB(x, y))
        }
    }

    @Test fun `exif duoc chep nguyen byte`() {
        val src = fixture("420.jpg")
        val dst = File(tmp.root, "exif.jpg")
        JpegStamper.stamp(src, dst, Box(0, 0, 50, 50, -1))
        fun app1(f: File) = f.inputStream().use { JpegHeader.parse(ByteSource(it)) }.segments.first { it.marker == 0xE1 }.data
        assertArrayEquals(app1(src), app1(dst))
    }

    @Test fun `anh phu MPF duoc giu va vi tri duoc cap nhat`() {
        val src = fixture("mpf.jpg")
        val dst = File(tmp.root, "mpf_out.jpg")
        assertTrue(JpegStamper.stamp(src, dst, Box(0, 0, 120, 90, -1)).gainMapKept)
        assertNotEquals(src.length(), dst.length())
        assertArrayEquals(secondary(src), secondary(dst))
    }

    @Test fun `che noi dung thi bo anh phu va giu EXIF`() {
        val src = fixture("mpf.jpg")
        val dst = File(tmp.root, "mpf_cover.jpg")
        assertFalse(JpegStamper.stamp(src, dst, Box(0, 0, 120, 90, 0xFF000000.toInt()), keepExtras = false).gainMapKept)
        val d = String(dst.readBytes(), Charsets.ISO_8859_1)
        assertFalse(d.contains("MPF\u0000"))
        assertEquals("chỉ còn một ảnh trong file", 1, Regex("\u00ff\u00d8\u00ff").findAll(d).count())
        assertTrue(d.endsWith("\u00ff\u00d9"))
        assertNotNull(decode(dst))
    }

    /** Lấy ảnh phụ theo đúng cách trình đọc MPF làm: vị trí ghi trong bảng MP Entry. */
    private fun secondary(f: File): ByteArray {
        val d = f.readBytes()
        val base = String(d, Charsets.ISO_8859_1).indexOf("MPF\u0000") + 4
        val le = d[base] == 'I'.code.toByte()
        fun u(o: Int, n: Int) = (0 until n).fold(0L) { v, i -> (v shl 8) or (d[base + if (le) o + n - 1 - i else o + i].toLong() and 255) }.toInt()
        val ifd = u(4, 4)
        val e = (0 until u(ifd, 2)).map { ifd + 2 + it * 12 }.first { u(it, 2) == 0xB002 }
        val table = u(e + 8, 4)
        val size = u(table + 16 + 4, 4)
        val off = base + u(table + 16 + 8, 4)
        assertEquals(0xFF.toByte(), d[off]); assertEquals(0xD8.toByte(), d[off + 1])
        return d.copyOfRange(off, off + size)
    }

    @Test fun `jpeg luy tien bao khong ho tro de di duong du phong`() {
        val src = fixture("progressive.jpg")
        assertFalse(src.inputStream().use { JpegInfo.read(it) }!!.losslessStampable)
        assertThrows(UnsupportedJpegException::class.java) { JpegStamper.stamp(src, File(tmp.root, "x.jpg"), Box(0, 0, 9, 9, -1)) }
    }

    @Test fun `file cut bi tu choi`() {
        val src = fixture("420.jpg")
        src.writeBytes(src.readBytes().let { it.copyOf(it.size / 2) })
        assertThrows(UnsupportedJpegException::class.java) { JpegStamper.stamp(src, File(tmp.root, "x.jpg"), Box(0, 0, 9, 9, -1)) }
    }

    @Test fun `huy giua chung`() {
        assertThrows(CancelledTranscodeException::class.java) {
            JpegStamper.stamp(fixture("420.jpg"), File(tmp.root, "x.jpg"), Box(0, 0, 9, 9, -1), { false })
        }
    }

    @Test fun `doc thong tin jpeg`() {
        val i = fixture("420.jpg").inputStream().use { JpegInfo.read(it) }!!
        assertEquals(203, i.width); assertEquals(157, i.height)
        assertEquals("4:2:0", i.subsampling); assertEquals(95, i.estimatedQuality)
        assertTrue(i.losslessStampable)
    }

    @Test fun `bo ghi theo dai`() {
        val src = decode(fixture("444.jpg"))
        val f = File(tmp.root, "band.jpg")
        f.outputStream().use { o ->
            val w = JpegBandWriter(o, src.width, src.height, 100)
            var y = 0
            while (y < src.height) {
                val rows = minOf(64, src.height - y)
                w.writeBand(src.getRGB(0, y, src.width, rows, null, 0, src.width), rows)
                y += rows
            }
            w.finish()
        }
        val b = decode(f)
        var e = 0L
        for (y in 0 until src.height) for (x in 0 until src.width) for (s in listOf(0, 8, 16))
            e += abs((src.getRGB(x, y) shr s and 255) - (b.getRGB(x, y) shr s and 255))
        val mean = e / (3.0 * src.width * src.height)
        println("JpegBandWriter Q100 sai số trung bình $mean")
        assertTrue(mean < 1.0)
    }

    /** Ảnh cỡ cảm biến 200MP của HONOR 400 Pro trong heap 512 MB (bitmap ARGB toàn khung đã cần 768 MB). */
    @Test fun `200MP 16384x12288 giu nguyen so pixel`() {
        val w = 16384; val h = 12288
        val src = tmp.newFile("200mp.jpg")
        val rnd = java.util.Random(7)
        val noise = IntArray(1 shl 16) { rnd.nextInt(24) }
        src.outputStream().use { o ->
            val jw = JpegBandWriter(o, w, h, 92)
            val band = IntArray(w * 64)
            for (y0 in 0 until h step 64) {
                for (i in band.indices) {
                    val x = i % w; val y = y0 + i / w
                    val v = ((x xor y) shr 3 and 127) + noise[(x * 31 + y * 17) and 0xFFFF] + 40
                    band[i] = (255 shl 24) or (v shl 16) or ((v * 3 / 4) shl 8) or (255 - v)
                }
                jw.writeBand(band, 64)
            }
            jw.finish()
        }
        fun sha(f: File) = java.security.MessageDigest.getInstance("SHA-256").digest(f.readBytes())
        val before = sha(src)
        val dst = File(tmp.root, "200mp_wm.jpg")
        val t = System.nanoTime()
        val r = JpegStamper.stamp(src, dst, Box(300, 9000, 8000, 12000, 0x66000000))
        println("200MP: ${src.length() / 1_000_000} MB, ${(System.nanoTime() - t) / 1_000_000} ms, khối chạm ${r.touchedBlocks}/${r.totalBlocks}")
        assertEquals(w, r.width); assertEquals(h, r.height)
        assertArrayEquals(before, sha(src))
        val i = dst.inputStream().use { JpegInfo.read(it) }!!
        assertEquals(w, i.width); assertEquals(h, i.height)
    }
}
