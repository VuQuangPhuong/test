package vn.donha3d.app

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import vn.donha3d.core.Editor
import vn.donha3d.core.PhotoView
import vn.donha3d.core.PointSource
import vn.donha3d.core.Project
import vn.donha3d.core.SampleProject
import vn.donha3d.core.SceneView
import vn.donha3d.core.Vec3
import java.io.File

/** Cần Android thật hoặc máy ảo: Keystore và PDF của hệ thống. Mọi số liệu là DỮ LIỆU GIẢ LẬP. */
@RunWith(AndroidJUnit4::class)
class DeviceTest {
    private val ctx = InstrumentationRegistry.getInstrumentation().targetContext
    private val out = File(ctx.filesDir, "ketqua").apply { mkdirs() }

    private fun sample(): Pair<Project, Map<String, Bitmap>> {
        val ed = SampleProject.build()
        val img = mutableMapOf<String, Bitmap>()
        for ((cam, edges, scope) in SimulatedPhoto.shots(ed.project)) {
            val ph = SampleProject.photo(ed, ed.nextPhotoCode(), cam, edges, scope)
            img[ph.id] = SimulatedPhoto.bitmap(cam)
            ed.addPhoto(ph)
        }
        return ed.project to img
    }

    private fun pdf(p: Project, img: Map<String, Bitmap>, photos: Set<String>, name: String): File {
        val f = File(out, "$name.pdf")
        val n = f.outputStream().use { o -> Report(p, ReportOptions(p.frames.map { it.id }.toSet(), photos)) { img.getValue(it.id) }.write(o) }
        PdfRenderer(ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)).use { assertEquals(n, it.pageCount) }
        return f
    }

    @Test fun keystoreThat() {
        val root = File(ctx.noBackupFilesDir, "thu").apply { deleteRecursively() }
        val p = SampleProject.build().project
        ProjectStore(root, KeystoreMasterKey).apply { save(p); writePhoto(p.id, "a", ByteArray(3_000_000) { it.toByte() }) }
        val again = ProjectStore(root, KeystoreMasterKey)
        assertEquals(p, again.load(p.id))
        assertArrayEquals(ByteArray(3_000_000) { it.toByte() }, again.readPhoto(p.id, "a"))
        assertFalse(File(root, "${p.id}/duan.bin").readBytes().toString(Charsets.UTF_8).contains("points"))
        root.deleteRecursively()
    }

    @Test fun baoCaoPdf() {
        val (p, img) = sample()
        val full = pdf(p, img, img.keys, "bao-cao-mau-GIA-LAP").readBytes().toString(Charsets.ISO_8859_1)
        val bare = pdf(p, img, emptySet(), "bao-cao-khong-anh-GIA-LAP").readBytes().toString(Charsets.ISO_8859_1)
        assertTrue(Regex("/Subtype\\s*/Image").containsMatchIn(full))
        assertFalse(Regex("/Subtype\\s*/Image").containsMatchIn(bare))
        fun png(b: Bitmap, n: String) = File(out, n).outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
        val m = Raster.model(p, p.frames.first().id, SceneView(), 1600, 1200)
        assertEquals(Color.WHITE, m.getPixel(2, 2))
        png(m, "mo-hinh-GIA-LAP.png")
        png(Raster.annotate(p, p.photos[1], img.getValue(p.photos[1].id), PhotoView.AT_CAPTURE), "anh-kem-so-do-GIA-LAP.png")
    }

    @Test fun baoCaoNhieuTrang() {
        val ed = Editor(SampleProject.build("dai").project)
        repeat(90) { ed.placePoint("K1", Vec3(it * 0.5, (it % 2) * 1.0, 0.0), PointSource.SIMULATED) }
        pdf(ed.project, emptyMap(), emptySet(), "bao-cao-dai-GIA-LAP")
    }
}
