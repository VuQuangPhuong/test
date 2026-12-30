package vn.donha3d.core

import kotlinx.serialization.Serializable

@Serializable
enum class PointSource(val text: String) {
    AR("Đo AR"),
    CONSTRAINED("Chiếu theo ràng buộc"),
    MANUAL("Nhập tay"),
    SIMULATED("DỮ LIỆU GIẢ LẬP"),
}

@Serializable
enum class Surface(val text: String) { PLANE("Mặt phẳng"), DEPTH("Độ sâu"), FEATURE("Điểm đặc trưng"), NONE("Không có bề mặt") }

@Serializable
enum class AimMode(val text: String, val hint: String) {
    FREE("Tự do 3D", "Lấy đúng bề mặt dưới tâm ngắm"),
    VERTICAL("Phương đứng", "Giữ điểm mới thẳng đứng trên điểm cuối"),
    HORIZONTAL("Phương ngang", "Giữ điểm mới cùng cao độ với điểm cuối"),
    PLANE("Bám mặt phẳng", "Giữ điểm mới trên mặt phẳng đã khóa"),
}

@Serializable
enum class QualityLevel(val text: String) { STABLE("Ổn định"), CHECK("Cần kiểm tra"), UNAVAILABLE("Chưa thể đo") }

@Serializable
data class PointQuality(
    val level: QualityLevel,
    val reasons: List<String> = emptyList(),
    val distance: Double? = null,
    /** Độ tản của các mẫu khi giữ tâm, mét. Chỉ nói lên độ ổn định, không phải sai số. */
    val spread: Double? = null,
    val samples: Int = 0,
)

@Serializable
data class MPoint(
    val id: String,
    val name: String,
    val frameId: String,
    val pos: Vec3,
    val source: PointSource,
    val surface: Surface = Surface.NONE,
    val mode: AimMode = AimMode.FREE,
    /** Vị trí bề mặt đọc được trước khi áp ràng buộc, nếu có. */
    val rawPos: Vec3? = null,
    val quality: PointQuality? = null,
    val createdAt: Long = 0,
    val note: String = "",
    val revision: Int = 1,
)

/** Cách hiểu kích thước của một cạnh. Chiều cao và chiều rộng lấy theo phương, không lấy cạnh huyền. */
@Serializable
enum class DimKind(val text: String, val short: String) {
    LENGTH("Chiều dài", "Dài"),
    HEIGHT("Chiều cao", "Cao"),
    WIDTH("Chiều rộng", "Rộng"),
    CLEAR_WIDTH("Rộng thông thủy", "Rộng TT"),
    CLEAR_HEIGHT("Cao thông thủy", "Cao TT"),
    OUTER_WIDTH("Rộng phủ bì", "Rộng PB"),
    POST_HEIGHT("Chiều cao trụ", "Cao trụ"),
    ;

    val vertical get() = this == HEIGHT || this == CLEAR_HEIGHT || this == POST_HEIGHT
    val horizontal get() = this == WIDTH || this == CLEAR_WIDTH || this == OUTER_WIDTH
    fun value(s: Segment) = when {
        vertical -> s.height
        horizontal -> s.lengthHorizontal
        else -> s.length3d
    }
}

@Serializable
enum class CheckKind(val text: String) { TAPE("Thước thép"), LASER("Máy laser"), REPEAT_AR("Đo lặp bằng AR") }

@Serializable
data class CheckMeasure(val kind: CheckKind, val value: Double, val at: Long, val note: String = "")

@Serializable
data class MEdge(
    val id: String,
    val a: String,
    val b: String,
    val kind: DimKind = DimKind.LENGTH,
    val objectId: String? = null,
    val note: String = "",
    val flagged: Boolean = false,
    val checks: List<CheckMeasure> = emptyList(),
)

@Serializable
data class Chain(val id: String, val points: List<String>)

@Serializable
data class MFace(
    val id: String,
    val name: String,
    val loop: List<String>,
    val openings: List<List<Vec3>> = emptyList(),
    val objectId: String? = null,
    val note: String = "",
)

@Serializable
enum class ObjType(val text: String, val prefix: String) {
    COLUMN("Cột", "C"), WALL("Tường", "T"), GATE("Cổng", "CG"), FLOOR("Nền", "N"),
    CEILING("Trần", "TR"), DOOR("Cửa", "CU"), OTHER("Khác", "K"),
}

@Serializable
data class MObject(val id: String, val code: String, val type: ObjType, val name: String = "", val zone: String = "", val note: String = "") {
    val title get() = "${type.text} $code" + if (name.isBlank()) "" else " · $name"
}

/** Một hệ tọa độ liền mạch. Khác phiên AR mà chưa ghép được thì là khung riêng, không trộn tọa độ. */
@Serializable
data class SpaceFrame(val id: String, val name: String, val aligned: Boolean, val createdAt: Long = 0)

@Serializable
data class ClosureCheck(val pointId: String, val pointName: String, val delta: Vec3, val at: Long)

@Serializable
data class HistoryEntry(val at: Long, val text: String)

