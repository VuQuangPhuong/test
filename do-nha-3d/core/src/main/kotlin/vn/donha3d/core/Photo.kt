package vn.donha3d.core

import kotlinx.serialization.Serializable
import kotlin.math.PI
import kotlin.math.hypot

/**
 * Camera lúc chụp, trong hệ pixel của ảnh đã lưu. Hệ camera theo ARCore: X sang phải, Y lên, nhìn về −Z.
 * [pose] đổi tọa độ camera sang tọa độ công trình.
 */
@Serializable
data class CameraModel(
    val fx: Double, val fy: Double, val cx: Double, val cy: Double,
    val width: Int, val height: Int, val pose: Rigid,
) {
    fun toCamera(p: Vec3) = pose.inverse.apply(p)

    /** Null khi điểm nằm sau hoặc quá sát camera. */
    fun project(p: Vec3): Vec2? {
        val c = toCamera(p)
        if (c.z > -0.05) return null
        return Vec2(cx + fx * c.x / -c.z, cy - fy * c.y / -c.z)
    }

    fun contains(p: Vec2) = p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height
    val right get() = pose.q.rotate(Vec3(1.0, 0.0, 0.0))
    val forward get() = pose.q.rotate(Vec3(0.0, 0.0, -1.0))

    /** Mô hình camera sau khi xoay ảnh [k] lần 90° theo chiều kim đồng hồ. */
    fun rotatedCw(k: Int): CameraModel = when (k.mod(4)) {
        0 -> this
        else -> CameraModel(fy, fx, height - cy, cx, height, width, pose * Rigid(Quat.about(Vec3.UP, PI / 2), Vec3.ZERO)).rotatedCw(k.mod(4) - 1)
    }

    /** Số lần xoay 90° để trọng lực hướng xuống trong ảnh. [fallback] dùng khi ngắm gần thẳng đứng. */
    fun uprightTurns(fallback: Int): Int {
        val up = pose.q.inverse.rotate(Vec3.UP)
        return if (hypot(up.x, up.y) < 0.35) fallback.mod(4) else turnsForUp(up)
    }

    companion object {
        /** Số lần xoay 90° để hướng [up] (trong hệ camera) chỉ lên trên ảnh. */
        fun turnsForUp(up: Vec3): Int = listOf(up.y, -up.x, -up.y, up.x).let { s -> s.indices.maxBy { s[it] } }

        /** Điểm ảnh gốc ứng với điểm ảnh [p] trên ảnh đã xoay [k] lần, [w]×[h] là cỡ ảnh gốc. */
        fun rawPixel(p: Vec2, k: Int, w: Int, h: Int): Vec2 = when (k.mod(4)) {
            0 -> p
            1 -> Vec2(p.y, h - p.x)
            2 -> Vec2(w - p.x, h - p.y)
            else -> Vec2(w - p.y, p.x)
        }
    }
}

object Nv21 {
    /** Xoay ảnh NV21 theo chiều kim đồng hồ [k] lần 90°. Không nén lại nên không mất chất lượng. */
    fun rotateCw(src: ByteArray, w: Int, h: Int, k: Int): ByteArray {
        val turns = k.mod(4)
        if (turns == 0) return src
        val out = ByteArray(src.size)
        val nw = if (turns % 2 == 0) w else h
        val nh = if (turns % 2 == 0) h else w
        fun srcX(x: Int, y: Int, sw: Int) = when (turns) { 1 -> y; 2 -> sw - 1 - x; else -> sw - 1 - y }
        fun srcY(x: Int, y: Int, sh: Int) = when (turns) { 1 -> sh - 1 - x; 2 -> sh - 1 - y; else -> x }
        for (y in 0 until nh) for (x in 0 until nw) out[y * nw + x] = src[srcY(x, y, h) * w + srcX(x, y, w)]
        val base = w * h
        for (y in 0 until nh / 2) for (x in 0 until nw / 2) {
            val s = base + srcY(x, y, h / 2) * w + srcX(x, y, w / 2) * 2
            val d = base + y * nw + x * 2
            out[d] = src[s]; out[d + 1] = src[s + 1]
        }
        return out
    }
}

@Serializable
enum class PhotoScope(val text: String) { CURRENT("Đối tượng đang đo"), MULTI("Nhiều đối tượng"), OVERVIEW("Toàn cảnh") }

@Serializable
enum class EndState(val text: String) {
    INSIDE("trong ảnh"), OUTSIDE("nằm ngoài ảnh"), BEHIND("ở phía sau camera"), OCCLUDED("bị vật khác che"), UNKNOWN_DEPTH("chưa kiểm tra được che khuất"),
    ;

    val drawable get() = this == INSIDE || this == UNKNOWN_DEPTH
}

/** Đỉnh như nhìn thấy trong khung hình lúc chụp. */
@Serializable
data class PhotoPoint(val id: String, val name: String, val pos: Vec3, val measuredPos: Vec3, val state: EndState, val revision: Int)

@Serializable
data class PhotoDim(
    val edgeId: String, val a: String, val b: String, val kind: DimKind,
    /** Giá trị và nhãn tại thời điểm chụp, không đổi khi sửa dự án về sau. */
    val value: Double, val label: String,
    val source: PointSource, val objectId: String? = null, val warned: Boolean = false,
    val addedLater: Boolean = false, val hidden: Boolean = false,
    /** Độ dời nhãn do người dùng kéo, theo tỷ lệ chiều rộng ảnh. */
    val labelShift: Vec2 = Vec2(0.0, 0.0),
)

/** Vùng che, theo tỷ lệ 0..1 của ảnh. */
@Serializable
data class Redaction(val left: Double, val top: Double, val right: Double, val bottom: Double)

