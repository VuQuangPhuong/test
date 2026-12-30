package vn.donha3d.app

import android.content.Context
import android.graphics.ImageFormat
import android.graphics.Rect
import android.graphics.YuvImage
import android.media.Image
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import android.os.Handler
import android.os.Looper
import android.view.Surface
import com.google.ar.core.Anchor
import com.google.ar.core.CameraConfig
import com.google.ar.core.CameraConfigFilter
import com.google.ar.core.Config
import com.google.ar.core.Coordinates2d
import com.google.ar.core.DepthPoint
import com.google.ar.core.Frame
import com.google.ar.core.HitResult
import com.google.ar.core.Plane
import com.google.ar.core.Point
import com.google.ar.core.Pose
import com.google.ar.core.Session
import com.google.ar.core.TrackingFailureReason
import com.google.ar.core.TrackingState
import com.google.ar.core.exceptions.CameraNotAvailableException
import com.google.ar.core.exceptions.NotYetAvailableException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import vn.donha3d.core.AimMode
import vn.donha3d.core.AimResult
import vn.donha3d.core.AimSample
import vn.donha3d.core.AimTracker
import vn.donha3d.core.AnchorClusters
import vn.donha3d.core.ArAxes
import vn.donha3d.core.CameraModel
import vn.donha3d.core.Constraints
import vn.donha3d.core.LockedPlane
import vn.donha3d.core.MPoint
import vn.donha3d.core.Nv21
import vn.donha3d.core.Quat
import vn.donha3d.core.QualityLevel
import vn.donha3d.core.Ray
import vn.donha3d.core.Rigid
import vn.donha3d.core.Surface as HitSurface
import vn.donha3d.core.Vec2
import vn.donha3d.core.Vec3
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.abs

/** Trạng thái một khung hình, đã quy về hệ công trình, để giao diện vẽ. */
data class ArUi(
    val tracking: Boolean = false,
    val level: QualityLevel = QualityLevel.UNAVAILABLE,
    val reason: String = "Đang khởi động camera",
    val action: String = "Di chuyển máy chậm, hướng vào nền hoặc vật có chi tiết",
    /** Kết quả tâm ngắm sau khi áp ràng buộc. Null thì không được chốt điểm. */
    val aim: AimResult? = null,
    val aimScreen: Vec2? = null,
    val points: Map<String, Vec2> = emptyMap(),
    val snapId: String? = null,
    /** Mặt phẳng dưới tâm ngắm, để khóa chế độ bám mặt phẳng. */
    val planeUnderAim: LockedPlane? = null,
    val depth: Boolean = false,
    val hasOrigin: Boolean = false,
    /** Vừa tạm dừng rồi mở lại: phải đối chiếu mốc cũ trước khi đo tiếp. */
    val needsRecheck: Boolean = false,
    val width: Int = 0,
    val height: Int = 0,
)

/** Những gì giao diện muốn engine biết ở mỗi khung hình. */
data class AimConfig(
    val points: List<MPoint> = emptyList(), val mode: AimMode = AimMode.FREE, val tail: MPoint? = null,
    val plane: LockedPlane? = null, val snap: Boolean = true, val snapRadiusPx: Float = 60f,
)

data class Capture(
    val jpeg: ByteArray, val width: Int, val height: Int, val camera: CameraModel?, val tracking: String,
    val seen: Map<String, Vec3>, val depthAt: ((Vec2) -> Double?)?,
)

private fun Pose.rigid() = Rigid(Quat(qx().toDouble(), qy().toDouble(), qz().toDouble(), qw().toDouble()), Vec3(tx().toDouble(), ty().toDouble(), tz().toDouble()))
private fun Pose.siteAxes() = ArAxes.poseToSite(rigid())

/**
 * Giữ phiên ARCore. Mọi lời gọi tới khung hình đều ở luồng GL. Không dùng Cloud Anchors, Geospatial
 * hay zoom. Ảnh chỉ được sao chép khi người dùng bấm chụp.
 */
