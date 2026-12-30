package vn.donha3d.core

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.random.Random

/** Toàn bộ số liệu ở đây là DỮ LIỆU GIẢ LẬP để kiểm tra phép tính, không phải kết quả đo thực địa. */
class CoreTest {
    private val t = 1e-9
    private fun near(a: Vec3, b: Vec3, tol: Double = 1e-9) = assertTrue("$a khác $b", (a - b).length < tol)
    private fun Project.p(name: String) = points.single { it.name == name }
    private fun Project.e(a: String, b: String) = edgeBetween(p(a).id, p(b).id)

    // ---- Bài toán xuyên suốt ------------------------------------------------

    @Test fun baiToanMau() {
        val p = SampleProject.build().project
        assertEquals(6.0, p.value(p.e("A", "B")!!), t)
        assertEquals(3.0, p.value(p.e("B", "C")!!), t)
        assertEquals(5.0, (p.p("D").pos - p.p("B").pos).length, t)
        val f = p.faces.single()
        assertEquals("BCDE", f.name)
        assertFalse(p.p("A").id in f.loop)
        val r = p.faceReport(f)
        assertTrue(r.valid)
        assertEquals(12.0, r.grossArea!!, t)
        assertEquals(14.0, r.perimeter, t)
        assertEquals(0.0, r.maxDeviation, t)
        assertEquals("Cột C01 · Cao 3,00 m", p.label(p.e("B", "C")!!))
        // Ngắt nét: không có cạnh nào nối F với nhóm cũ.
        for (n in "ABCDE") assertNull(p.e(n.toString(), "F"))
        assertEquals(3.2, p.value(p.e("F", "G")!!), t)
    }

    @Test fun truOCua() {
        val ed = SampleProject.build()
        val f = ed.project.faces.single()
        ed.setOpenings(f.id, listOf(rect(1.0, 0.0, 0.9, 2.1)))
        val r = ed.project.faceReport(ed.project.faces.single())
        assertTrue("${r.issues}", r.valid)
        assertEquals(1.89, r.openingArea, t)
        assertEquals(10.11, r.netArea!!, t)
    }

    private fun rect(y: Double, z: Double, w: Double, h: Double) = listOf(Vec3(6.0, y, z), Vec3(6.0, y + w, z), Vec3(6.0, y + w, z + h), Vec3(6.0, y, z + h))

    @Test fun oCuaSaiThiBao() {
        val wall = listOf(Vec3(6.0, 0.0, 0.0), Vec3(6.0, 0.0, 3.0), Vec3(6.0, 4.0, 3.0), Vec3(6.0, 4.0, 0.0))
        assertTrue(FaceIssue.OPENING_OUTSIDE in FaceMath.analyze(wall, listOf(rect(3.5, 0.0, 0.9, 2.1))).issues)
        assertTrue(FaceIssue.OPENING_OUTSIDE in FaceMath.analyze(wall, listOf(rect(-1.0, 1.0, 6.0, 0.5))).issues)
        assertTrue(FaceIssue.OPENING_OVERLAP in FaceMath.analyze(wall, listOf(rect(1.0, 0.0, 0.9, 2.1), rect(1.5, 0.0, 0.9, 2.1))).issues)
        assertTrue(FaceIssue.OPENING_OVERLAP in FaceMath.analyze(wall, listOf(rect(1.0, 0.0, 0.9, 2.1), rect(1.0, 0.0, 0.9, 2.1))).issues)
        assertTrue(FaceMath.analyze(wall, listOf(rect(0.5, 0.0, 0.9, 2.1), rect(2.0, 0.0, 0.9, 2.1))).valid)
        assertTrue(FaceMath.analyze(wall, listOf(rect(0.5, 0.0, 1.0, 2.1), rect(1.5, 0.0, 1.0, 2.1))).valid) // chung mép
    }

