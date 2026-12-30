package vn.donha3d.core

/** Trạng thái nét đo: điểm đang nối và chuỗi đang nối. */
data class Pen(val tail: String? = null, val chainId: String? = null)

data class Impact(val edges: List<MEdge>, val faces: List<MFace>)

class EditException(message: String) : Exception(message)

private data class Snapshot(val project: Project, val pen: Pen)

/**
 * Mọi thay đổi dữ liệu đo đi qua đây. Project là bất biến nên hoàn tác chỉ là quay về bản trước.
 * Ảnh và lịch sử không bị hoàn tác cùng số đo.
 */
class Editor(initial: Project, private val now: () -> Long = System::currentTimeMillis, private val onChange: (Project) -> Unit = {}) {
    var project = initial
        private set
    var pen = Pen()
        private set
    private val undo = ArrayDeque<Snapshot>()
    private val redo = ArrayDeque<Snapshot>()
    val canUndo get() = undo.isNotEmpty()
    val canRedo get() = redo.isNotEmpty()

    private fun commit(text: String?, next: Project, nextPen: Pen = pen, undoable: Boolean = true) {
        if (undoable) {
            undo.addLast(Snapshot(project, pen))
            if (undo.size > 200) undo.removeFirst()
            redo.clear()
        }
        val t = now()
        project = next.copy(updatedAt = t, history = if (text == null) next.history else next.history + HistoryEntry(t, text))
        pen = nextPen
        onChange(project)
    }

    private fun restore(s: Snapshot, text: String) {
        val cur = project
        // Bộ đếm mã không lùi lại, để một mã đã nằm trong ảnh không bị cấp lần hai cho đối tượng khác.
        val merged = s.project.copy(
            photos = cur.photos, history = cur.history, version = cur.version, coverPhotoId = cur.coverPhotoId,
            name = cur.name, surveyor = cur.surveyor, note = cur.note, unit = cur.unit,
            closures = cur.closures, counters = cur.counters, frames = cur.frames,
        )
        commit(text, merged, s.pen, undoable = false)
    }

    fun undo() {
        val s = undo.removeLastOrNull() ?: return
        redo.addLast(Snapshot(project, pen))
        restore(s, "Hoàn tác")
    }

    fun redo() {
        val s = redo.removeLastOrNull() ?: return
        undo.addLast(Snapshot(project, pen))
        restore(s, "Làm lại")
    }

    private fun Project.next(key: String): Pair<Project, Int> {
        val n = (counters[key] ?: 0) + 1
        return copy(counters = counters + (key to n)) to n
    }

    // ---- Khung tọa độ -------------------------------------------------------

    fun addFrame(): SpaceFrame {
        val (p, n) = project.next("frame")
        val f = SpaceFrame("K$n", if (n == 1) "Khu vực 1" else "Khu vực $n (chưa căn chỉnh)", n == 1, now())
        commit("Mở ${f.name}", p.copy(frames = p.frames + f), Pen(), undoable = false)
        return f
    }

    // ---- Đặt điểm và nối nét ------------------------------------------------

    fun placePoint(
        frameId: String, pos: Vec3, source: PointSource, surface: Surface = Surface.NONE, mode: AimMode = AimMode.FREE,
        rawPos: Vec3? = null, quality: PointQuality? = null, objectId: String? = null, kind: DimKind = DimKind.LENGTH,
    ): MPoint {
        if (!pos.isFinite) throw EditException("Vị trí không hợp lệ")
        val tail = project.point(pen.tail)?.takeIf { it.frameId == frameId }
        if (tail != null && (tail.pos - pos).length < 0.001) throw EditException("Điểm mới trùng điểm cuối")
        val (p1, n) = project.next("point")
        val pt = MPoint("P$n", pointName(n), frameId, pos, source, surface, mode, rawPos, quality, now())
        val withPoint = p1.copy(points = p1.points + pt)
        if (tail == null) {
            val (p2, c) = withPoint.next("chain")
            commit("Đặt điểm đầu ${pt.name}", p2.copy(chains = p2.chains + Chain("N$c", listOf(pt.id))), Pen(pt.id, "N$c"))
        } else {
            val (p, chainId) = withPoint.link(tail.id, pt.id, objectId, kind)
            commit("Đặt điểm ${pt.name}, nối từ ${tail.name}", p, Pen(pt.id, chainId))
        }
        return pt
    }

