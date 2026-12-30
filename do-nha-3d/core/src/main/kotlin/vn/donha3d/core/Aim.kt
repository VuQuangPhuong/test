package vn.donha3d.core

/** Một lần đọc bề mặt dưới tâm ngắm trong một khung hình. */
data class AimSample(
    val timeNs: Long, val pos: Vec3, val surface: Surface, val distance: Double, val ray: Ray,
    /** Bề mặt quanh tâm chênh độ sâu lớn: tâm đang sát mép cột, góc tường... */
    val nearEdge: Boolean = false,
)

data class AimResult(val pos: Vec3, val raw: Vec3?, val source: PointSource, val surface: Surface, val quality: PointQuality)

/**
 * Theo dõi độ ổn định khi người dùng giữ tâm trên một mục tiêu. Các hằng số ở đây là ngưỡng kỹ thuật
 * để gợi ý thao tác, chưa được kiểm chứng ngoài hiện trường và không phải sai số hay tiêu chí nghiệm thu.
 */
class AimTracker(private val windowNs: Long = 600_000_000, private val minSamples: Int = 8) {
    private val samples = ArrayDeque<AimSample>()

    fun clear() = samples.clear()

    fun add(s: AimSample) {
        // Tâm chuyển sang bề mặt khác thì bắt đầu gom lại từ đầu, không trộn hai mục tiêu.
        samples.lastOrNull()?.let { if ((it.pos - s.pos).length > 0.05 + 0.03 * s.distance) samples.clear() }
        samples.addLast(s)
        while (samples.isNotEmpty() && s.timeNs - samples.first().timeNs > windowNs) samples.removeFirst()
    }

    private fun median(v: List<Double>) = v.sorted().let { if (it.size % 2 == 1) it[it.size / 2] else (it[it.size / 2 - 1] + it[it.size / 2]) / 2 }

    /** Vị trí chốt là trung vị của các mẫu thật vừa đọc. Không có mẫu thì không có kết quả. */
    fun current(depthSupported: Boolean): AimResult? {
        val last = samples.lastOrNull() ?: return null
        val p = Vec3(median(samples.map { it.pos.x }), median(samples.map { it.pos.y }), median(samples.map { it.pos.z }))
        val spread = samples.maxOf { (it.pos - p).length }
        val reasons = buildList {
            if (samples.size < minSamples) add("Giữ yên tâm ngắm thêm một chút")
            else if (spread > 0.01 + 0.01 * last.distance) add("Tâm ngắm đang rung, hãy giữ chắc máy")
            if (last.distance > 5.0) add("Mốc cách ${Fmt.number(last.distance, 1)} m, hãy lại gần dưới 5 m")
            if (last.distance < 0.5) add("Quá gần, hãy lùi ra hơn 0,5 m")
            if (last.nearEdge) add("Tâm sát mép, có thể bắt nhầm nền phía sau, hãy đổi góc nhìn")
            if (last.surface == Surface.FEATURE) add(if (depthSupported) "Chỉ có điểm đặc trưng, hãy di chuyển máy chậm để nhận bề mặt" else "Máy không có Depth, đang dùng điểm đặc trưng")
        }
        return AimResult(p, p, PointSource.AR, last.surface, PointQuality(if (reasons.isEmpty()) QualityLevel.STABLE else QualityLevel.CHECK, reasons, last.distance, spread, samples.size))
    }
}

data class LockedPlane(val point: Vec3, val normal: Vec3)

object Constraints {
    /** Áp ràng buộc và luôn trả về cả điểm gốc để người dùng xem trước. Null khi chưa đủ cơ sở hình học. */
    fun apply(mode: AimMode, hit: AimResult?, ray: Ray, tail: Vec3?, plane: LockedPlane?): AimResult? {
        val raw = hit?.pos
        val pos = when (mode) {
            AimMode.FREE -> return hit
            AimMode.VERTICAL -> tail?.let { Geo.verticalFromRay(it, ray) }
            AimMode.HORIZONTAL -> tail?.let { t -> raw?.let { Vec3(it.x, it.y, t.z) } ?: Geo.rayPlane(ray, t, Vec3.UP) }
            AimMode.PLANE -> plane?.let { Geo.rayPlane(ray, it.point, it.normal) }
        } ?: return null
        val dist = (pos - ray.origin).length
        val reasons = buildList {
            hit?.quality?.reasons?.filterNot { "Mốc cách" in it || "Quá gần" in it }?.let(::addAll)
            if (raw == null) add("Không đọc được bề mặt, vị trí chỉ dựa vào ràng buộc")
            else if ((raw - pos).length > 0.02 + 0.01 * dist) add("Điểm chiếu cách bề mặt đọc được ${Fmt.number((raw - pos).length, 2)} m")
            if (dist > 5.0) add("Mốc cách ${Fmt.number(dist, 1)} m, hãy lại gần dưới 5 m")
        }
        return AimResult(
            pos, raw, PointSource.CONSTRAINED, hit?.surface ?: Surface.NONE,
            PointQuality(if (reasons.isEmpty()) QualityLevel.STABLE else QualityLevel.CHECK, reasons, dist, hit?.quality?.spread, hit?.quality?.samples ?: 0),
        )
    }
}

/**
 * Cụm neo kỹ thuật: mỗi neo ghi vị trí của nó trong hệ công trình lúc tạo. Khi ARCore tự hiệu chỉnh,
 * tọa độ mới được quy đổi qua neo gần nhất. Neo không tạo điểm, đoạn hay chiều dài tuyến.
 */
class AnchorClusters<A>(private val worldPose: (A) -> Rigid?) {
    data class Cluster<A>(val anchor: A, val sitePose: Rigid)

    private val list = mutableListOf<Cluster<A>>()
    val size get() = list.size
    val anchors get() = list.map { it.anchor }

    private fun siteFromWorld(c: Cluster<A>): Rigid? = worldPose(c.anchor)?.let { w -> (c.sitePose * w.inverse).yawOnly(w.t) }

    private fun nearestByWorld(world: Vec3) = list.mapNotNull { c -> worldPose(c.anchor)?.let { c to (it.t - world).length } }.minByOrNull { it.second }

    fun distanceTo(world: Vec3): Double? = nearestByWorld(world)?.second

    /** Thế giới ở đây đã đổi trục sang Z lên, xem [ArAxes]. */
    fun siteFromWorldAt(world: Vec3): Rigid? = nearestByWorld(world)?.first?.let(::siteFromWorld)

    fun worldFromSite(site: Vec3): Vec3? =
        list.filter { worldPose(it.anchor) != null }.minByOrNull { (it.sitePose.t - site).length }?.let(::siteFromWorld)?.inverse?.apply(site)

    /** Neo đầu tiên đặt gốc công trình tại chính nó; neo sau nối vào hệ có sẵn. */
    fun add(anchor: A): Boolean {
        val w = worldPose(anchor) ?: return false
        val site = if (list.isEmpty()) Rigid(w.q, Vec3.ZERO) else (siteFromWorldAt(w.t) ?: return false) * w
        list += Cluster(anchor, site)
        return true
    }

    companion object {
        /** Google khuyến nghị giữ vật trong khoảng 8 m quanh neo. App tạo neo mới sớm hơn. */
        const val SPACING_M = 5.0
        const val MAX_M = 8.0
    }
}
