package vn.donha3d.app

import android.app.Application
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import vn.donha3d.core.EditException
import vn.donha3d.core.Editor
import vn.donha3d.core.Pen
import vn.donha3d.core.Photo
import vn.donha3d.core.PhotoLinker
import vn.donha3d.core.PhotoScope
import vn.donha3d.core.Project
import vn.donha3d.core.SampleProject
import vn.donha3d.core.Vec3
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class DoNhaApp : Application() {
    lateinit var state: AppState
        private set

    override fun onCreate() {
        super.onCreate()
        state = AppState(this, KeystoreMasterKey)
        state.io { File(cacheDir, "chiase").deleteRecursively() } // dọn tệp chia sẻ tạm của lần trước
    }
}

sealed interface Screen {
    data object Projects : Screen
    data object Home : Screen
    data object Measure : Screen
    data class PhotoView(val id: String) : Screen
    data object Export : Screen
    data object About : Screen
}

class AppState(val context: Context, master: MasterKey, root: File = File(context.noBackupFilesDir, "duan")) {
    val store = ProjectStore(root, master)
    private val disk = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val prefs = context.getSharedPreferences("caidat", Context.MODE_PRIVATE)

    val stack = mutableStateListOf<Screen>(Screen.Projects)
    val screen get() = stack.last()
    var projects by mutableStateOf<List<ProjectMeta>>(emptyList())
        private set
    var project by mutableStateOf<Project?>(null)
        private set
    var pen by mutableStateOf(Pen())
        private set
    var message by mutableStateOf<String?>(null)
    var saveError by mutableStateOf<String?>(null)
        private set
    var busy by mutableStateOf<String?>(null)
    var selected by mutableStateOf<String?>(null)
    var homeTab by mutableStateOf(0)
    var locked by mutableStateOf(prefs.getBoolean("khoa", false))
    var lockEnabled by mutableStateOf(prefs.getBoolean("khoa", false))
        private set
    var editor: Editor? = null
        private set
    var engine: ArEngine? = null
        private set

    /** Khung tọa độ của phiên AR đang mở. Null tới khi đặt điểm đầu tiên của phiên. */
    var liveFrame by mutableStateOf<String?>(null)
    private val thumbs = LruCache<String, Bitmap>(40)

    fun setLock(on: Boolean) { lockEnabled = on; prefs.edit().putBoolean("khoa", on).apply() }

    fun go(s: Screen) { stack += s }
    fun back(): Boolean = if (stack.size > 1) { stack.removeAt(stack.lastIndex); true } else false

    fun io(job: () -> Unit) { disk.execute(job) }
    fun <T> io(job: () -> T, done: (Result<T>) -> Unit) = disk.execute { val r = runCatching(job); main.post { done(r) } }

    /** Chờ ghi xong trước khi app chuyển nền. */
    fun flush() { runCatching { disk.submit {}.get(3, TimeUnit.SECONDS) } }

    fun refresh() = io({ store.list() }) { r -> r.onSuccess { projects = it }.onFailure { message = "Không đọc được danh sách dự án: ${it.message}" } }

    // ---- Dự án --------------------------------------------------------------

    @Volatile private var pending: Project? = null

    private fun save(p: Project) {
        pending = p
        disk.execute {
            val latest = pending ?: return@execute // lượt trước đã ghi bản mới nhất
            pending = null
            val r = runCatching { store.save(latest) }
            main.post { saveError = r.exceptionOrNull()?.let { "CHƯA LƯU ĐƯỢC. Kiểm tra bộ nhớ trống trước khi đo tiếp." } }
        }
    }

    fun attach(ed: Editor) {
        editor = ed
        project = ed.project
        pen = ed.pen
        selected = null
    }

    private fun editorFor(p: Project) = Editor(p) { project = it; save(it) }

    fun create(name: String, surveyor: String) {
        val now = System.currentTimeMillis()
        val p = Project(UUID.randomUUID().toString(), name.trim().ifEmpty { "Công trình mới" }, now, surveyor = surveyor.trim(), device = "${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE}")
        attach(editorFor(p))
        save(p)
        homeTab = 0
        go(Screen.Home)
    }

    fun open(id: String) {
        busy = "Đang mở dự án"
        io({ store.load(id) }) { r ->
            busy = null
            r.onSuccess { attach(editorFor(it)); homeTab = 0; go(Screen.Home) }.onFailure { message = "Không mở được dự án: ${it.message}" }
        }
    }

    /** Dự án giả lập để xem thử giao diện và báo cáo khi chưa có máy AR. */
    fun createSample() {
        busy = "Đang tạo dự án mẫu"
        io({
            val id = UUID.randomUUID().toString()
            val ed = SampleProject.build(id, System.currentTimeMillis())
            for ((cam, edges, scope) in SimulatedPhoto.shots(ed.project)) {
                val ph = SampleProject.photo(ed, ed.nextPhotoCode(), cam, edges, scope)
                store.writePhoto(id, ph.id, SimulatedPhoto.jpeg(cam))
                ed.addPhoto(ph)
            }
            ed.updateInfo { it.copy(coverPhotoId = it.photos.first().id) }
            ed.project.also(store::save)
        }) { r ->
            busy = null
            r.onSuccess { refresh() }.onFailure { message = "Không tạo được dự án mẫu: ${it.message}" }
        }
    }

