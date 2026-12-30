package vn.donha3d.core

import kotlinx.serialization.Serializable
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt

/** Điểm hoặc véc-tơ, đơn vị mét. Hệ công trình: Z hướng lên, XY nằm ngang. */
@Serializable
data class Vec3(val x: Double, val y: Double, val z: Double) {
    operator fun plus(o: Vec3) = Vec3(x + o.x, y + o.y, z + o.z)
    operator fun minus(o: Vec3) = Vec3(x - o.x, y - o.y, z - o.z)
    operator fun times(k: Double) = Vec3(x * k, y * k, z * k)
    fun dot(o: Vec3) = x * o.x + y * o.y + z * o.z
    fun cross(o: Vec3) = Vec3(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x)
    val length: Double get() = sqrt(dot(this))
    val horizontal: Double get() = sqrt(x * x + y * y)
    fun normalizedOrNull(): Vec3? = length.let { if (it < EPS || !it.isFinite()) null else this * (1 / it) }
    val isFinite: Boolean get() = x.isFinite() && y.isFinite() && z.isFinite()

    companion object {
        val ZERO = Vec3(0.0, 0.0, 0.0)
        val UP = Vec3(0.0, 0.0, 1.0)
    }
}

@Serializable
data class Vec2(val x: Double, val y: Double) {
    operator fun plus(o: Vec2) = Vec2(x + o.x, y + o.y)
    operator fun minus(o: Vec2) = Vec2(x - o.x, y - o.y)
    operator fun times(k: Double) = Vec2(x * k, y * k)
    fun cross(o: Vec2) = x * o.y - y * o.x
    val length: Double get() = sqrt(x * x + y * y)
}

/** Dung sai số học, chỉ để tránh chia cho 0. Không phải ngưỡng nghiệm thu. */
const val EPS = 1e-9

/** Quaternion đơn vị (x, y, z, w), cùng thứ tự với Pose của ARCore. */
@Serializable
data class Quat(val x: Double, val y: Double, val z: Double, val w: Double) {
    operator fun times(o: Quat) = Quat(
        w * o.x + x * o.w + y * o.z - z * o.y,
        w * o.y - x * o.z + y * o.w + z * o.x,
        w * o.z + x * o.y - y * o.x + z * o.w,
        w * o.w - x * o.x - y * o.y - z * o.z,
    )

    fun rotate(v: Vec3): Vec3 {
        val u = Vec3(x, y, z)
        val t = u.cross(v) * 2.0
        return v + t * w + u.cross(t)
    }

    val inverse: Quat get() = Quat(-x, -y, -z, w)

    companion object {
        val IDENTITY = Quat(0.0, 0.0, 0.0, 1.0)
        fun about(axis: Vec3, angle: Double): Quat {
            val a = axis.normalizedOrNull() ?: return IDENTITY
            val s = sin(angle / 2)
            return Quat(a.x * s, a.y * s, a.z * s, cos(angle / 2))
        }
    }
}

/** Phép dời hình: p' = q·p + t. */
@Serializable
data class Rigid(val q: Quat, val t: Vec3) {
    fun apply(p: Vec3) = q.rotate(p) + t
    operator fun times(o: Rigid) = Rigid(q * o.q, q.rotate(o.t) + t)
    val inverse: Rigid get() = q.inverse.let { Rigid(it, it.rotate(t) * -1.0) }

    /**
     * Giữ lại phần tịnh tiến và phần xoay quanh trục Z. ARCore đã căn trục đứng theo trọng lực,
     * nên phần nghiêng nhỏ của neo không được làm nghiêng hệ trục công trình.
     */
    fun yawOnly(at: Vec3): Rigid {
        val dir = q.rotate(Vec3(1.0, 0.0, 0.0))
        val yaw = Quat.about(Vec3.UP, atan2(dir.y, dir.x))
        return Rigid(yaw, apply(at) - yaw.rotate(at))
    }

    companion object {
        val IDENTITY = Rigid(Quat.IDENTITY, Vec3.ZERO)
    }
}

/** Đổi trục ARCore (Y lên, Z hướng về phía người dùng) sang trục công trình (Z lên): (x, y, z) → (x, −z, y). */
object ArAxes {
    private val Q = Quat.about(Vec3(1.0, 0.0, 0.0), PI / 2)
    fun toSite(p: Vec3) = Vec3(p.x, -p.z, p.y)
    fun fromSite(p: Vec3) = Vec3(p.x, p.z, -p.y)

    /** Đổi cả tư thế: hệ cục bộ của vật (camera, neo) giữ nguyên, chỉ đổi hệ thế giới. */
    fun poseToSite(pose: Rigid) = Rigid(Q * pose.q, toSite(pose.t))
}

data class Ray(val origin: Vec3, val dir: Vec3)

