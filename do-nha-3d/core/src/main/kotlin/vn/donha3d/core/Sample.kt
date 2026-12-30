package vn.donha3d.core

import kotlin.math.PI

/** Dự án mẫu theo số liệu trong yêu cầu. Luôn gắn nhãn giả lập, không phải kết quả đo thực địa. */
object SampleProject {
    fun build(id: String = "mau-gia-lap", at: Long = 1_798_600_000_000): Editor {
        val ed = Editor(Project(id, "Khảo sát nhà (mẫu giả lập)", at, simulated = true, device = "Không có, dữ liệu tính toán"), now = { at })
        val k = ed.addFrame().id
        val s = PointSource.SIMULATED
        val wall = ed.addObject(ObjType.WALL, "Tường trước", "Sân")
        val col = ed.addObject(ObjType.COLUMN, "Cột hiên", "Sân")
        val gate = ed.addObject(ObjType.GATE, "Cổng chính", "Ngõ")
        ed.placePoint(k, Vec3(0.0, 0.0, 0.0), s)
        val b = ed.placePoint(k, Vec3(6.0, 0.0, 0.0), s)
        ed.placePoint(k, Vec3(6.0, 0.0, 3.0), s, objectId = col.id, kind = DimKind.HEIGHT)
        ed.placePoint(k, Vec3(6.0, 4.0, 3.0), s, objectId = wall.id)
        ed.placePoint(k, Vec3(6.0, 4.0, 0.0), s, objectId = wall.id)
        ed.closeFace(b.id, wall.id)
        ed.breakLine()
        // F, G: chiều rộng thông thủy của cổng, đứng riêng sau "Ngắt nét".
        ed.placePoint(k, Vec3(1.5, 5.0, 0.0), s)
        val g = ed.placePoint(k, Vec3(4.7, 5.0, 0.0), s, objectId = gate.id, kind = DimKind.CLEAR_WIDTH)
        ed.continueFrom(g.id)
        ed.placePoint(k, Vec3(4.7, 5.0, 2.6), s, objectId = gate.id, kind = DimKind.CLEAR_HEIGHT)
        ed.breakLine()
        return ed
    }

    /** Camera giả định đứng tại [at], nhìn ngang về [target]. */
    fun camera(at: Vec3, target: Vec3, w: Int = 1080, h: Int = 1440, f: Double = 1000.0): CameraModel {
        val fwd = (target - at).normalizedOrNull()!!
        val yaw = kotlin.math.atan2(-fwd.x, fwd.y)
        val pitch = kotlin.math.asin(fwd.z)
        val q = Quat.about(Vec3.UP, yaw) * Quat.about(Vec3(1.0, 0.0, 0.0), PI / 2 + pitch)
        return CameraModel(f, f, w / 2.0, h / 2.0, w, h, Rigid(q, at))
    }

    fun photo(ed: Editor, code: String, cam: CameraModel, edges: List<MEdge>, scope: PhotoScope): Photo {
        val (pts, dims, notices) = PhotoLinker.link(ed.project, edges, cam)
        return Photo(
            "anh-$code", code, ed.project.createdAt, scope, cam.width, cam.height, ed.project.frames.first().id, cam, "Giả lập",
            dims.mapNotNull { it.objectId }.distinct(), pts, dims, dims.isEmpty(), notices, simulated = true,
        )
    }
}