    /** Chọn lại đỉnh cũ: dùng chung đỉnh, không tạo điểm mới. */
    fun snapTo(pointId: String, objectId: String? = null, kind: DimKind = DimKind.LENGTH) {
        val target = project.point(pointId) ?: throw EditException("Không còn điểm này")
        val tail = project.point(pen.tail)
        if (tail == null) return continueFrom(pointId)
        if (tail.id == target.id) throw EditException("Đang đứng ở chính điểm ${target.name}")
        if (tail.frameId != target.frameId) throw EditException("Hai điểm thuộc hai khu vực chưa căn chỉnh, không thể nối")
        if (project.edgeBetween(tail.id, target.id) != null) return continueFrom(pointId)
        val (p, chainId) = project.link(tail.id, target.id, objectId, kind)
        commit("Nối ${tail.name} với ${target.name}", p, Pen(target.id, chainId))
    }

    private fun Project.link(a: String, b: String, objectId: String?, kind: DimKind): Pair<Project, String> {
        val (p1, e) = next("edge")
        val p2 = p1.copy(edges = p1.edges + MEdge("D$e", a, b, kind, objectId))
        val chain = p2.chains.firstOrNull { it.id == pen.chainId && it.points.last() == a }
        if (chain != null) {
            return p2.copy(chains = p2.chains.map { if (it.id == chain.id) it.copy(points = it.points + b) else it }) to chain.id
        }
        val (p3, c) = p2.next("chain") // rẽ nhánh
        return p3.copy(chains = p3.chains + Chain("N$c", listOf(a, b))) to "N$c"
    }

    fun breakLine() { pen = Pen() }

    fun continueFrom(pointId: String) {
        project.point(pointId) ?: throw EditException("Không còn điểm này")
        pen = Pen(pointId, project.chains.lastOrNull { it.points.last() == pointId }?.id)
    }

    // ---- Khép mặt -----------------------------------------------------------

    /** Đường bao dự kiến từ [startId] tới điểm cuối, để người dùng xem trước khi xác nhận. */
    fun previewLoop(startId: String): List<String> {
        val tail = pen.tail ?: throw EditException("Chưa có nét đang đo")
        if (startId == tail) throw EditException("Hãy chọn đỉnh đầu khác điểm cuối")
        val chain = project.chains.firstOrNull { it.id == pen.chainId }?.points.orEmpty()
        val end = chain.lastIndexOf(tail)
        val start = if (end > 0) chain.subList(0, end).lastIndexOf(startId) else -1
        val loop = if (start >= 0) chain.subList(start, end + 1) else shortestPath(startId, tail)
            ?: throw EditException("Điểm này không nối liền với nét đang đo")
        if (loop.distinct().size < 3) throw EditException("Cần ít nhất 3 đỉnh để khép mặt")
        if (loop.distinct().size != loop.size) throw EditException("Đường bao đi qua một đỉnh hai lần, hãy chọn đỉnh đầu khác")
        return loop
    }

    private fun shortestPath(from: String, to: String): List<String>? {
        val prev = mutableMapOf(from to from)
        val q = ArrayDeque(listOf(from))
        while (q.isNotEmpty()) {
            val c = q.removeFirst()
            if (c == to) return generateSequence(to) { if (it == from) null else prev[it] }.toList().reversed()
            for (e in project.edges) {
                val n = if (e.a == c) e.b else if (e.b == c) e.a else continue
                if (n !in prev) { prev[n] = c; q.addLast(n) }
            }
        }
        return null
    }