data class Segment(val a: Vec3, val b: Vec3) {
    val delta get() = b - a
    val length3d get() = delta.length
    val lengthHorizontal get() = delta.horizontal
    val dz get() = delta.z
    val height get() = abs(delta.z)

    /** Góc nghiêng so với phương ngang, độ, có dấu. Null nếu hai điểm trùng nhau. */
    val inclinationDeg: Double?
        get() = if (length3d < EPS) null else Math.toDegrees(atan2(dz, lengthHorizontal))
}

object Geo {
    /** Góc tại [v] giữa hai cạnh v→a và v→b, độ. Null nếu có cạnh dài bằng 0. */
    fun angleDeg(a: Vec3, v: Vec3, b: Vec3): Double? {
        val p = (a - v).normalizedOrNull() ?: return null
        val q = (b - v).normalizedOrNull() ?: return null
        return Math.toDegrees(acos(p.dot(q).coerceIn(-1.0, 1.0)))
    }

    fun pathLength(points: List<Vec3>) = points.zipWithNext { a, b -> (b - a).length }.sum()

    /** Điểm trên đường thẳng đứng qua [base] gần tia ngắm nhất. Null khi tia gần song song phương đứng. */
    fun verticalFromRay(base: Vec3, ray: Ray): Vec3? {
        val d = ray.dir.normalizedOrNull() ?: return null
        val h2 = d.x * d.x + d.y * d.y
        if (h2 < 0.03) return null // tia lệch chưa tới ~10° so với phương đứng, giao điểm quá nhạy
        val w = ray.origin - base
        val s = -(w.x * d.x + w.y * d.y) / h2
        if (s <= 0.05) return null
        return Vec3(base.x, base.y, ray.origin.z + s * d.z)
    }

    fun rayPlane(ray: Ray, point: Vec3, normal: Vec3): Vec3? {
        val d = ray.dir.normalizedOrNull() ?: return null
        val n = normal.normalizedOrNull() ?: return null
        val c = d.dot(n)
        if (abs(c) < 0.05) return null // ngắm gần như trượt dọc mặt phẳng
        val s = (point - ray.origin).dot(n) / c
        return if (s <= 0.05) null else ray.origin + d * s
    }

    /** Khoảng cách nhỏ nhất giữa tia ngắm và điểm. */
    fun rayDistance(ray: Ray, p: Vec3): Double {
        val d = ray.dir.normalizedOrNull() ?: return Double.MAX_VALUE
        val w = p - ray.origin
        return (w - d * max(0.0, w.dot(d))).length
    }

    fun segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Boolean {
        fun o(p: Vec2, q: Vec2, r: Vec2): Int = (q - p).cross(r - p).let { if (abs(it) < 1e-10) 0 else if (it > 0) 1 else -1 }
        fun on(p: Vec2, q: Vec2, r: Vec2) =
            r.x in minOf(p.x, q.x) - EPS..maxOf(p.x, q.x) + EPS && r.y in minOf(p.y, q.y) - EPS..maxOf(p.y, q.y) + EPS
        val o1 = o(a, b, c); val o2 = o(a, b, d); val o3 = o(c, d, a); val o4 = o(c, d, b)
        if (o1 != o2 && o3 != o4) return true
        return (o1 == 0 && on(a, b, c)) || (o2 == 0 && on(a, b, d)) || (o3 == 0 && on(c, d, a)) || (o4 == 0 && on(c, d, b))
    }