    @Test fun matNghiengVaMatXau() {
        val tilt = Quat.about(Vec3(1.0, 1.0, 0.3), 0.7)
        val sq = listOf(Vec3(0.0, 0.0, 0.0), Vec3(4.0, 0.0, 0.0), Vec3(4.0, 3.0, 0.0), Vec3(0.0, 3.0, 0.0))
        assertEquals(12.0, FaceMath.analyze(sq.map(tilt::rotate)).grossArea!!, 1e-9)
        assertTrue(FaceIssue.SELF_INTERSECT in FaceMath.analyze(listOf(Vec3(0.0, 0.0, 0.0), Vec3(4.0, 0.0, 0.0), Vec3(1.0, 3.0, 0.0), Vec3(3.0, 3.5, 0.0))).issues)
        assertTrue(FaceIssue.DEGENERATE in FaceMath.analyze(listOf(Vec3(0.0, 0.0, 0.0), Vec3(1.0, 0.0, 0.0), Vec3(2.0, 0.0, 0.0))).issues)
        val warped = sq.toMutableList().also { it[2] = Vec3(4.0, 3.0, 0.2) }
        assertTrue(FaceMath.analyze(warped).maxDeviation > 0.02)
        // Mặt lõm hình chữ L
        val l = listOf(0 to 0, 4 to 0, 4 to 1, 1 to 1, 1 to 3, 0 to 3).map { Vec3(it.first.toDouble(), 2.0, it.second.toDouble()) }
        assertEquals(6.0, FaceMath.analyze(l).grossArea!!, t)
    }

    @Test fun doanVaGoc() {
        val s = Segment(Vec3(0.0, 0.0, 0.0), Vec3(3.0, 4.0, -12.0))
        assertEquals(13.0, s.length3d, t); assertEquals(5.0, s.lengthHorizontal, t)
        assertEquals(-12.0, s.dz, t); assertEquals(12.0, s.height, t)
        assertEquals(90.0, Segment(Vec3.ZERO, Vec3(0.0, 0.0, 2.0)).inclinationDeg!!, t)
        assertNull(Segment(Vec3.ZERO, Vec3.ZERO).inclinationDeg)
        assertEquals(90.0, Geo.angleDeg(Vec3(1.0, 0.0, 0.0), Vec3.ZERO, Vec3(0.0, 1.0, 0.0))!!, t)
        assertNull(Geo.angleDeg(Vec3.ZERO, Vec3.ZERO, Vec3(0.0, 1.0, 0.0)))
    }

    // ---- Thao tác nét đo ----------------------------------------------------

    @Test fun reNhanhGiuNguyenMat() {
        val ed = SampleProject.build()
        val before = ed.project
        ed.continueFrom(before.p("B").id)
        ed.placePoint("K1", Vec3(9.0, 0.0, 0.0), PointSource.SIMULATED)
        val p = ed.project
        assertEquals(before.edges.size + 1, p.edges.size)
        assertEquals(before.faces, p.faces)
        assertEquals(before.edges, p.edges.dropLast(1))
        assertEquals(p.p("B").id, p.edges.last().a)
    }

    @Test fun khepMatQuaNhanhVaCanhDungChung() {
        val ed = SampleProject.build()
        val total = ed.project.totalUniqueLength()
        // Dựng thêm mặt kề dùng chung cạnh BC: B→H→I rồi nối lại C.
        ed.continueFrom(ed.project.p("B").id)
        val h = ed.placePoint("K1", Vec3(9.0, 0.0, 0.0), PointSource.SIMULATED)
        val i = ed.placePoint("K1", Vec3(9.0, 0.0, 3.0), PointSource.SIMULATED)
        ed.snapTo(ed.project.p("C").id)
        val f = ed.closeFace(ed.project.p("B").id)
        assertEquals(setOf(ed.project.p("B").id, h.id, i.id, ed.project.p("C").id), f.loop.toSet())
        assertEquals(9.0, ed.project.faceReport(f).grossArea!!, t)
        assertEquals(total + 9.0, ed.project.totalUniqueLength(), t) // BC không bị cộng hai lần
        assertEquals(1, ed.project.edges.count { ed.project.edgeName(it) in setOf("BC", "CB") })
        assertThrows(EditException::class.java) { ed.closeFace(ed.project.p("C").id) }
    }

    @Test fun khongKhepNhamHaiNhomRoi() {
        val ed = SampleProject.build()
        ed.continueFrom(ed.project.p("G").id)
        assertThrows(EditException::class.java) { ed.previewLoop(ed.project.p("B").id) }
        assertThrows(EditException::class.java) { ed.previewLoop(ed.project.p("F").id) } // chỉ có 2 đỉnh
    }

