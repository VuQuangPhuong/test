package vn.donha3d.core

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** Nét vẽ 2D độc lập nền tảng. Màn hình, PNG và PDF dùng chung nên mã và số liệu luôn khớp nhau. */
sealed interface Prim {
    val tag: String?

    data class Line(val a: Vec2, val b: Vec2, val color: Int, val width: Double, val arrows: Boolean = false, val tipOnly: Boolean = false, val dashed: Boolean = false, override val tag: String? = null) : Prim
    data class Poly(val pts: List<Vec2>, val holes: List<List<Vec2>>, val fill: Int, override val tag: String? = null) : Prim
    data class Dot(val c: Vec2, val r: Double, val color: Int, override val tag: String? = null) : Prim

    /** Nhãn có nền, [c] là tâm. */
    data class Label(val c: Vec2, val text: String, val size: Double, val fg: Int, val bg: Int, val w: Double, val h: Double, override val tag: String? = null) : Prim
}

object Ink {
    const val DIM = 0xFFFFC400.toInt()
    const val DIM_DARK = 0xFF0B4F8A.toInt()
    const val WARN = 0xFFC62828.toInt()
    const val EDGE = 0xFF1F2A33.toInt()
    const val SELECT = 0xFFE65100.toInt()
    const val FACE = 0x332E7DB5
    const val FACE_SELECT = 0x66FF9800
    const val POINT = 0xFF1F2A33.toInt()
    const val WHITE = 0xFFFFFFFF.toInt()
    const val PAPER = 0xE6FFFFFF.toInt()
    const val LABEL_BG = 0xE6101820.toInt()
    const val CAMERA = 0xFF6A1B9A.toInt()
}

/** Đường kích thước cùng hai đường dóng, dựng trong 3D nên khi chiếu lên ảnh vẫn đúng phối cảnh. */
data class DimLines(val dim: Segment, val extA: Segment, val extB: Segment) {
    companion object {
        fun of(s: Segment, kind: DimKind, viewForward: Vec3, side: Vec3, offset: Double): DimLines {
            val a = s.a; val b = s.b
            if (kind.vertical) {
                val h = Vec3(side.x, side.y, 0.0).normalizedOrNull() ?: Vec3(1.0, 0.0, 0.0)
                val p = a + h * offset
                val q = Vec3(a.x, a.y, b.z) + h * offset
                return DimLines(Segment(p, q), Segment(a, p), Segment(b, q))
            }
            if (kind.horizontal) {
                val z = max(a.z, b.z) + offset
                val p = Vec3(a.x, a.y, z); val q = Vec3(b.x, b.y, z)
                return DimLines(Segment(p, q), Segment(a, p), Segment(b, q))
            }
            var n = s.delta.cross(viewForward).normalizedOrNull() ?: s.delta.cross(Vec3.UP).normalizedOrNull() ?: Vec3(1.0, 0.0, 0.0)
            // Đẩy đường kích thước lên trên hoặc ra phía [side], tránh nhảy bên khi góc nhìn đổi nhẹ.
            if (n.z < -0.2 || (abs(n.z) <= 0.2 && n.dot(side) < 0)) n = n * -1.0
            val o = n * offset
            return DimLines(Segment(a + o, b + o), Segment(a, a + o), Segment(b, b + o))
        }
    }
}

/** Đo bề rộng chữ, do lớp giao diện cung cấp. */
typealias TextWidth = (text: String, size: Double) -> Double

private class LabelPlacer(val measure: TextWidth, val w: Double, val h: Double) {
    private val used = mutableListOf<DoubleArray>()
    fun hits(c: Vec2, bw: Double, bh: Double) = used.any { abs(it[0] - c.x) * 2 < it[2] + bw && abs(it[1] - c.y) * 2 < it[3] + bh }

    /** Trả về null nếu không còn chỗ và nhãn không bắt buộc. */
    fun place(text: String, size: Double, anchors: List<Vec2>, force: Boolean, shift: Vec2? = null): Pair<Vec2, Vec2>? {
        val bw = measure(text, size) + size * 0.8
        val bh = size * 1.5
        fun clamp(c: Vec2) = Vec2(c.x.coerceIn(min(bw / 2, w / 2), max(w - bw / 2, w / 2)), c.y.coerceIn(min(bh / 2, h / 2), max(h - bh / 2, h / 2)))
        val pos = if (shift != null) clamp(anchors.first() + shift)
        else anchors.map(::clamp).firstOrNull { !hits(it, bw, bh) } ?: if (force) clamp(anchors.first()) else return null
        used += doubleArrayOf(pos.x, pos.y, bw, bh)
        return pos to Vec2(bw, bh)
    }
}