class ArEngine(context: Context) : GLSurfaceView.Renderer {
    private val app = context.applicationContext
    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private val state = MutableStateFlow(ArUi())
    val ui: StateFlow<ArUi> = state
    @Volatile var config = AimConfig()
    @Volatile var displayRotation = Surface.ROTATION_0

    private var session: Session? = null
    private var running = false
    private var depthOn = false
    @Volatile private var live = AnchorClusters<Anchor> { a -> if (a.trackingState == TrackingState.TRACKING) a.pose.siteAxes() else null }
    @Volatile private var recheck = false
    private val tracker = AimTracker()
    private val jobs = ConcurrentLinkedQueue<(Frame) -> Unit>()

    private var texture = 0
    private var program = 0
    private var vw = 0
    private var vh = 0
    private var geometrySent = Triple(-1, 0, 0)
    private var lastStamp = 0L
    private val ndc = floats(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f)
    private val uv = floats(0f, 0f, 0f, 0f, 0f, 0f, 0f, 0f)

    // ---- Vòng đời, gọi từ luồng chính ----------------------------------------

    /** Ném lỗi của ARCore để giao diện giải thích. Quyền camera phải có trước. */
    fun resume() {
        if (running) return
        val s = session ?: Session(app).also { created ->
            configure(created)
            session = created
        }
        s.resume()
        running = true
        geometrySent = Triple(-1, 0, 0)
        if (live.size > 0) recheck = true
        state.value = ArUi(hasOrigin = live.size > 0, needsRecheck = recheck, depth = depthOn)
    }

    fun pause() {
        if (!running) return
        running = false
        jobs.clear()
        tracker.clear()
        session?.pause()
        state.value = state.value.copy(tracking = false, level = QualityLevel.UNAVAILABLE, reason = "Đã tạm dừng", action = "Bấm Đo tiếp để mở lại camera", aim = null, aimScreen = null, points = emptyMap(), snapId = null)
    }

    fun close() {
        pause()
        val s = session ?: return
        session = null
        worker.execute { s.close() }
        worker.shutdown()
    }

    private fun configure(s: Session) {
        val filter = CameraConfigFilter(s).setFacingDirection(CameraConfig.FacingDirection.BACK)
        // Ảnh camera lớn nhất tới Full HD để đường kích thước rõ nét; mặc định của ARCore thường chỉ 640×480.
        s.getSupportedCameraConfigs(filter).filter { it.imageSize.width <= 1920 }
            .maxWithOrNull(compareBy({ it.imageSize.width * it.imageSize.height }, { if (it.fpsRange.upper <= 30) 1 else 0 }))
            ?.let { s.cameraConfig = it }
        depthOn = s.isDepthModeSupported(Config.DepthMode.AUTOMATIC)
        s.configure(
            Config(s).apply {
                planeFindingMode = Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL
                depthMode = if (depthOn) Config.DepthMode.AUTOMATIC else Config.DepthMode.DISABLED
                focusMode = Config.FocusMode.AUTO
                updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
                lightEstimationMode = Config.LightEstimationMode.AMBIENT_INTENSITY
                instantPlacementMode = Config.InstantPlacementMode.DISABLED
                cloudAnchorMode = Config.CloudAnchorMode.DISABLED
                geospatialMode = Config.GeospatialMode.DISABLED
            },
        )
    }

    /** Người dùng đã nhìn các mốc cũ và xác nhận chúng nằm đúng chỗ. */
    fun confirmRecheck() { recheck = false }

    /** Bỏ liên hệ với hệ tọa độ cũ. Điểm kế tiếp sẽ là gốc của khu vực mới. */
    fun startNewFrame() {
        val old = live
        live = AnchorClusters { a -> if (a.trackingState == TrackingState.TRACKING) a.pose.siteAxes() else null }
        recheck = false
        if (running) jobs += { tracker.clear() } else tracker.clear()
        main.post { old.anchors.forEach { it.detach() } }
    }