    @Test fun haiKhungKhongTronToaDo() {
        val ed = SampleProject.build()
        val f2 = ed.addFrame()
        assertFalse(f2.aligned)
        ed.placePoint(f2.id, Vec3.ZERO, PointSource.SIMULATED)
        assertThrows(EditException::class.java) { ed.snapTo(ed.project.p("B").id) }
        assertEquals(7, ed.project.edges.size)
        ed.continueFrom(ed.project.p("B").id)
        ed.placePoint(f2.id, Vec3(1.0, 0.0, 0.0), PointSource.SIMULATED)
        assertEquals(7, ed.project.edges.size) // không nối sang khung khác
    }

    @Test fun suaDinhDungChungVaHoanTac() {
        val ed = SampleProject.build()
        val c = ed.project.p("C")
        val hit = ed.impactOf(c.id)
        assertEquals(2, hit.edges.size); assertEquals(1, hit.faces.size)
        val before = ed.project
        ed.movePoint(c.id, Vec3(6.0, 0.0, 3.5), PointSource.MANUAL)
        assertEquals(3.5, ed.project.value(ed.project.e("B", "C")!!), t)
        assertEquals(13.0, ed.project.faceReport(ed.project.faces.single()).grossArea!!, 1e-6)
        assertTrue(ed.project.history.last().text.contains("Dịch điểm C"))
        ed.undo()
        assertEquals(before.points, ed.project.points)
        ed.redo()
        assertEquals(3.5, ed.project.p("C").pos.z, t)
        ed.undo(); ed.breakLine()
        ed.placePoint("K1", Vec3(1.0, 1.0, 1.0), PointSource.SIMULATED)
        assertFalse(ed.canRedo)
    }

    @Test fun hoanTacKhongDungLaiMaCuVaKhongMatAnh() {
        val ed = SampleProject.build()
        ed.breakLine()
        val x = ed.placePoint("K1", Vec3(1.0, 1.0, 0.0), PointSource.SIMULATED)
        ed.addPhoto(Photo("a", ed.nextPhotoCode(), 0, PhotoScope.CURRENT, 10, 10))
        ed.undo()
        assertNull(ed.project.point(x.id))
        assertEquals(1, ed.project.photos.size)
        val y = ed.placePoint("K1", Vec3(1.0, 1.0, 0.0), PointSource.SIMULATED)
        assertTrue(x.id != y.id)
    }

    @Test fun xoaDiemVaDoan() {
        val ed = SampleProject.build()
        ed.deletePoint(ed.project.p("C").id)
        assertTrue(ed.project.faces.isEmpty())
        assertNull(ed.project.edges.firstOrNull { ed.project.point(it.a) == null || ed.project.point(it.b) == null })
        assertTrue(ed.project.chains.all { c -> c.points.all { ed.project.point(it) != null } })
        ed.undo()
        assertEquals(1, ed.project.faces.size)
        ed.deleteEdge(ed.project.e("E", "B")!!.id)
        assertTrue(ed.project.faces.isEmpty())
        ed.undo()
        ed.deleteEdge(ed.project.e("A", "B")!!.id)
        assertEquals(1, ed.project.faces.size)
    }

    @Test fun diemTrungVaTenTrung() {
        val ed = SampleProject.build()
        ed.continueFrom(ed.project.p("B").id)
        assertThrows(EditException::class.java) { ed.placePoint("K1", Vec3(6.0, 0.0, 0.0), PointSource.SIMULATED) }
        assertThrows(EditException::class.java) { ed.placePoint("K1", Vec3(Double.NaN, 0.0, 0.0), PointSource.SIMULATED) }
        assertThrows(EditException::class.java) { ed.renamePoint(ed.project.p("B").id, "A") }
        assertEquals(listOf("A", "Z", "A1", "Z1", "A2"), listOf(1, 26, 27, 52, 53).map(Editor::pointName))
    }

    @Test fun luuVaMoLai() {
        val p = SampleProject.build().also { it.addPhoto(SampleProject.photo(it, "A001", cam(), it.project.edges, PhotoScope.OVERVIEW)) }.project
        assertEquals(p, ProjectJson.decode(ProjectJson.encode(p)))
    }