object PhotoRenderer {
    /** Lớp kích thước trong hệ pixel của ảnh gốc. Ảnh gốc không bao giờ bị vẽ đè. */
    fun overlay(project: Project, photo: Photo, view: PhotoView, measure: TextWidth, selectedEdge: String? = null): List<Prim> {
        val cam = photo.camera ?: return emptyList()
        val dims = PhotoLinker.shown(project, photo, view)
        val w = cam.width.toDouble(); val h = cam.height.toDouble()
        val unit = max(w, h) / 1000
        val size = 24 * unit
        val placer = LabelPlacer(measure, w, h)
        val out = mutableListOf<Prim>()
        val labels = mutableListOf<Prim>()
        val mid = photo.points.map { it.pos }.let { l -> if (l.isEmpty()) Vec3.ZERO else l.fold(Vec3.ZERO) { s, p -> s + p } * (1.0 / l.size) }
        for (d in dims) {
            val s = Segment(d.a, d.b)
            val pa = cam.project(d.a) ?: continue
            val pb = cam.project(d.b) ?: continue
            val depth = -(cam.toCamera(d.a).z + cam.toCamera(d.b).z) / 2
            val center = (d.a + d.b) * 0.5
            val side = if ((center - mid).dot(cam.right) < 0) cam.right * -1.0 else cam.right
            val lines = DimLines.of(s, d.dim.kind, cam.forward, side, min(depth * 0.05, max(0.05, s.length3d * 0.25)))
            val color = if (d.warned) 0xFFFF7043.toInt() else Ink.DIM
            val width = (if (d.dim.edgeId == selectedEdge) 5.0 else 3.0) * unit
            fun seg(x: Segment, wd: Double, arrows: Boolean, dashed: Boolean) {
                val p = cam.project(x.a) ?: return
                val q = cam.project(x.b) ?: return
                out += Prim.Line(p, q, 0xAA000000.toInt(), wd + 2.5 * unit, dashed = dashed, tag = d.dim.edgeId)
                out += Prim.Line(p, q, color, wd, arrows, dashed = dashed, tag = d.dim.edgeId)
            }
            seg(lines.extA, 1.6 * unit, false, false)
            seg(lines.extB, 1.6 * unit, false, false)
            seg(lines.dim, width, true, false)
            out += Prim.Dot(pa, 5 * unit, color, d.dim.edgeId)
            out += Prim.Dot(pb, 5 * unit, color, d.dim.edgeId)
            val la = cam.project(lines.dim.a) ?: pa
            val lb = cam.project(lines.dim.b) ?: pb
            val m = (la + lb) * 0.5
            val away = (m - (pa + pb) * 0.5).let { if (it.length < 1) Vec2(0.0, -1.0) else it * (1 / it.length) }
            val text = d.label + (if (d.changed) " (đã sửa)" else "") + (if (d.dim.addedLater) " (gắn sau)" else "") + if (photo.simulated) " [GIẢ LẬP]" else ""
            val push = if (d.dim.kind.vertical) measure(text, size) / 2 + size else size * 1.4
            val base = m + away * push
            val anchors = listOf(base, base + (lb - la) * 0.2, base - (lb - la) * 0.2, m - away * push, base + away * (size * 1.8), base + (lb - la) * 0.35)
            val moved = d.dim.labelShift.let { if (it.length == 0.0) null else it * w }
            val (c, box) = placer.place(text, size, anchors, true, moved) ?: continue
            if (moved != null) labels += Prim.Line(m, c, color, 1.2 * unit, dashed = true)
            labels += Prim.Label(c, text, size, if (d.warned) 0xFFFFAB91.toInt() else 0xFFFFE082.toInt(), Ink.LABEL_BG, box.x, box.y, d.dim.edgeId)
        }
        return out + labels
    }
}

/** Góc nhìn mô hình. Yaw quanh trục Z, pitch 90° là nhìn từ trên xuống. */
data class SceneView(
    val yawDeg: Double = 35.0, val pitchDeg: Double = 25.0, val zoom: Double = 1.0,
    val panX: Double = 0.0, val panY: Double = 0.0, val perspective: Boolean = true,
) {
    companion object {
        val TOP = SceneView(0.0, 90.0, perspective = false)

        /** Hình chiếu đứng, nhìn cùng hướng với camera của ảnh. */
        fun elevation(forward: Vec3) = SceneView(Math.toDegrees(atan2(forward.x, forward.y)), 0.0, perspective = false)
    }
}