    // ---- Yêu cầu từ giao diện -------------------------------------------------

    private fun <T> onFrame(done: (Result<T>) -> Unit, job: (Frame) -> T) {
        if (!running) return done(Result.failure(IllegalStateException("Camera đang dừng")))
        jobs += { f -> runCatching { job(f) }.let { r -> main.post { done(r) } } }
    }

    /**
     * Chốt đúng vị trí người dùng đang thấy. Điểm đầu tiên trở thành gốc công trình.
     * Trả về vị trí trong hệ công trình.
     */
    fun commit(aim: AimResult, done: (Result<AimResult>) -> Unit) = onFrame(done) { f ->
        check(f.camera.trackingState == TrackingState.TRACKING) { "Vừa mất bám vị trí, hãy ngắm lại" }
        val s = session ?: error("Phiên đo đã đóng")
        if (live.size == 0) {
            check(live.add(s.anchorAt(aim.pos))) { "Chưa tạo được mốc định vị, hãy thử lại" }
            tracker.clear()
            aim.copy(pos = Vec3.ZERO, raw = aim.raw?.let { it - aim.pos })
        } else {
            val world = live.worldFromSite(aim.pos) ?: error("Mốc định vị chưa bám lại được")
            if ((live.distanceTo(world) ?: 0.0) > AnchorClusters.SPACING_M) live.add(s.anchorAt(world))
            aim
        }
    }

    private fun Session.anchorAt(world: Vec3): Anchor = ArAxes.fromSite(world).let { createAnchor(Pose.makeTranslation(it.x.toFloat(), it.y.toFloat(), it.z.toFloat())) }

    /** Chụp trong chính phiên AR. Ảnh, tư thế và nội tại lấy từ cùng một khung hình. */
    fun capture(points: List<MPoint>, done: (Result<Capture>) -> Unit) {
        if (!running) return done(Result.failure(IllegalStateException("Camera đang dừng")))
        jobs += { f ->
            val r = runCatching { grab(f, points) }
            r.onFailure { e -> main.post { done(Result.failure(if (e is NotYetAvailableException) IllegalStateException("Chưa lấy được ảnh, hãy chụp lại") else e)) } }
            r.onSuccess { g -> worker.execute { val c = runCatching { g() }; main.post { done(c) } } }
        }
    }

    private fun grab(f: Frame, points: List<MPoint>): () -> Capture {
        val cam = f.camera
        val tracking = cam.trackingState == TrackingState.TRACKING
        val (nv21, w, h) = f.acquireCameraImage().use { Triple(it.toNv21(), it.width, it.height) }
        val pose = cam.pose.siteAxes()
        val site = if (tracking && !recheck) live.siteFromWorldAt(pose.t) else null
        val intr = cam.imageIntrinsics
        val raw = CameraModel(
            intr.focalLength[0].toDouble(), intr.focalLength[1].toDouble(), intr.principalPoint[0].toDouble(), intr.principalPoint[1].toDouble(),
            w, h, (site ?: Rigid.IDENTITY) * pose,
        )
        val shown = cam.pose.siteAxes().q.inverse * cam.displayOrientedPose.siteAxes().q
        val turns = raw.uprightTurns(CameraModel.turnsForUp(shown.rotate(Vec3(0.0, 1.0, 0.0))))
        val seen = if (site == null) emptyMap() else points.mapNotNull { p -> live.worldFromSite(p.pos)?.let { p.id to site.apply(it) } }.toMap()
        val depth = if (site != null) depthGrid(f) else null
        val toDepth = depth?.let { imageToTexture(f, w, h) }
        return {
            val rotated = Nv21.rotateCw(nv21, w, h, turns)
            val model = raw.rotatedCw(turns)
            val out = ByteArrayOutputStream(rotated.size / 4)
            YuvImage(rotated, ImageFormat.NV21, model.width, model.height, null).compressToJpeg(Rect(0, 0, model.width, model.height), 94, out)
            Capture(
                out.toByteArray(), model.width, model.height, model.takeIf { site != null },
                if (tracking) "Đang bám vị trí" else failure(cam.trackingFailureReason).first, seen,
                if (depth == null || toDepth == null) null else { px -> depth.at(toDepth(CameraModel.rawPixel(px, turns, w, h))) },
            )
        }
    }