    fun closeProject() {
        engine?.close(); engine = null; liveFrame = null
        editor = null; project = null; pen = Pen(); thumbs.evictAll()
        refresh()
    }

    /** Chạy một thao tác sửa. Lỗi nghiệp vụ hiện thành thông báo, dữ liệu giữ nguyên. */
    fun act(f: Editor.() -> Unit): Boolean {
        val ed = editor ?: return false
        return try {
            ed.f(); true
        } catch (e: EditException) {
            message = e.message; false
        } finally {
            project = ed.project; pen = ed.pen
        }
    }

    fun finish() {
        var v = 0
        if (act { v = finish() }) project?.let { p ->
            io({ store.saveVersion(p) }) { r -> message = if (r.isSuccess) "Đã lưu phiên bản $v. Các đường hở được giữ nguyên." else "Chưa lưu được phiên bản $v" }
        }
    }

    // ---- AR -------------------------------------------------------------------

    fun engine(): ArEngine = engine ?: ArEngine(context).also { engine = it; liveFrame = null }

    fun dropEngine() { engine?.close(); engine = null; liveFrame = null }

    // ---- Ảnh --------------------------------------------------------------------

    fun addCapture(c: Capture, scope: PhotoScope, currentObject: String?, done: (Photo) -> Unit) {
        val p = project ?: return
        val inFrame = p.edges.filter { p.frameOf(it) == liveFrame }
        val edges = when (scope) {
            PhotoScope.CURRENT -> inFrame.filter { it.objectId != null && it.objectId == currentObject }.ifEmpty { inFrame.takeLast(1) }
            else -> inFrame
        }
        val cam = c.camera.takeIf { liveFrame != null }
        val (pts, dims, notices) = if (cam == null) Triple(emptyList(), emptyList(), listOf("Chưa có vị trí tin cậy lúc chụp (${c.tracking})"))
        else PhotoLinker.link(p, edges, cam, c.seen, c.depthAt)
        val id = UUID.randomUUID().toString()
        // "Nhiều đối tượng" và "Toàn cảnh" chỉ báo phần thiếu khi không vẽ được gì, vì đoạn ngoài khung là bình thường.
        val shown = if (scope == PhotoScope.CURRENT || dims.isEmpty()) notices else notices.filterNot { it.startsWith("Đoạn") }
        val ph = Photo(
            id, editor!!.nextPhotoCode(), System.currentTimeMillis(), scope, c.width, c.height, liveFrame.takeIf { cam != null }, cam, c.tracking,
            dims.mapNotNull { it.objectId }.distinct().ifEmpty { listOfNotNull(currentObject) }, pts, dims,
            reference = dims.isEmpty(), notices = shown.ifEmpty { if (dims.isEmpty()) listOf("Chưa có đoạn đo nào để gắn vào ảnh") else emptyList() }, measureVersion = p.history.size,
        )
        // Ghi ảnh gốc xong mới thêm vào dự án, để không có ảnh trỏ tới tệp trống.
        io({ store.writePhoto(p.id, id, c.jpeg) }) { r ->
            r.onSuccess { act { addPhoto(ph) }; done(ph) }.onFailure { message = "Chưa lưu được ảnh, số đo vẫn an toàn. Kiểm tra bộ nhớ trống." }
        }
    }

    fun deletePhoto(id: String) {
        val pid = project?.id ?: return
        act { removePhoto(id) }
        thumbs.remove(id)
        io { store.deletePhoto(pid, id) }
    }

    /** Đọc ảnh trên luồng nền. [maxSide] giới hạn kích thước giải nén. */
    fun decode(projectId: String, photoId: String, maxSide: Int): Bitmap {
        if (maxSide <= 400) thumbs.get(photoId)?.let { return it }
        val b = store.readPhoto(projectId, photoId)
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(b, 0, b.size, o)
        var s = 1
        while (maxOf(o.outWidth, o.outHeight) / (s * 2) >= maxSide) s *= 2
        val bmp = BitmapFactory.decodeByteArray(b, 0, b.size, BitmapFactory.Options().apply { inSampleSize = s }) ?: error("Ảnh hỏng")
        if (maxSide <= 400) thumbs.put(photoId, bmp)
        return bmp
    }

    /** Nhập tay một điểm theo độ dời so với điểm cuối, hoặc tọa độ tuyệt đối nếu bắt đầu nét mới. */
    fun addManual(delta: Vec3, objectId: String?, kind: vn.donha3d.core.DimKind, frame: String?) = act {
        val tail = project.point(pen.tail)
        val f = tail?.frameId ?: frame ?: project.frames.lastOrNull()?.id ?: addFrame().id
        placePoint(f, (tail?.pos ?: Vec3.ZERO) + delta, vn.donha3d.core.PointSource.MANUAL, objectId = objectId, kind = kind)
    }
}