data class Layers(val faces: Boolean = true, val labels: Boolean = true, val points: Boolean = true, val cameras: Boolean = true, val hiddenObjects: Set<String> = emptySet())

data class SceneResult(val prims: List<Prim>, val droppedLabels: Int)

object SceneRenderer {
    private class Projector(val v: SceneView, val center: Vec3, val radius: Double, val w: Double, val h: Double) {
        val yaw = Math.toRadians(v.yawDeg); val pitch = Math.toRadians(v.pitchDeg)

        // Hướng nhìn: yaw 0 là nhìn theo +Y, pitch dương là nhìn từ trên xuống.
        val fwd = Vec3(sin(yaw) * cos(pitch), cos(yaw) * cos(pitch), -sin(pitch))
        val right = Vec3(cos(yaw), -sin(yaw), 0.0)
        val up = right.cross(fwd)
        val dist = radius * 3.2
        val scale = min(w, h) * 0.42 * v.zoom / radius

        fun depth(p: Vec3) = (p - center).dot(fwd)
        fun map(p: Vec3): Vec2 {
            val d = p - center
            val k = if (v.perspective) dist / max(dist * 0.1, dist + d.dot(fwd)) else 1.0
            return Vec2(w / 2 + v.panX + d.dot(right) * k * scale, h / 2 + v.panY - d.dot(up) * k * scale)
        }
    }