    private fun Image.toNv21(): ByteArray {
        val out = ByteArray(width * height * 3 / 2)
        val y = planes[0]
        for (r in 0 until height) { y.buffer.position(r * y.rowStride); y.buffer.get(out, r * width, width) }
        val u = planes[1]; val v = planes[2]
        var o = width * height
        for (r in 0 until height / 2) for (c in 0 until width / 2) {
            val i = r * v.rowStride + c * v.pixelStride
            out[o++] = v.buffer.get(i)
            out[o++] = u.buffer.get(r * u.rowStride + c * u.pixelStride)
        }
        return out
    }

    // ---- Độ sâu ----------------------------------------------------------------

    private class DepthGrid(val w: Int, val h: Int, val mm: ShortArray) {
        /** [uv] là tọa độ texture chuẩn hóa. Null khi ngoài ảnh hoặc không có dữ liệu. */
        fun at(uv: Vec2): Double? {
            val x = (uv.x * w).toInt(); val y = (uv.y * h).toInt()
            if (uv.x < 0 || uv.y < 0 || x >= w || y >= h) return null
            return (mm[y * w + x].toInt() and 0xFFFF).takeIf { it > 0 }?.div(1000.0)
        }
    }

    private fun depthGrid(f: Frame): DepthGrid? {
        if (!depthOn) return null
        return try {
            f.acquireDepthImage16Bits().use { im ->
                val p = im.planes[0]
                val b = p.buffer.order(ByteOrder.LITTLE_ENDIAN)
                DepthGrid(im.width, im.height, ShortArray(im.width * im.height) { i -> b.getShort((i / im.width) * p.rowStride + (i % im.width) * p.pixelStride) })
            }
        } catch (_: NotYetAvailableException) { null }
    }

    private fun imageToTexture(f: Frame, w: Int, h: Int): (Vec2) -> Vec2 {
        val src = floatArrayOf(0f, 0f, w.toFloat(), 0f, 0f, h.toFloat())
        val d = FloatArray(6)
        f.transformCoordinates2d(Coordinates2d.IMAGE_PIXELS, src, Coordinates2d.TEXTURE_NORMALIZED, d)
        return { p ->
            val a = p.x / w; val b = p.y / h
            Vec2(d[0] + a * (d[2] - d[0]) + b * (d[4] - d[0]), d[1] + a * (d[3] - d[1]) + b * (d[5] - d[1]))
        }
    }

    // ---- Khung hình --------------------------------------------------------------