    fun closeFace(startId: String, objectId: String? = null): MFace {
        val loop = previewLoop(startId)
        if (project.faces.any { it.loop.toSet() == loop.toSet() }) throw EditException("Mặt này đã có")
        val rep = FaceMath.analyze(loop.map { project.point(it)!!.pos })
        if (!rep.valid) throw EditException(rep.issues.joinToString(". ") { it.text })
        var p = project
        var chainId = pen.chainId
        if (p.edgeBetween(loop.last(), startId) == null) p.link(loop.last(), startId, objectId, DimKind.LENGTH).let { p = it.first; chainId = it.second }
        val (p2, n) = p.next("face")
        val face = MFace("M$n", loop.joinToString("") { p2.point(it)!!.name }, loop, objectId = objectId)
        commit("Khép mặt ${face.name}", p2.copy(faces = p2.faces + face), Pen(startId, chainId))
        return face
    }

    fun setOpenings(faceId: String, openings: List<List<Vec3>>) = update("Sửa ô cửa") { p ->
        p.copy(faces = p.faces.map { if (it.id == faceId) it.copy(openings = openings) else it })
    }

    // ---- Sửa ----------------------------------------------------------------

    fun impactOf(pointId: String) = Impact(
        project.edges.filter { it.a == pointId || it.b == pointId },
        project.faces.filter { pointId in it.loop },
    )

    fun movePoint(pointId: String, pos: Vec3, source: PointSource, surface: Surface = Surface.NONE, quality: PointQuality? = null, why: String = "Dịch điểm") {
        val old = project.point(pointId) ?: throw EditException("Không còn điểm này")
        if (!pos.isFinite) throw EditException("Vị trí không hợp lệ")
        fun s(v: Vec3) = "(${Fmt.number(v.x, 3)}; ${Fmt.number(v.y, 3)}; ${Fmt.number(v.z, 3)})"
        commit(
            "$why ${old.name}: ${s(old.pos)} → ${s(pos)}",
            project.copy(points = project.points.map {
                if (it.id == pointId) it.copy(pos = pos, source = source, surface = surface, quality = quality, rawPos = null, revision = it.revision + 1) else it
            }),
        )
    }

    fun deletePoint(id: String) {
        val pt = project.point(id) ?: return
        val hit = impactOf(id)
        val gone = hit.edges.map { it.id }.toSet()
        commit(
            "Xóa điểm ${pt.name}, ${hit.edges.size} đoạn, ${hit.faces.size} mặt",
            project.copy(
                points = project.points.filter { it.id != id },
                edges = project.edges.filter { it.id !in gone },
                faces = project.faces.filter { id !in it.loop },
                chains = project.chains.flatMap { split(it) { a, b -> a != id && b != id } }.filter { id !in it.points },
                xAxisEdgeId = project.xAxisEdgeId?.takeIf { it !in gone },
            ),
            if (pen.tail == id) Pen() else pen.copy(chainId = null),
        )
    }

    fun deleteEdge(id: String) {
        val e = project.edge(id) ?: return
        fun uses(f: MFace) = f.loop.indices.any { i -> setOf(f.loop[i], f.loop[(i + 1) % f.loop.size]) == setOf(e.a, e.b) }
        val name = project.edgeName(e)
        commit(
            "Xóa đoạn $name",
            project.copy(
                edges = project.edges.filter { it.id != id },
                faces = project.faces.filterNot(::uses),
                chains = project.chains.flatMap { split(it) { a, b -> setOf(a, b) != setOf(e.a, e.b) } },
                xAxisEdgeId = project.xAxisEdgeId?.takeIf { it != id },
            ),
            pen.copy(chainId = null),
        )
    }

    private fun split(c: Chain, keep: (String, String) -> Boolean): List<Chain> {
        val parts = mutableListOf(mutableListOf(c.points.first()))
        for ((a, b) in c.points.zipWithNext()) if (keep(a, b)) parts.last() += b else parts += mutableListOf(b)
        return parts.mapIndexed { i, p -> Chain(if (i == 0) c.id else "${c.id}.$i", p) }
    }