    @Test fun donViVaLamTron() {
        assertEquals("3,00 m", Fmt.length(2.9999, LengthUnit.M))
        assertEquals("300 cm", Fmt.length(3.0, LengthUnit.CM))
        assertEquals("1230 mm", Fmt.length(1.2345, LengthUnit.MM)) // số AR không viết tới từng mm
        assertEquals("1,235 m", Fmt.length(1.2345000001, LengthUnit.M, fine = true))
        assertEquals("0,00 m", Fmt.length(-0.001, LengthUnit.M))
        assertEquals(1.25, Fmt.parse(" 1,25 ")!!, t)
        assertNull(Fmt.parse("abc")); assertNull(Fmt.parse("NaN"))
    }

    // ---- Trục và neo --------------------------------------------------------

    @Test fun doiTrucArCore() {
        near(Vec3(0.0, 0.0, 1.0), ArAxes.toSite(Vec3(0.0, 1.0, 0.0)))
        near(Vec3(0.0, 1.0, 0.0), ArAxes.toSite(Vec3(0.0, 0.0, -1.0)))
        val v = Vec3(1.2, -3.4, 5.6)
        near(v, ArAxes.fromSite(ArAxes.toSite(v)))
        val pose = Rigid(Quat.about(Vec3(1.0, 2.0, 3.0), 0.8), Vec3(1.0, 2.0, 3.0))
        near(ArAxes.toSite(pose.apply(v)), ArAxes.poseToSite(pose).apply(v))
        near(v, pose.inverse.apply(pose.apply(v)))
    }

    @Test fun cumNeoBuTruHieuChinh() {
        val world = mutableMapOf("n1" to Rigid(Quat.about(Vec3.UP, 0.3), Vec3(2.0, 1.0, 0.0)))
        val c = AnchorClusters<String> { world[it] }
        assertNull(c.siteFromWorldAt(Vec3.ZERO))
        assertTrue(c.add("n1"))
        near(Vec3.ZERO, c.siteFromWorldAt(Vec3(2.0, 1.0, 0.0))!!.apply(Vec3(2.0, 1.0, 0.0)))
        val siteB = c.siteFromWorldAt(Vec3(5.0, 1.0, 0.0))!!.apply(Vec3(5.0, 1.0, 0.0))
        assertEquals(3.0, siteB.length, t)
        // ARCore dời và xoay toàn bộ thế giới: tọa độ công trình phải giữ nguyên.
        val shift = Rigid(Quat.about(Vec3.UP, 0.1), Vec3(0.2, -0.1, 0.03))
        world["n1"] = shift * world.getValue("n1")
        val b2 = shift.apply(Vec3(5.0, 1.0, 0.0))
        near(siteB, c.siteFromWorldAt(b2)!!.apply(b2))
        near(b2, c.worldFromSite(siteB)!!)
        world["n2"] = Rigid(Quat.IDENTITY, b2)
        assertTrue(c.add("n2"))
        near(siteB, c.siteFromWorldAt(b2)!!.apply(b2))
        world.remove("n1") // neo mất bám: dùng neo còn lại
        near(siteB, c.siteFromWorldAt(b2)!!.apply(b2))
        world.clear()
        assertNull(c.siteFromWorldAt(b2))
    }

    @Test fun neoNghiengKhongLamNghiengTrucDung() {
        val tilt = Rigid(Quat.about(Vec3(1.0, 0.0, 0.0), 0.05) * Quat.about(Vec3.UP, 0.4), Vec3(1.0, 2.0, 3.0))
        val y = tilt.yawOnly(Vec3(4.0, 5.0, 6.0))
        near(Vec3.UP, y.q.rotate(Vec3.UP))
        near(tilt.apply(Vec3(4.0, 5.0, 6.0)), y.apply(Vec3(4.0, 5.0, 6.0)))
    }

    // ---- Tâm ngắm và ràng buộc ----------------------------------------------

    private fun sample(i: Int, p: Vec3, dist: Double = 2.0, s: Surface = Surface.PLANE, edge: Boolean = false) =
        AimSample(i * 33_000_000L, p, s, dist, Ray(Vec3.ZERO, p), edge)