    override fun onSurfaceCreated(gl: GL10?, cfg: EGLConfig?) {
        val t = IntArray(1)
        GLES20.glGenTextures(1, t, 0)
        texture = t[0]
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texture)
        for (k in listOf(GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_TEXTURE_MAG_FILTER)) GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, k, GLES20.GL_LINEAR)
        for (k in listOf(GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_TEXTURE_WRAP_T)) GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, k, GLES20.GL_CLAMP_TO_EDGE)
        program = link(
            "attribute vec4 p; attribute vec2 t; varying vec2 v; void main(){ gl_Position=p; v=t; }",
            "#extension GL_OES_EGL_image_external : require\nprecision mediump float; varying vec2 v; uniform samplerExternalOES s; void main(){ gl_FragColor=texture2D(s,v); }",
        )
        geometrySent = Triple(-1, 0, 0)
    }

    override fun onSurfaceChanged(gl: GL10?, w: Int, h: Int) {
        vw = w; vh = h
        GLES20.glViewport(0, 0, w, h)
    }

    override fun onDrawFrame(gl: GL10?) {
        GLES20.glClearColor(0.05f, 0.08f, 0.1f, 1f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
        val s = session ?: return
        if (!running || vw == 0) return
        try {
            val geo = Triple(displayRotation, vw, vh)
            if (geo != geometrySent) { s.setDisplayGeometry(displayRotation, vw, vh); geometrySent = geo }
            s.setCameraTextureName(texture)
            val f = s.update()
            if (f.timestamp == 0L) return
            drawCamera(f)
            while (true) (jobs.poll() ?: break)(f)
            if (f.timestamp != lastStamp) { lastStamp = f.timestamp; publish(s, f) }
        } catch (_: CameraNotAvailableException) {
            state.value = ArUi(reason = "Camera đang bị ứng dụng khác dùng", action = "Đóng ứng dụng đó rồi bấm Tạm dừng, Đo tiếp")
        } catch (e: RuntimeException) {
            // Phiên có thể vừa bị tạm dừng ở luồng chính. Không ghi nội dung công trình vào nhật ký.
            if (running) state.value = ArUi(reason = "Phiên AR gặp lỗi (${e.javaClass.simpleName})", action = "Bấm Tạm dừng rồi Đo tiếp", hasOrigin = live.size > 0)
        }
    }

    private fun drawCamera(f: Frame) {
        if (f.hasDisplayGeometryChanged() || uv.get(0) == uv.get(6)) {
            f.transformCoordinates2d(Coordinates2d.OPENGL_NORMALIZED_DEVICE_COORDINATES, ndc, Coordinates2d.TEXTURE_NORMALIZED, uv)
            ndc.position(0); uv.position(0)
        }
        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
        GLES20.glUseProgram(program)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, texture)
        val p = GLES20.glGetAttribLocation(program, "p"); val t = GLES20.glGetAttribLocation(program, "t")
        GLES20.glVertexAttribPointer(p, 2, GLES20.GL_FLOAT, false, 0, ndc)
        GLES20.glVertexAttribPointer(t, 2, GLES20.GL_FLOAT, false, 0, uv)
        GLES20.glEnableVertexAttribArray(p); GLES20.glEnableVertexAttribArray(t)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        GLES20.glDisableVertexAttribArray(p); GLES20.glDisableVertexAttribArray(t)
    }

    private fun publish(s: Session, f: Frame) {
        val cam = f.camera
        val base = ArUi(depth = depthOn, hasOrigin = live.size > 0, needsRecheck = recheck, width = vw, height = vh)
        if (cam.trackingState != TrackingState.TRACKING) {
            tracker.clear()
            val (reason, action) = failure(cam.trackingFailureReason)
            state.value = base.copy(reason = reason, action = action)
            return
        }
        val camWorld = cam.pose.siteAxes().t
        val toSite = if (live.size == 0) Rigid.IDENTITY else live.siteFromWorldAt(camWorld)
        if (toSite == null) {
            tracker.clear()
            state.value = base.copy(tracking = true, reason = "Chưa nhận lại được các mốc cũ", action = "Hướng camera về nơi đã đo, hoặc mở khu vực mới trong Công cụ")
            return
        }
        // Neo kỹ thuật dọc đường đi, giữ liên hệ giữa các khu vực. Không tạo điểm hay đoạn đo.
        if (live.size > 0 && !recheck && (live.distanceTo(camWorld) ?: 0.0) > AnchorClusters.SPACING_M) runCatching { live.add(s.anchorAt(camWorld)) }

        val vp = FloatArray(16).also { m ->
            val v = FloatArray(16); val p = FloatArray(16)
            cam.getViewMatrix(v, 0); cam.getProjectionMatrix(p, 0, 0.05f, 100f)
            Matrix.multiplyMM(m, 0, p, 0, v, 0)
        }
        fun screen(world: Vec3): Vec2? {
            val g = ArAxes.fromSite(world); val o = FloatArray(4)
            Matrix.multiplyMV(o, 0, vp, 0, floatArrayOf(g.x.toFloat(), g.y.toFloat(), g.z.toFloat(), 1f), 0)
            return if (o[3] <= 0.05f) null else Vec2((o[0] / o[3] + 1) / 2.0 * vw, (1 - o[1] / o[3]) / 2.0 * vh)
        }

        val c = config
        val forward = ArAxes.toSite(cam.displayOrientedPose.zAxis.let { Vec3(-it[0].toDouble(), -it[1].toDouble(), -it[2].toDouble()) })
        val hit = bestHit(f)
        var under: LockedPlane? = null
        if (hit == null) tracker.clear() else {
            val w = hit.hitPose.siteAxes()
            val site = toSite.apply(w.t)
            (hit.trackable as? Plane)?.let { under = LockedPlane(site, toSite.q.rotate(ArAxes.toSite(hit.hitPose.yAxis.let { y -> Vec3(y[0].toDouble(), y[1].toDouble(), y[2].toDouble()) }))) }
            val kind = when (hit.trackable) { is Plane -> HitSurface.PLANE; is DepthPoint -> HitSurface.DEPTH; else -> HitSurface.FEATURE }
            tracker.add(AimSample(f.timestamp, site, kind, hit.distance.toDouble(), Ray(toSite.apply(camWorld), toSite.q.rotate(forward)), nearEdge(f)))
        }
        val ray = Ray(toSite.apply(camWorld), toSite.q.rotate(forward))
        val aim = Constraints.apply(c.mode, tracker.current(depthOn), ray, c.tail?.pos, c.plane)
        val screens = if (live.size == 0) emptyMap() else c.points.mapNotNull { p -> live.worldFromSite(p.pos)?.let(::screen)?.let { p.id to it } }.toMap()
        val center = Vec2(vw / 2.0, vh / 2.0)
        val snap = if (!c.snap) null else screens.filterKeys { it != c.tail?.id }.minByOrNull { (it.value - center).length }?.takeIf { (it.value - center).length < c.snapRadiusPx }?.key
        val (reason, action) = when {
            recheck -> "Cần đối chiếu mốc cũ" to "Nhìn các điểm cũ, xác nhận chúng nằm đúng chỗ"
            aim == null -> when (c.mode) {
                AimMode.FREE -> "Chưa nhận ra bề mặt dưới tâm" to "Di chuyển máy sang ngang chậm, tránh kính, tường trơn và vật phản chiếu"
                AimMode.PLANE -> "Chưa khóa mặt phẳng hoặc đang ngắm trượt dọc mặt" to "Khóa mặt phẳng trong Công cụ, hoặc đổi góc nhìn"
                else -> "Chưa đủ góc để tính theo phương đã chọn" to "Đặt điểm đầu trước, lùi ra xa hơn rồi ngắm lại"
            }
            aim.quality.reasons.isNotEmpty() -> aim.quality.reasons.first() to aim.quality.reasons.drop(1).joinToString(". ")
            else -> "Sẵn sàng đặt điểm" to ""
        }
        val lowLight = f.lightEstimate.let { it.state == com.google.ar.core.LightEstimate.State.VALID && it.pixelIntensity < 0.12f }
        state.value = base.copy(
            tracking = true,
            level = if (recheck || aim == null) QualityLevel.UNAVAILABLE else if (lowLight) QualityLevel.CHECK else aim.quality.level,
            reason = if (lowLight && aim != null && !recheck) "Thiếu sáng, vị trí dễ trôi" else reason,
            action = if (lowLight && aim != null && !recheck) "Bật thêm đèn hoặc đo lúc sáng hơn" else action,
            aim = if (recheck) null else aim?.let {
                if (lowLight) it.copy(quality = it.quality.copy(level = QualityLevel.CHECK, reasons = it.quality.reasons + "Thiếu sáng khi đo")) else it
            },
            aimScreen = aim?.let { a -> (if (live.size == 0) a.pos else live.worldFromSite(a.pos))?.let(::screen) },
            points = screens, snapId = snap, planeUnderAim = under,
        )
    }

    /** Bề mặt gần nhất có cơ sở. Không dùng phần mặt phẳng ngoại suy ngoài đường bao đã nhận diện. */
    private fun bestHit(f: Frame): HitResult? {
        val ok = f.hitTest(vw / 2f, vh / 2f).filter { h ->
            when (val t = h.trackable) {
                is Plane -> t.trackingState == TrackingState.TRACKING && t.subsumedBy == null && t.isPoseInPolygon(h.hitPose)
                is DepthPoint -> t.trackingState == TrackingState.TRACKING
                is Point -> t.trackingState == TrackingState.TRACKING && t.orientationMode == Point.OrientationMode.ESTIMATED_SURFACE_NORMAL
                else -> false
            }
        }
        val first = ok.firstOrNull() ?: return null
        // Mặt phẳng ít nhiễu hơn điểm độ sâu khi cả hai cùng nằm trên một bề mặt.
        return ok.firstOrNull { it.trackable is Plane && it.distance - first.distance < 0.03f + 0.02f * first.distance } ?: first
    }

    /** Độ sâu hai phía đối diện lệch khỏi đường thẳng: tâm đang nằm sát mép, không phải trên mặt liền. */
    private fun nearEdge(f: Frame): Boolean {
        val d = depthGrid(f) ?: return false
        val r = vw * 0.035f; val x = vw / 2f; val y = vh / 2f
        val uv = FloatArray(10)
        f.transformCoordinates2d(Coordinates2d.VIEW, floatArrayOf(x, y, x - r, y, x + r, y, x, y - r, x, y + r), Coordinates2d.TEXTURE_NORMALIZED, uv)
        val v = List(5) { d.at(Vec2(uv[it * 2].toDouble(), uv[it * 2 + 1].toDouble())) ?: return false }
        val lim = 0.08 + 0.05 * v[0]
        return abs(v[1] + v[2] - 2 * v[0]) > lim || abs(v[3] + v[4] - 2 * v[0]) > lim
    }

    private fun failure(r: TrackingFailureReason): Pair<String, String> = when (r) {
        TrackingFailureReason.INSUFFICIENT_LIGHT -> "Thiếu sáng" to "Bật thêm đèn hoặc chuyển sang chỗ sáng hơn"
        TrackingFailureReason.EXCESSIVE_MOTION -> "Máy di chuyển quá nhanh" to "Giữ chắc máy và di chuyển chậm lại"
        TrackingFailureReason.INSUFFICIENT_FEATURES -> "Bề mặt quá trơn, ít chi tiết" to "Hướng camera sang vùng có hoa văn, góc cạnh"
        TrackingFailureReason.CAMERA_UNAVAILABLE -> "Camera đang bận" to "Đóng ứng dụng khác đang dùng camera"
        TrackingFailureReason.BAD_STATE -> "Phiên AR gặp lỗi" to "Bấm Tạm dừng rồi Đo tiếp"
        TrackingFailureReason.NONE -> "Đang tìm vị trí" to "Di chuyển máy sang ngang chậm, hướng vào nền có chi tiết"
    }

    private fun floats(vararg v: Float): FloatBuffer = ByteBuffer.allocateDirect(v.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer().put(v).also { it.position(0) }

    private fun link(vs: String, fs: String): Int {
        fun sh(type: Int, src: String) = GLES20.glCreateShader(type).also { GLES20.glShaderSource(it, src); GLES20.glCompileShader(it) }
        return GLES20.glCreateProgram().also {
            GLES20.glAttachShader(it, sh(GLES20.GL_VERTEX_SHADER, vs)); GLES20.glAttachShader(it, sh(GLES20.GL_FRAGMENT_SHADER, fs)); GLES20.glLinkProgram(it)
        }
    }
}