@Serializable
data class Photo(
    val id: String, val code: String, val takenAt: Long, val scope: PhotoScope,
    val width: Int, val height: Int,
    val frameId: String? = null, val camera: CameraModel? = null,
    val tracking: String = "",
    val objectIds: List<String> = emptyList(),
    val points: List<PhotoPoint> = emptyList(), val dims: List<PhotoDim> = emptyList(),
    val reference: Boolean = false,
    /** Lý do một số kích thước không vẽ được hoặc ảnh chỉ để tham khảo. */
    val notices: List<String> = emptyList(),
    val note: String = "", val redactions: List<Redaction> = emptyList(),
    val measureVersion: Int = 0, val simulated: Boolean = false,
    /** Người dùng đã xem lại và xác nhận ảnh này được chia sẻ ra ngoài. */
    val shareApproved: Boolean = false,
)

enum class PhotoView(val text: String) { AT_CAPTURE("Lúc chụp"), UPDATED("Đã cập nhật") }

data class ShownDim(val dim: PhotoDim, val label: String, val value: Double, val a: Vec3, val b: Vec3, val changed: Boolean, val warned: Boolean)

object PhotoLinker {
    /** Một điểm nằm sau bề mặt nhìn thấy quá mức này (theo tỷ lệ và tuyệt đối) thì coi là bị che. Ngưỡng kỹ thuật, không phải sai số. */
    fun occluded(pointDistance: Double, depthAtPixel: Double) = depthAtPixel > 0 && depthAtPixel < pointDistance * 0.92 - 0.10

    fun state(camera: CameraModel, p: Vec3, depthAt: ((Vec2) -> Double?)?): EndState {
        val px = camera.project(p) ?: return EndState.BEHIND
        if (!camera.contains(px)) return EndState.OUTSIDE
        val d = depthAt?.invoke(px) ?: return EndState.UNKNOWN_DEPTH
        return if (occluded(-camera.toCamera(p).z, d)) EndState.OCCLUDED else EndState.INSIDE
    }

    /**
     * Gắn các đoạn đã chốt lên ảnh. [seen] là vị trí đỉnh quy về hệ camera của chính khung hình đó
     * (đã tính phần ARCore tự hiệu chỉnh neo). Đoạn nào không đủ hai đầu thì bỏ qua và nêu lý do.
     */
    fun link(
        project: Project, edges: List<MEdge>, camera: CameraModel, seen: Map<String, Vec3> = emptyMap(),
        depthAt: ((Vec2) -> Double?)? = null, addedLater: Boolean = false,
    ): Triple<List<PhotoPoint>, List<PhotoDim>, List<String>> {
        val pts = edges.flatMap { listOf(it.a, it.b) }.distinct().map { id ->
            val p = project.point(id)!!
            val pos = seen[id] ?: p.pos
            PhotoPoint(id, p.name, pos, p.pos, state(camera, pos, depthAt), p.revision)
        }.associateBy { it.id }
        val dims = mutableListOf<PhotoDim>()
        val notices = mutableListOf<String>()
        for (e in edges) {
            val bad = listOf(pts.getValue(e.a), pts.getValue(e.b)).filter { !it.state.drawable }
            if (bad.isEmpty()) {
                dims += PhotoDim(
                    e.id, e.a, e.b, e.kind, project.value(e), project.label(e), project.edgeSource(e), e.objectId,
                    project.edgeWarnings(e).isNotEmpty(), addedLater,
                )
            } else {
                notices += "Đoạn ${project.edgeName(e)}: " + bad.joinToString(", ") { "điểm ${it.name} ${it.state.text}" }
            }
        }
        if (dims.isNotEmpty() && pts.values.any { it.state == EndState.UNKNOWN_DEPTH }) notices += "Chưa kiểm tra được che khuất vì không có dữ liệu độ sâu"
        return Triple(pts.values.toList(), dims, notices)
    }

    fun hint(notices: List<String>): String? = when {
        notices.any { "ngoài ảnh" in it || "phía sau" in it } -> "Lùi lại ở chỗ an toàn hoặc đổi góc để thấy đủ hai đầu đo, rồi chụp thêm."
        notices.any { "bị vật khác che" in it } -> "Đổi góc để đầu đo không bị che, rồi chụp thêm."
        else -> null
    }

    fun shown(project: Project, photo: Photo, view: PhotoView): List<ShownDim> {
        val pts = photo.points.associateBy { it.id }
        return photo.dims.filter { !it.hidden }.mapNotNull { d ->
            val a = pts[d.a] ?: return@mapNotNull null
            val b = pts[d.b] ?: return@mapNotNull null
            if (view == PhotoView.AT_CAPTURE) return@mapNotNull ShownDim(d, d.label, d.value, a.pos, b.pos, false, d.warned)
            val e = project.edge(d.edgeId) ?: return@mapNotNull null
            // Giữ phần hiệu chỉnh của khung hình, cộng thêm độ dời do người dùng sửa.
            fun now(p: PhotoPoint) = p.pos + (project.point(p.id)!!.pos - p.measuredPos)
            val v = project.value(e)
            val moved = project.point(d.a)!!.revision != a.revision || project.point(d.b)!!.revision != b.revision
            ShownDim(d, project.label(e, v), v, now(a), now(b), moved || e.kind != d.kind, project.edgeWarnings(e).isNotEmpty())
        }
    }

    /** Có khác biệt nào giữa số đo lúc chụp và hiện tại không, để hiện nút chuyển hai chế độ. */
    fun hasChanges(project: Project, photo: Photo) = photo.dims.any { d -> project.edge(d.edgeId).let { it == null || project.label(it) != d.label } } ||
        photo.points.any { p -> project.point(p.id).let { it == null || it.revision != p.revision } }
}