    @Test fun tamNgamOnDinh() {
        val tr = AimTracker()
        assertNull(tr.current(true))
        tr.add(sample(0, Vec3(0.0, 2.0, 0.0)))
        assertEquals(QualityLevel.CHECK, tr.current(true)!!.quality.level)
        for (i in 1..12) tr.add(sample(i, Vec3(0.001 * (i % 2), 2.0, 0.0)))
        assertEquals(QualityLevel.STABLE, tr.current(true)!!.quality.level)
        tr.add(sample(13, Vec3(0.0, 4.0, 0.0), 4.0)) // tâm rơi ra nền phía sau
        val r = tr.current(true)!!
        near(Vec3(0.0, 4.0, 0.0), r.pos); assertEquals(1, r.quality.samples)
        tr.clear(); for (i in 0..12) tr.add(sample(i, Vec3(0.0, 7.0, 0.0), 7.0))
        assertEquals(QualityLevel.CHECK, tr.current(true)!!.quality.level)
        tr.clear(); for (i in 0..12) tr.add(sample(i, Vec3(0.0, 2.0, 0.0), edge = true))
        assertTrue(tr.current(true)!!.quality.reasons.single().contains("sát mép"))
    }

    @Test fun rangBuoc() {
        val base = Vec3(0.0, 3.0, 0.0)
        val ray = Ray(Vec3(0.0, 0.0, 1.5), Vec3(0.0, 3.0, 1.5))
        val v = Constraints.apply(AimMode.VERTICAL, null, ray, base, null)!!
        near(Vec3(0.0, 3.0, 3.0), v.pos)
        assertEquals(PointSource.CONSTRAINED, v.source); assertNull(v.raw); assertEquals(QualityLevel.CHECK, v.quality.level)
        assertNull(Constraints.apply(AimMode.VERTICAL, null, ray, null, null))
        assertNull(Constraints.apply(AimMode.VERTICAL, null, Ray(Vec3.ZERO, Vec3(0.0, 0.1, 3.0)), base, null))
        assertNull(Constraints.apply(AimMode.VERTICAL, null, Ray(Vec3.ZERO, Vec3(0.0, -1.0, 0.0)), base, null)) // sau lưng
        assertNull(Constraints.apply(AimMode.FREE, null, ray, base, null))
        val pl = Constraints.apply(AimMode.PLANE, null, ray, base, LockedPlane(Vec3(0.0, 6.0, 0.0), Vec3(0.0, 1.0, 0.0)))!!
        near(Vec3(0.0, 6.0, 4.5), pl.pos)
    }

    // ---- Ảnh ----------------------------------------------------------------

    private fun cam(w: Int = 1080, h: Int = 1440) = SampleProject.camera(Vec3(0.0, -4.0, 1.5), Vec3(6.0, 1.5, 1.4), w, h)

    @Test fun chieuDungVaXoayAnh() {
        val c = SampleProject.camera(Vec3(0.0, 0.0, 1.5), Vec3(0.0, 5.0, 1.5))
        val p = c.project(Vec3(1.0, 5.0, 1.5))!!
        assertEquals(540 + 200.0, p.x, 1e-6); assertEquals(720.0, p.y, 1e-6)
        assertTrue(c.project(Vec3(0.0, 5.0, 2.5))!!.y < 720) // cao hơn thì nằm phía trên ảnh
        assertNull(c.project(Vec3(0.0, -5.0, 1.5)))
        // Xoay ảnh rồi chiếu phải trùng với chiếu rồi xoay điểm ảnh.
        val raw = CameraModel(1010.0, 990.0, 700.0, 500.0, 1440, 1080, Rigid(Quat.about(Vec3(0.2, 1.0, 0.4), 1.1), Vec3(1.0, 2.0, 3.0)))
        val rnd = Random(7)
        repeat(50) {
            val pt = raw.pose.apply(Vec3(rnd.nextDouble(-1.0, 1.0), rnd.nextDouble(-1.0, 1.0), -rnd.nextDouble(1.0, 6.0)))
            val o = raw.project(pt)!!
            listOf(o, Vec2(1080 - o.y, o.x), Vec2(1440 - o.x, 1080 - o.y), Vec2(o.y, 1440 - o.x)).forEachIndexed { k, want ->
                val got = raw.rotatedCw(k).project(pt)!!
                assertEquals(want.x, got.x, 1e-6); assertEquals(want.y, got.y, 1e-6)
                val back = CameraModel.rawPixel(got, k, 1440, 1080)
                assertEquals(o.x, back.x, 1e-6); assertEquals(o.y, back.y, 1e-6)
            }
        }
    }