    fun inside(p: Vec2, poly: List<Vec2>): Boolean {
        var r = false
        var j = poly.lastIndex
        for (i in poly.indices) {
            val a = poly[i]; val b = poly[j]
            if ((a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) r = !r
            j = i
        }
        return r
    }

    fun signedArea(p: List<Vec2>) = p.indices.sumOf { p[it].cross(p[(it + 1) % p.size]) } / 2

    fun selfIntersects(p: List<Vec2>): Boolean {
        val n = p.size
        for (i in 0 until n) for (j in i + 1 until n) {
            if (j == i + 1 || (i == 0 && j == n - 1)) continue
            if (segmentsIntersect(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return true
        }
        return false
    }
}

/** Hệ trục 2D nằm trên mặt phẳng của chính đối tượng. */
data class PlaneFrame(val origin: Vec3, val u: Vec3, val v: Vec3, val normal: Vec3) {
    fun to2d(p: Vec3) = (p - origin).let { Vec2(it.dot(u), it.dot(v)) }
    fun deviation(p: Vec3) = abs((p - origin).dot(normal))
}

enum class FaceIssue(val text: String) {
    TOO_FEW("Cần ít nhất 3 đỉnh khác nhau"),
    DEGENERATE("Các đỉnh thẳng hàng hoặc trùng nhau, không tạo được mặt"),
    SELF_INTERSECT("Đường bao tự cắt nhau"),
    OPENING_OUTSIDE("Ô cửa nằm ngoài đường bao"),
    OPENING_OVERLAP("Các ô cửa chồng lên nhau"),
    OPENING_INVALID("Đường bao ô cửa không hợp lệ"),
}

data class FaceReport(
    val issues: Set<FaceIssue>,
    /** Độ lệch lớn nhất của một đỉnh khỏi mặt phẳng trung bình, mét. */
    val maxDeviation: Double,
    val perimeter: Double,
    val grossArea: Double?,
    val openingArea: Double,
    val frame: PlaneFrame?,
) {
    val netArea get() = grossArea?.minus(openingArea)
    val valid get() = issues.isEmpty() && grossArea != null
}

object FaceMath {
    /** Pháp tuyến Newell, dùng được cho mặt đứng, nghiêng, lồi hoặc lõm. */
    fun frame(loop: List<Vec3>): PlaneFrame? {
        if (loop.size < 3) return null
        val c = loop.fold(Vec3.ZERO) { s, p -> s + p } * (1.0 / loop.size)
        var n = Vec3.ZERO
        for (i in loop.indices) n += (loop[i] - c).cross(loop[(i + 1) % loop.size] - c)
        val scale = loop.maxOf { (it - c).length }
        if (n.length < 1e-6 * scale * scale) return null
        val nn = n.normalizedOrNull() ?: return null
        // Với mặt đứng, trục v trùng phương trọng lực để hình chiếu dễ đọc.
        val up = if (abs(nn.z) > 0.95) Vec3(0.0, 1.0, 0.0) else Vec3.UP
        val u = up.cross(nn).normalizedOrNull() ?: return null
        return PlaneFrame(c, u, nn.cross(u), nn)
    }

    fun analyze(loop: List<Vec3>, openings: List<List<Vec3>> = emptyList()): FaceReport {
        val per = if (loop.size < 2) 0.0 else Geo.pathLength(loop + loop.first())
        if (loop.distinct().size < 3) return FaceReport(setOf(FaceIssue.TOO_FEW), 0.0, per, null, 0.0, null)
        val f = frame(loop) ?: return FaceReport(setOf(FaceIssue.DEGENERATE), 0.0, per, null, 0.0, null)
        val issues = mutableSetOf<FaceIssue>()
        val p = loop.map(f::to2d)
        if (Geo.selfIntersects(p)) issues += FaceIssue.SELF_INTERSECT
        val holes = openings.map { o -> o.map(f::to2d) }
        var open = 0.0
        for (h in holes) {
            if (h.size < 3 || Geo.selfIntersects(h) || abs(Geo.signedArea(h)) < EPS) {
                issues += FaceIssue.OPENING_INVALID
                continue
            }
            open += abs(Geo.signedArea(h))
            // Cho phép ô cửa chạm cạnh tường (cửa đi sát nền), chỉ báo khi có phần thực sự nằm ngoài.
            val c = Vec2(h.sumOf { it.x } / h.size, h.sumOf { it.y } / h.size)
            if (h.any { !Geo.inside(it + (c - it) * 1e-6, p) } || crosses(h, p)) issues += FaceIssue.OPENING_OUTSIDE
        }
        for (i in holes.indices) for (j in i + 1 until holes.size) {
            if (overlap(holes[i], holes[j])) issues += FaceIssue.OPENING_OVERLAP
        }
        return FaceReport(
            issues, (loop + openings.flatten()).maxOf(f::deviation), per,
            if (FaceIssue.SELF_INTERSECT in issues) null else abs(Geo.signedArea(p)), open, f,
        )
    }

    /** Hai cạnh cắt hẳn qua nhau, không tính chạm hoặc trùng mép. */
    private fun crosses(a: List<Vec2>, b: List<Vec2>): Boolean {
        for (i in a.indices) for (j in b.indices) {
            val p = a[i]; val q = a[(i + 1) % a.size]; val r = b[j]; val s = b[(j + 1) % b.size]
            val d1 = (q - p).cross(r - p); val d2 = (q - p).cross(s - p)
            val d3 = (s - r).cross(p - r); val d4 = (s - r).cross(q - r)
            val t = 1e-9
            if (((d1 > t && d2 < -t) || (d1 < -t && d2 > t)) && ((d3 > t && d4 < -t) || (d3 < -t && d4 > t))) return true
        }
        return false
    }

    private fun overlap(a: List<Vec2>, b: List<Vec2>): Boolean {
        fun center(p: List<Vec2>) = Vec2(p.sumOf { it.x } / p.size, p.sumOf { it.y } / p.size)
        val ca = center(a); val cb = center(b)
        return crosses(a, b) || Geo.inside(ca, b) || Geo.inside(cb, a) ||
            a.any { Geo.inside(it + (ca - it) * 1e-6, b) } || b.any { Geo.inside(it + (cb - it) * 1e-6, a) }
    }
}
