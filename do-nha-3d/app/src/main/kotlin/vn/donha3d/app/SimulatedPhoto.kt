package vn.donha3d.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import vn.donha3d.core.CameraModel
import vn.donha3d.core.MEdge
import vn.donha3d.core.PhotoScope
import vn.donha3d.core.Project
import vn.donha3d.core.SampleProject
import vn.donha3d.core.Vec3
import java.io.ByteArrayOutputStream

/** Hình vẽ thay cho ảnh hiện trường trong dự án mẫu. Có dòng chữ giả lập in hẳn vào ảnh. */
object SimulatedPhoto {
    fun shots(p: Project): List<Triple<CameraModel, List<MEdge>, PhotoScope>> {
        fun of(prefix: String) = p.edges.filter { p.obj(it.objectId)?.type?.prefix == prefix }
        return listOf(
            Triple(SampleProject.camera(Vec3(-1.5, -1.5, 1.6), Vec3(5.2, 2.7, 1.2), 1440, 1080, 1000.0), p.edges, PhotoScope.OVERVIEW),
            Triple(SampleProject.camera(Vec3(1.8, -0.6, 1.5), Vec3(6.0, 0.3, 1.5)), of("C"), PhotoScope.CURRENT),
            Triple(SampleProject.camera(Vec3(3.0, 0.2, 1.5), Vec3(3.1, 5.0, 1.3)), of("CG"), PhotoScope.CURRENT),
            Triple(SampleProject.camera(Vec3(0.6, 2.0, 1.5), Vec3(6.0, 2.0, 1.5), 1440, 1080), of("T"), PhotoScope.CURRENT),
        )
    }

    fun bitmap(cam: CameraModel): Bitmap {
        val b = Bitmap.createBitmap(cam.width, cam.height, Bitmap.Config.ARGB_8888)
        val c = Canvas(b)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        c.drawColor(Color.rgb(190, 212, 230))
        fun quad(color: Int, vararg v: Vec3) {
            val s = v.map { cam.project(it) ?: return }
            paint.color = color
            c.drawPath(Path().apply { s.forEachIndexed { i, q -> if (i == 0) moveTo(q.x.toFloat(), q.y.toFloat()) else lineTo(q.x.toFloat(), q.y.toFloat()) }; close() }, paint)
        }
        fun box(color: Int, lo: Vec3, hi: Vec3) {
            val dark = Color.rgb((Color.red(color) * 0.8).toInt(), (Color.green(color) * 0.8).toInt(), (Color.blue(color) * 0.8).toInt())
            if (cam.pose.t.x < lo.x) quad(dark, lo, Vec3(lo.x, hi.y, lo.z), Vec3(lo.x, hi.y, hi.z), Vec3(lo.x, lo.y, hi.z))
            if (cam.pose.t.x > hi.x) quad(dark, Vec3(hi.x, lo.y, lo.z), Vec3(hi.x, hi.y, lo.z), hi, Vec3(hi.x, lo.y, hi.z))
            if (cam.pose.t.y < lo.y) quad(color, lo, Vec3(hi.x, lo.y, lo.z), Vec3(hi.x, lo.y, hi.z), Vec3(lo.x, lo.y, hi.z))
        }
        // Nền chia ô, bỏ các ô sau lưng camera.
        for (i in -10..14) for (j in -10..16) {
            val q = listOf(Vec3(i + 0.0, j + 0.0, 0.0), Vec3(i + 1.0, j + 0.0, 0.0), Vec3(i + 1.0, j + 1.0, 0.0), Vec3(i + 0.0, j + 1.0, 0.0))
            quad(if ((i + j) % 2 == 0) Color.rgb(170, 165, 155) else Color.rgb(158, 153, 143), *q.toTypedArray())
        }
        box(Color.rgb(214, 204, 186), Vec3(6.0, 0.25, 0.0), Vec3(6.2, 4.0, 3.0))
        box(Color.rgb(150, 150, 155), Vec3(1.2, 5.0, 0.0), Vec3(1.5, 5.3, 2.6)); box(Color.rgb(150, 150, 155), Vec3(4.7, 5.0, 0.0), Vec3(5.0, 5.3, 2.6))
        box(Color.rgb(120, 122, 130), Vec3(1.2, 5.0, 2.6), Vec3(5.0, 5.3, 2.9))
        box(Color.rgb(196, 120, 90), Vec3(6.0, 0.0, 0.0), Vec3(6.25, 0.25, 3.0))
        paint.color = Color.argb(200, 180, 0, 0); paint.textSize = cam.width * 0.032f; paint.isFakeBoldText = true
        c.drawText("HÌNH GIẢ LẬP, KHÔNG PHẢI ẢNH HIỆN TRƯỜNG", cam.width * 0.03f, cam.height * 0.97f, paint)
        return b
    }

    fun jpeg(cam: CameraModel): ByteArray = ByteArrayOutputStream().also { bitmap(cam).compress(Bitmap.CompressFormat.JPEG, 92, it) }.toByteArray()
}