    @Test fun anhLuonDungChieuTrongLuc() {
        val up = SampleProject.camera(Vec3(0.0, 0.0, 1.5), Vec3(0.0, 5.0, 1.0))
        for (roll in 0..3) {
            val turned = up.copy(pose = up.pose * Rigid(Quat.about(Vec3.UP, roll * PI / 2 + 0.1), Vec3.ZERO))
            val fixed = turned.rotatedCw(turned.uprightTurns(0))
            val lo = fixed.project(Vec3(0.0, 5.0, 0.0))!!; val hi = fixed.project(Vec3(0.0, 5.0, 2.0))!!
            assertTrue(hi.y < lo.y && kotlin.math.abs(hi.x - lo.x) < (lo.y - hi.y) * 0.3)
        }
    }

    @Test fun xoayNv21() {
        val w = 4; val h = 2
        val src = ByteArray(12) { it.toByte() } // Y 0..7, VU: 8,9 | 10,11
        assertArrayEquals(byteArrayOf(4, 0, 5, 1, 6, 2, 7, 3, 8, 9, 10, 11), Nv21.rotateCw(src, w, h, 1))
        assertArrayEquals(byteArrayOf(7, 6, 5, 4, 3, 2, 1, 0, 10, 11, 8, 9), Nv21.rotateCw(src, w, h, 2))
        assertArrayEquals(byteArrayOf(3, 7, 2, 6, 1, 5, 0, 4, 10, 11, 8, 9), Nv21.rotateCw(src, w, h, 3))
        var x = src; var ww = w; var hh = h
        repeat(4) { x = Nv21.rotateCw(x, ww, hh, 1); ww = hh.also { hh = ww } }
        assertArrayEquals(src, x)
    }

    @Test fun chupKemSoDo() {
        val ed = SampleProject.build()
        ed.continueFrom(ed.project.p("B").id)
        val pen = ed.pen; val pts = ed.project.points
        val ph = SampleProject.photo(ed, ed.nextPhotoCode(), cam(), ed.project.edges, PhotoScope.OVERVIEW)
        ed.addPhoto(ph)
        assertEquals(pen, ed.pen); assertEquals(pts, ed.project.points) // chụp xong đo tiếp, không thêm điểm
        val bc = ph.dims.single { it.label == "Cột C01 · Cao 3,00 m" }
        val b = ph.points.single { it.id == bc.a }; val c = ph.points.single { it.id == bc.b }
        assertEquals(EndState.UNKNOWN_DEPTH, b.state)
        assertTrue(ph.camera!!.project(b.pos)!!.y > ph.camera.project(c.pos)!!.y)
        // Chỉnh số đo về sau: lớp lúc chụp giữ nguyên, lớp cập nhật đổi theo và có đánh dấu.
        ed.movePoint(bc.b, Vec3(6.0, 0.0, 3.2), PointSource.MANUAL)
        assertTrue(PhotoLinker.hasChanges(ed.project, ph))
        assertEquals("Cột C01 · Cao 3,00 m", PhotoLinker.shown(ed.project, ph, PhotoView.AT_CAPTURE).single { it.dim.edgeId == bc.edgeId }.label)
        val now = PhotoLinker.shown(ed.project, ph, PhotoView.UPDATED).single { it.dim.edgeId == bc.edgeId }
        assertEquals("Cột C01 · Cao 3,20 m", now.label); assertTrue(now.changed)
        near(Vec3(6.0, 0.0, 3.2), now.b)
    }

    @Test fun dauDoKhuatHoacNgoaiAnhThiKhongVe() {
        val ed = SampleProject.build()
        val bc = ed.project.e("B", "C")!!
        val close = SampleProject.camera(Vec3(5.0, -1.0, 0.5), Vec3(6.0, 0.0, 0.5)) // quá gần, không thấy đỉnh cột
        val (_, dims, notices) = PhotoLinker.link(ed.project, listOf(bc), close)
        assertTrue(dims.isEmpty()); assertTrue(notices.single().contains("ngoài ảnh"))
        assertNotNull(PhotoLinker.hint(notices))
        val hidden = PhotoLinker.link(ed.project, listOf(bc), cam(), depthAt = { 1.0 })
        assertTrue(hidden.second.isEmpty()); assertTrue(hidden.third.single().contains("che"))
        val seen = PhotoLinker.link(ed.project, listOf(bc), cam(), depthAt = { 8.0 })
        assertEquals(1, seen.second.size); assertTrue(seen.third.isEmpty())
    }