    /** [onlyObjects] khác null thì chỉ dựng các đối tượng đó, dùng cho hình chiếu cạnh ảnh. */
    fun render(
        project: Project, frameId: String?, view: SceneView, w: Double, h: Double, measure: TextWidth,
        layers: Layers = Layers(), selected: Set<String> = emptySet(), onlyObjects: Set<String>? = null, onlyEdges: Set<String>? = null,
        textSize: Double = 12.0, highlightPhoto: String? = null,
    ): SceneResult {
        fun visible(obj: String?) = obj == null || obj !in layers.hiddenObjects
        val filtered = onlyObjects != null || onlyEdges != null
        fun wanted(id: String, obj: String?) = !filtered || obj in onlyObjects.orEmpty() || id in onlyEdges.orEmpty()
        val edges = project.edges.filter { project.frameOf(it) == frameId && visible(it.objectId) && wanted(it.id, it.objectId) }
        val faces = project.faces.filter { project.frameOf(it) == frameId && visible(it.objectId) && wanted(it.id, it.objectId) }
        val ids = edges.flatMap { listOf(it.a, it.b) }.toSet() + faces.flatMap { it.loop }
        val pts = project.points.filter { it.frameId == frameId && (it.id in ids || !filtered) }
        if (pts.isEmpty()) return SceneResult(emptyList(), 0)
        val lo = Vec3(pts.minOf { it.pos.x }, pts.minOf { it.pos.y }, pts.minOf { it.pos.z })
        val hi = Vec3(pts.maxOf { it.pos.x }, pts.maxOf { it.pos.y }, pts.maxOf { it.pos.z })
        val pr = Projector(view, (lo + hi) * 0.5, max(0.25, (hi - lo).length / 2), w, h)
        val out = mutableListOf<Prim>()
        if (layers.faces) faces.sortedByDescending { f -> f.loop.sumOf { pr.depth(project.point(it)!!.pos) } / f.loop.size }.forEach { f ->
            out += Prim.Poly(f.loop.map { pr.map(project.point(it)!!.pos) }, f.openings.map { o -> o.map(pr::map) }, if (f.id in selected) Ink.FACE_SELECT else Ink.FACE, f.id)
        }
        for (f in faces) for (o in f.openings) for (i in o.indices) out += Prim.Line(pr.map(o[i]), pr.map(o[(i + 1) % o.size]), Ink.EDGE, textSize * 0.08, dashed = true)
        val u = textSize / 12
        fun warned(e: MEdge) = project.edgeWarnings(e).isNotEmpty()
        for (e in edges) {
            val s = project.segment(e)
            val sel = e.id in selected || (e.objectId != null && e.objectId in selected)
            out += Prim.Line(pr.map(s.a), pr.map(s.b), if (sel) Ink.SELECT else if (warned(e)) Ink.WARN else Ink.EDGE, (if (sel) 3.5 else 1.8) * u, tag = e.id)
        }
        if (layers.points) for (p in pts) out += Prim.Dot(pr.map(p.pos), (if (p.id in selected) 5.0 else 3.0) * u, if (p.id in selected) Ink.SELECT else Ink.POINT, p.id)
        if (layers.cameras) for (ph in project.photos.filter { it.frameId == frameId && it.camera != null && (!filtered || it.id == highlightPhoto) }) {
            val c = pr.map(ph.camera!!.pose.t)
            if (c.x !in -w..2 * w || c.y !in -h..2 * h) continue
            val col = if (highlightPhoto == null || ph.id == highlightPhoto) Ink.CAMERA else 0xFF9E9E9E.toInt()
            out += Prim.Line(c, pr.map(ph.camera.pose.t + ph.camera.forward * (pr.radius * 0.3)), col, 1.6 * u, arrows = true, tipOnly = true, tag = ph.id)
            out += Prim.Dot(c, 4.5 * u, col, ph.id)
            out += Prim.Label(c + Vec2(0.0, 12 * u), ph.code, textSize * 0.8, Ink.WHITE, col, measure(ph.code, textSize * 0.8) + 6 * u, textSize * 1.2, ph.id)
        }
        var dropped = 0
        if (layers.labels) {
            val placer = LabelPlacer(measure, w, h)
            val mid = Vec2(w / 2 + view.panX, h / 2 + view.panY)
            for (e in edges.sortedByDescending { (if (it.id in selected) 1e6 else 0.0) + project.segment(it).length3d }) {
                val s = project.segment(e)
                val a = pr.map(s.a); val b = pr.map(s.b)
                val m = (a + b) * 0.5
                val text = "${e.id} ${if (e.kind == DimKind.LENGTH) "" else e.kind.short + " "}${Fmt.length(project.value(e), project.unit)}"
                if ((b - a).length < textSize && e.id !in selected) { dropped++; continue }
                val nrm = (b - a).let { if (it.length < 1) Vec2(0.0, -1.0) else Vec2(-it.y, it.x) * (1 / it.length) }
                val n = if ((m + nrm - mid).length < (m - mid).length) nrm * -1.0 else nrm
                val half = abs(n.x) * measure(text, textSize) / 2 + textSize * 1.1
                val t = (b - a) * 0.25
                val placed = placer.place(text, textSize, listOf(m + n * half, m + t + n * half, m - t + n * half, m - n * half, m + n * (half * 2)), e.id in selected)
                if (placed == null) { dropped++; continue }
                val warn = warned(e)
                out += Prim.Label(placed.first, text, textSize, if (e.id in selected) Ink.SELECT else if (warn) Ink.WARN else Ink.DIM_DARK, Ink.PAPER, placed.second.x, placed.second.y, e.id)
            }
            for (p in pts) {
                val c = pr.map(p.pos)
                placer.place(p.name, textSize, listOf(c + Vec2(textSize, -textSize), c + Vec2(-textSize, -textSize), c + Vec2(textSize, textSize), c + Vec2(-textSize, textSize)), p.id in selected)
                    ?.let { out += Prim.Label(it.first, p.name, textSize, Ink.POINT, 0x00FFFFFF, it.second.x, it.second.y, p.id) }
            }
        }
        return SceneResult(out, dropped)
    }

    /** Đối tượng gần điểm chạm nhất: đỉnh và nhãn trước, rồi cạnh, rồi mặt. */
    fun pick(prims: List<Prim>, at: Vec2, slop: Double): String? {
        fun seg(l: Prim.Line): Double {
            val d = l.b - l.a
            val t = if (d.length < EPS) 0.0 else (((at - l.a).x * d.x + (at - l.a).y * d.y) / (d.length * d.length)).coerceIn(0.0, 1.0)
            return (at - (l.a + d * t)).length
        }
        prims.filterIsInstance<Prim.Label>().lastOrNull { it.tag != null && it.bg != 0x00FFFFFF && abs(at.x - it.c.x) * 2 <= it.w && abs(at.y - it.c.y) * 2 <= it.h }?.let { return it.tag }
        prims.filterIsInstance<Prim.Dot>().filter { it.tag != null }.minByOrNull { (it.c - at).length }?.takeIf { (it.c - at).length <= slop * 0.7 }?.let { return it.tag }
        prims.filterIsInstance<Prim.Line>().filter { it.tag != null }.minByOrNull(::seg)?.takeIf { seg(it) <= slop }?.let { return it.tag }
        return prims.filterIsInstance<Prim.Poly>().lastOrNull { Geo.inside(at, it.pts) && it.holes.none { h -> Geo.inside(at, h) } }?.tag
    }
}