    fun deleteFace(id: String) = update("Xóa mặt ${project.face(id)?.name}") { p -> p.copy(faces = p.faces.filter { it.id != id }) }

    fun renamePoint(id: String, name: String) {
        val n = name.trim()
        if (n.isEmpty()) throw EditException("Tên không được để trống")
        if (project.points.any { it.id != id && it.name == n }) throw EditException("Đã có điểm tên $n")
        update("Đổi tên ${project.point(id)?.name} thành $n") { p -> p.copy(points = p.points.map { if (it.id == id) it.copy(name = n) else it }) }
    }

    fun updateEdge(id: String, text: String, f: (MEdge) -> MEdge) = update(text) { p -> p.copy(edges = p.edges.map { if (it.id == id) f(it) else it }) }

    fun updateFace(id: String, text: String, f: (MFace) -> MFace) = update(text) { p -> p.copy(faces = p.faces.map { if (it.id == id) f(it) else it }) }

    fun addObject(type: ObjType, name: String = "", zone: String = ""): MObject {
        val (p, n) = project.next("obj-${type.prefix}")
        val o = MObject("O-${type.prefix}$n", type.prefix + n.toString().padStart(2, '0'), type, name.trim(), zone.trim())
        commit("Thêm ${o.title}", p.copy(objects = p.objects + o))
        return o
    }

    fun updateObject(o: MObject) = update("Sửa ${o.title}") { p -> p.copy(objects = p.objects.map { if (it.id == o.id) o else it }) }

    fun deleteObject(id: String) = update("Bỏ nhóm ${project.obj(id)?.title}, giữ nguyên số đo") { p ->
        p.copy(
            objects = p.objects.filter { it.id != id },
            edges = p.edges.map { if (it.objectId == id) it.copy(objectId = null) else it },
            faces = p.faces.map { if (it.objectId == id) it.copy(objectId = null) else it },
        )
    }

    private fun update(text: String, f: (Project) -> Project) = commit(text, f(project))

    // ---- Ngoài phạm vi hoàn tác ---------------------------------------------

    fun addClosure(pointId: String, measured: Vec3): ClosureCheck {
        val p = project.point(pointId) ?: throw EditException("Không còn điểm này")
        val c = ClosureCheck(p.id, p.name, measured - p.pos, now())
        commit("Kiểm tra lại mốc ${p.name}: lệch ${Fmt.number(c.delta.length, 3)} m, không đổi hình học", project.copy(closures = project.closures + c), undoable = false)
        return c
    }

    fun nextPhotoCode(): String = "A" + ((project.counters["photo"] ?: 0) + 1).toString().padStart(3, '0')

    fun addPhoto(photo: Photo) = commit("Chụp ảnh ${photo.code}", project.next("photo").first.let { it.copy(photos = it.photos + photo) }, undoable = false)

    fun updatePhoto(id: String, text: String? = null, f: (Photo) -> Photo) =
        commit(text, project.copy(photos = project.photos.map { if (it.id == id) f(it) else it }), undoable = false)

    fun removePhoto(id: String) = commit(
        "Xóa ảnh ${project.photo(id)?.code}, giữ nguyên số đo",
        project.copy(photos = project.photos.filter { it.id != id }, coverPhotoId = project.coverPhotoId?.takeIf { it != id }),
        undoable = false,
    )

    fun updateInfo(text: String? = null, f: (Project) -> Project) = commit(text, f(project), undoable = false)

    fun finish(): Int {
        val v = project.version + 1
        pen = Pen()
        commit("Hoàn tất phiên bản $v", project.copy(version = v), undoable = false)
        return v
    }

    companion object {
        /** A…Z rồi A1…Z1, A2… */
        fun pointName(n: Int): String = ('A' + (n - 1) % 26) + if (n <= 26) "" else ((n - 1) / 26).toString()
    }
}