    @Test fun duongKichThuocDungDoLon() {
        val f = Vec3(0.0, 1.0, 0.0); val r = Vec3(1.0, 0.0, 0.0)
        val lean = Segment(Vec3(0.0, 0.0, 0.0), Vec3(0.3, 0.1, 3.0)) // cột nghiêng: đường cao vẫn đứng và dài bằng chênh cao
        val v = DimLines.of(lean, DimKind.HEIGHT, f, r, 0.2)
        assertEquals(3.0, v.dim.length3d, t); assertEquals(0.0, v.dim.lengthHorizontal, t)
        near(lean.a, v.extA.a); near(lean.b, v.extB.a)
        val h = DimLines.of(Segment(Vec3(0.0, 0.0, 0.0), Vec3(3.0, 4.0, 0.2)), DimKind.CLEAR_WIDTH, f, r, 0.2)
        assertEquals(5.0, h.dim.length3d, t)
        assertEquals(lean.length3d, DimLines.of(lean, DimKind.LENGTH, f, r, 0.2).dim.length3d, t)
    }

    @Test fun veAnhVaMoHinhCungNhan() {
        val ed = SampleProject.build()
        val ph = SampleProject.photo(ed, "A001", cam(), ed.project.edges, PhotoScope.OVERVIEW)
        val m: TextWidth = { s, z -> s.length * z * 0.55 }
        val prims = PhotoRenderer.overlay(ed.project, ph, PhotoView.AT_CAPTURE, m)
        val labels = prims.filterIsInstance<Prim.Label>()
        assertEquals(ph.dims.size, labels.size)
        assertTrue(labels.all { "GIẢ LẬP" in it.text })
        val sc = SceneRenderer.render(ed.project, "K1", SceneView(), 800.0, 800.0, m)
        val edge = ed.project.e("A", "B")!!
        val l = sc.prims.filterIsInstance<Prim.Line>().single { it.tag == edge.id }
        assertEquals(edge.id, SceneRenderer.pick(sc.prims, (l.a + l.b) * 0.5, 10.0))
        val ls = sc.prims.filterIsInstance<Prim.Label>().filter { it.text.startsWith("D") && it.text.contains(",") }
        for (i in ls.indices) for (j in i + 1 until ls.size) {
            assertFalse(kotlin.math.abs(ls[i].c.x - ls[j].c.x) * 2 < ls[i].w + ls[j].w - 1e-6 && kotlin.math.abs(ls[i].c.y - ls[j].c.y) * 2 < ls[i].h + ls[j].h - 1e-6)
        }
        // Mặt bằng: +X sang phải, +Y lên trên
        val top = SceneRenderer.render(ed.project, "K1", SceneView.TOP, 800.0, 800.0, m).prims.filterIsInstance<Prim.Dot>()
        val a = top.first { it.tag == ed.project.p("A").id }.c; val e = top.first { it.tag == ed.project.p("E").id }.c
        assertTrue(e.x > a.x && e.y < a.y)
    }

    @Test fun kiemTraKhepVongDoDocLap() {
        val ed = SampleProject.build()
        val b = ed.project.p("B")
        val c = ed.addClosure(b.id, Vec3(6.03, -0.04, 0.0))
        assertEquals(0.05, c.delta.length, t)
        assertEquals(b, ed.project.p("B")) // chỉ ghi nhận, không tự sửa hình học
    }

    @Test fun trucXTheoCanhChuan() {
        val ed = SampleProject.build()
        val e = ed.project.edges.first { ed.project.segment(it).delta.let { d -> d.z == 0.0 && d.x == 0.0 } }
        val s = ed.project.segment(e)
        ed.updateInfo { it.copy(xAxisEdgeId = e.id) }
        val d = ed.project.displayPos(ed.project.point(e.b)!!) - ed.project.displayPos(ed.project.point(e.a)!!)
        near(Vec3(s.length3d, 0.0, 0.0), d)
    }
}