@Serializable
data class Project(
    val id: String,
    val name: String,
    val createdAt: Long,
    val updatedAt: Long = createdAt,
    val surveyor: String = "",
    val note: String = "",
    val device: String = "",
    val unit: LengthUnit = LengthUnit.M,
    val simulated: Boolean = false,
    val frames: List<SpaceFrame> = emptyList(),
    val points: List<MPoint> = emptyList(),
    val edges: List<MEdge> = emptyList(),
    val chains: List<Chain> = emptyList(),
    val faces: List<MFace> = emptyList(),
    val objects: List<MObject> = emptyList(),
    val photos: List<Photo> = emptyList(),
    val closures: List<ClosureCheck> = emptyList(),
    val history: List<HistoryEntry> = emptyList(),
    val coverPhotoId: String? = null,
    /** Cạnh chuẩn chọn làm hướng X. Chỉ đổi cách trình bày tọa độ, không đổi số liệu gốc. */
    val xAxisEdgeId: String? = null,
    val version: Int = 0,
    val counters: Map<String, Int> = emptyMap(),
    val schema: Int = 1,
) {
    private val pointMap by lazy { points.associateBy { it.id } }
    private val objectMap by lazy { objects.associateBy { it.id } }
    fun point(id: String?) = id?.let { pointMap[it] }
    fun edge(id: String?) = edges.firstOrNull { it.id == id }
    fun face(id: String?) = faces.firstOrNull { it.id == id }
    fun obj(id: String?) = id?.let { objectMap[it] }
    fun photo(id: String?) = photos.firstOrNull { it.id == id }
    fun edgeBetween(a: String, b: String) = edges.firstOrNull { (it.a == a && it.b == b) || (it.a == b && it.b == a) }

    fun segment(e: MEdge) = Segment(point(e.a)!!.pos, point(e.b)!!.pos)
    fun value(e: MEdge) = e.kind.value(segment(e))
    fun edgeName(e: MEdge) = point(e.a)!!.name + point(e.b)!!.name
    fun frameOf(e: MEdge) = point(e.a)!!.frameId
    fun frameOf(f: MFace) = point(f.loop.first())!!.frameId
    fun faceReport(f: MFace) = FaceMath.analyze(f.loop.map { point(it)!!.pos }, f.openings)

    /** Nhãn đầy đủ, ví dụ "Cột C01 · Cao 3,00 m". */
    fun label(e: MEdge, value: Double = value(e)): String {
        val head = obj(e.objectId)?.let { "${it.type.text} ${it.code}" } ?: edgeName(e)
        return "$head · ${e.kind.short} ${Fmt.length(value, unit)}"
    }

    /** Tổng các cạnh duy nhất. Cạnh dùng chung giữa nhiều mặt chỉ tính một lần. */
    fun totalUniqueLength(frameId: String? = null) =
        edges.filter { frameId == null || frameOf(it) == frameId }.sumOf { segment(it).length3d }

    fun edgeSource(e: MEdge): PointSource {
        val s = setOf(point(e.a)!!.source, point(e.b)!!.source)
        return listOf(PointSource.SIMULATED, PointSource.MANUAL, PointSource.CONSTRAINED).firstOrNull { it in s } ?: PointSource.AR
    }

    /** Lý do cần kiểm tra lại, rỗng nếu không có. */
    fun edgeWarnings(e: MEdge): List<String> = buildList {
        if (e.flagged) add("Người đo đánh dấu cần đo lại")
        for (p in listOf(point(e.a)!!, point(e.b)!!)) p.quality?.takeIf { it.level != QualityLevel.STABLE }
            ?.let { q -> add("Điểm ${p.name}: ${q.reasons.joinToString("; ").ifEmpty { q.level.text }}") }
        val s = segment(e)
        if (s.length3d < 1e-6) add("Hai đầu trùng nhau, chiều dài bằng 0")
        if (e.kind.vertical && s.lengthHorizontal > s.height * 0.05) {
            add("Hai đầu lệch ngang ${Fmt.length(s.lengthHorizontal, unit)}, số cao là chênh cao độ")
        }
        if (e.kind.horizontal && s.height > s.lengthHorizontal * 0.05) {
            add("Hai đầu chênh cao ${Fmt.length(s.height, unit)}, số rộng là khoảng cách ngang")
        }
    }

    fun faceWarnings(f: MFace): List<String> = faceReport(f).let { r ->
        buildList {
            r.issues.forEach { add(it.text) }
            // Luôn nêu con số lệch, không tự kết luận đạt hay không đạt.
            if (r.maxDeviation >= 0.005) add("Đỉnh lệch khỏi mặt phẳng trung bình tới ${Fmt.length(r.maxDeviation, unit)}, diện tích tính trên mặt phẳng này")
        }
    }

    /** Tọa độ trình bày: gốc tại điểm đầu tiên, hướng X theo cạnh chuẩn nếu cạnh đó nằm trong cùng khung. */
    fun displayPos(p: MPoint): Vec3 {
        val e = edge(xAxisEdgeId)?.takeIf { frameOf(it) == p.frameId } ?: return p.pos
        val d = segment(e).delta
        if (d.horizontal < EPS) return p.pos
        return Quat.about(Vec3.UP, -kotlin.math.atan2(d.y, d.x)).rotate(p.pos)
    }
}
