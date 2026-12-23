package com.vtp.shotcamera.ui

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import androidx.core.content.FileProvider
import androidx.exifinterface.media.ExifInterface
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.vtp.shotcamera.camera.VideoStamper
import com.vtp.shotcamera.data.AppJson
import com.vtp.shotcamera.data.AppSettings
import com.vtp.shotcamera.data.Folder
import com.vtp.shotcamera.data.JobInfo
import com.vtp.shotcamera.data.MediaItem
import com.vtp.shotcamera.data.Project
import com.vtp.shotcamera.data.SettingsRepository
import com.vtp.shotcamera.data.Source
import com.vtp.shotcamera.data.StampState
import com.vtp.shotcamera.data.Storage
import com.vtp.shotcamera.data.TimeSource
import com.vtp.shotcamera.data.VtpDao
import com.vtp.shotcamera.imaging.CaptureFacts
import com.vtp.shotcamera.imaging.Pipeline
import com.vtp.shotcamera.imaging.Signer
import com.vtp.shotcamera.imaging.StampEngine
import com.vtp.shotcamera.imaging.Values
import com.vtp.shotcamera.location.GeoFix
import com.vtp.shotcamera.location.LocationRepository
import com.vtp.shotcamera.location.Orientation
import com.vtp.shotcamera.report.Backup
import com.vtp.shotcamera.report.ReportSpec
import com.vtp.shotcamera.report.Reports
import com.vtp.shotcamera.watermark.WatermarkConfig
import com.vtp.shotcamera.watermark.WatermarkRenderer
import com.vtp.shotcamera.watermark.WatermarkValues
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.time.LocalDate
import java.util.UUID
import javax.inject.Inject

@HiltViewModel
class MainViewModel @Inject constructor(
    @param:ApplicationContext val context: Context,
    val settingsRepo: SettingsRepository,
    val dao: VtpDao,
    val storage: Storage,
    val pipeline: Pipeline,
    val renderer: WatermarkRenderer,
    val engine: StampEngine,
    val location: LocationRepository,
    val orientation: Orientation,
    private val reports: Reports,
    private val backup: Backup,
    private val appScope: CoroutineScope,
) : ViewModel() {
    val settings = settingsRepo.flow
    val media = dao.media().stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val projects = dao.projects().stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val pending = dao.pendingCount().stateIn(viewModelScope, SharingStarted.Eagerly, 0)

    private val _messages = Channel<String>(Channel.BUFFERED)
    val messages = _messages.receiveAsFlow()
    val busy = MutableStateFlow<String?>(null)

    /** Có ảnh gửi tới qua Chia sẻ: chuyển sang thư viện. */
    val openGallery = MutableStateFlow(false)
    var leavingForCamera = false
    /** Ảnh đang chọn trong thư viện để lập báo cáo / ghép. */
    val selection = MutableStateFlow<Set<Long>>(emptySet())

    fun say(m: String) { _messages.trySend(m) }

    fun edit(f: (AppSettings) -> AppSettings) { viewModelScope.launch { settingsRepo.update(f) } }
    fun editJob(f: (JobInfo) -> JobInfo) = edit { it.copy(job = f(it.job)) }

    /** Chạy ngoài vòng đời màn hình để xoay/thoát màn hình không làm mất ảnh. */
    private fun work(label: String? = null, block: suspend () -> Unit) = appScope.launch {
        if (label != null) busy.value = label
        try { block() } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Throwable) { say(e.message ?: e.javaClass.simpleName) } finally { if (label != null) busy.value = null }
    }

    // --- Tiếp nhận ảnh ---
    fun ingestShot(source: Source, file: File, shot: Pair<Long, GeoFix?>, cfg: WatermarkConfig? = null) =
        work { pipeline.ingest(source, file = file, shot = shot, cfgOverride = cfg) }

    fun ingestUris(source: Source, uris: List<Uri>, reference: Boolean = false) = work("Đang nhận ${uris.size} ảnh…") {
        var ok = 0
        var last: String? = null
        for (u in uris) runCatching { pipeline.ingest(source, uri = u, reference = reference) }.onSuccess { ok++ }.onFailure { last = it.message }
        say(if (last == null) "Đã nhận $ok ảnh" else "Đã nhận $ok/${uris.size} ảnh. Lỗi: $last")
    }

    private var honorPolling = false

    /** Sau khi quay về từ camera HONOR: chờ máy ghi xong ảnh 200MP rồi tự nhận. */
    fun collectHonorSession() {
        if (honorPolling) return
        honorPolling = true
        viewModelScope.launch {
            try {
                val s = settingsRepo.current()
                if (s.honorSessionStart == 0L) return@launch
                var got = 0
                var idle = 0
                // Chưa thấy ảnh nào thì chờ tới 1 phút, đã nhận được thì chờ thêm 20 giây xem còn ảnh nữa không
                while (idle++ < if (got == 0) 30 else 10) {
                    val known = dao.knownOriginals().toSet()
                    val fresh = withContext(Dispatchers.IO) { storage.newCameraPhotos(s.honorSessionStart) }.filter { it.toString() !in known }
                    if (fresh.isNotEmpty()) {
                        got += fresh.size; idle = 0
                        ingestUris(Source.HONOR_GALLERY, fresh, reference = true).join()
                    }
                    delay(2000)
                }
                if (got == 0) say("Không thấy ảnh mới từ camera HONOR. Kiểm tra quyền truy cập Ảnh (chọn “Cho phép tất cả”).")
                settingsRepo.update { if (it.honorSessionStart == s.honorSessionStart) it.copy(honorSessionStart = 0) else it }
            } finally { honorPolling = false }
        }
    }

    fun previewValues(s: AppSettings, project: Project?, fix: GeoFix?, heading: Float?, now: Long): WatermarkValues {
        val p = s.personalMode
        val d = Values.fmt("yyyyMMdd", now)
        val seq = (s.seqs[d] ?: 0) + 1
        return Values.resolve(
            CaptureFacts(now, TimeSource.DEVICE, if (p || !s.gps) null else fix, heading, "VTP-$d-%04d".format(seq), seq),
            if (p) com.vtp.shotcamera.data.Profile(name = s.profile.name) else s.profile, if (p) JobInfo(note = s.job.note) else s.job, if (p) null else project,
        )
    }

    // --- Video ---
    fun finishVideo(file: File, startedAt: Long, fix: GeoFix?) = work("Đang lưu video…") {
        val s = settingsRepo.current()
        val (code, seq) = settingsRepo.nextSequence(LocalDate.now(Values.ZONE))
        val project = if (s.personalMode) null else dao.project(s.job.projectId)
        val f = fix?.let { it.copy(address = it.address ?: location.address(it.lat, it.lng)) }
        val values = Values.resolve(CaptureFacts(startedAt, TimeSource.DEVICE, f, null, code, seq), s.profile, s.job, project)
        val name = "${Values.fmt("yyyyMMdd_HHmmss", startedAt)}_VIDEO_%03d".format(seq)
        val info = VideoStamper(context).info(file)
        val uri = storage.save(Folder.VIDEO, "$name.mp4", "video/mp4", file)
        val sha = Storage.sha256(file.inputStream())
        val id = dao.insert(MediaItem(
            uuid = UUID.randomUUID().toString(), code = code, seq = seq, video = true, source = Source.VIDEO.name, name = name, originalUri = uri.toString(),
            state = if (s.stampPhotos) StampState.PENDING else StampState.NONE, createdAt = System.currentTimeMillis(), takenAt = startedAt, timeSource = TimeSource.DEVICE.name,
            lat = f?.lat, lng = f?.lng, accuracy = f?.accuracy, altitude = f?.altitude, address = f?.address, mockLocation = f?.mock == true,
            projectId = project?.id ?: 0, project = project?.name.orEmpty(), site = project?.site.orEmpty(), workItem = s.job.workItem, area = s.job.area,
            device = s.job.device, task = s.job.task, note = s.job.note, person = s.profile.name, width = info.width, height = info.height,
            sizeOriginal = file.length(), shaOriginal = sha, signature = Signer.sign(Pipeline.payload(code, startedAt, sha)),
            configJson = AppJson.encodeToString(WatermarkConfig.serializer(), s.active), valuesJson = AppJson.encodeToString(WatermarkValues.serializer(), values),
        ))
        file.delete()
        if (s.stampPhotos) stampVideo(id)
    }

    private var videoJob: kotlinx.coroutines.Job? = null

    fun stopStamping() { viewModelScope.launch { pipeline.cancelAll(); videoJob?.cancel() } }

    private suspend fun stampVideo(id: Long) {
        val m = dao.get(id) ?: return
        val cfg = AppJson.decodeFromString<WatermarkConfig>(m.configJson).copy(showSeconds = true)
        val base = AppJson.decodeFromString<WatermarkValues>(m.valuesJson)
        val src = storage.toTemp(Uri.parse(m.originalUri), "mp4")
        val dst = storage.temp("mp4")
        val t = System.currentTimeMillis()
        try {
            busy.value = "Đang đóng dấu video…"
            val job = appScope.async { VideoStamper(context).stamp(src, dst, { sec, w, h ->
                val at = (m.takenAt ?: 0) + sec * 1000L
                renderer.layout(cfg, base.copy(time = Values.fmt("HH:mm", at), seconds = Values.fmt(":ss", at), date = Values.date(at)), w, h)
            }) { p -> busy.value = "Đang đóng dấu video… ${(p * 100).toInt()}%" } }
            videoJob = job
            try { job.await() } catch (_: kotlinx.coroutines.CancellationException) {
                dao.get(id)?.let { dao.update(it.copy(state = StampState.CANCELLED)) }
                return
            }
            val uri = storage.save(Folder.VIDEO, "${m.name}_WM.mp4", "video/mp4", dst)
            storage.replace(m.watermarkUri, uri, "${m.name}_WM.mp4")
            dao.get(id)?.let { dao.update(it.copy(state = StampState.DONE, watermarkUri = uri.toString(), error = null, sizeWatermark = dst.length(),
                shaWatermark = Storage.sha256(dst.inputStream()), stampMillis = System.currentTimeMillis() - t, stampMethod = "Mã hóa lại video cùng bitrate nguồn (H.264)")) }
        } catch (e: Throwable) {
            dao.get(id)?.let { dao.update(it.copy(state = StampState.FAILED, error = "Không tạo được bản watermark: ${e.message}")) }
        } finally { src.delete(); dst.delete() }
    }

    fun restamp(m: MediaItem, cfg: WatermarkConfig? = null, values: WatermarkValues? = null) = work(if (m.video) "Đang đóng dấu video…" else null) {
        if (m.video) {
            dao.update(m.copy(state = StampState.PENDING, configJson = cfg?.let { AppJson.encodeToString(WatermarkConfig.serializer(), it) } ?: m.configJson,
                valuesJson = values?.let { AppJson.encodeToString(WatermarkValues.serializer(), it) } ?: m.valuesJson))
            stampVideo(m.id)
        } else pipeline.restamp(m.id, cfg, values)
    }

    fun restampAll(items: List<MediaItem>) = work {
        val cfg = settingsRepo.current().active
        items.filter { !it.video }.forEach { m ->
            // Đổi mẫu nhưng giữ chú thích đã vẽ trên từng ảnh
            val marks = AppJson.decodeFromString<WatermarkConfig>(m.configJson).marks
            pipeline.restamp(m.id, cfg.copy(marks = marks))
        }
        say("Đang đóng dấu lại ${items.count { !it.video }} ảnh theo mẫu “${cfg.name}”")
    }

    // --- Thư viện ---
    fun toggleFavorite(m: MediaItem) { viewModelScope.launch { dao.get(m.id)?.let { dao.update(it.copy(favorite = !it.favorite)) } } }

    fun delete(items: List<MediaItem>, alsoOriginal: Boolean) = work {
        for (m in items) {
            m.watermarkUri?.let(storage::delete)
            // Không bao giờ xóa ảnh trong DCIM của camera HONOR
            if (alsoOriginal && m.ownsOriginal) storage.delete(m.originalUri)
            dao.delete(m)
        }
        say("Đã xóa ${items.size} mục" + if (items.any { !it.ownsOriginal } || !alsoOriginal) " (ảnh gốc vẫn còn trong máy)" else "")
    }

    data class Check(val label: String, val ok: Boolean?)

    suspend fun verify(m: MediaItem): List<Check> = withContext(Dispatchers.IO) {
        fun sha(u: String) = runCatching { Storage.sha256(storage.open(Uri.parse(u))) }.getOrNull()
        val o = sha(m.originalUri)
        val w = m.watermarkUri?.let(::sha)
        listOfNotNull(
            Check(when { o == null -> "Không tìm thấy file ảnh gốc"; o == m.shaOriginal -> "Ảnh gốc không thay đổi từ lúc lưu"; else -> "Ảnh gốc ĐÃ BỊ THAY ĐỔI" }, o?.let { it == m.shaOriginal }),
            m.watermarkUri?.let { Check(when { w == null -> "Không tìm thấy file watermark"; w == m.shaWatermark -> "Ảnh watermark không thay đổi"; else -> "Ảnh watermark ĐÃ BỊ THAY ĐỔI" }, w?.let { it == m.shaWatermark }) },
            m.signature?.let { s -> Signer.verify(Pipeline.payload(m.code, m.takenAt, m.shaOriginal), s).let { Check(if (it) "Chữ ký hồ sơ trên máy này hợp lệ" else "Chữ ký hồ sơ không khớp máy này", it) } },
        )
    }

    fun shareIntent(items: List<MediaItem>, original: Boolean, asFile: Boolean, stripGps: Boolean): Intent {
        val uris = ArrayList(items.map { m ->
            val u = Uri.parse(if (original) m.originalUri else m.watermarkUri ?: m.originalUri)
            if (!stripGps || m.video) u else {
                val name = storage.displayName(u) ?: "${m.name}.jpg"
                val f = File(File(context.cacheDir, "share").apply { mkdirs() }, name)
                storage.open(u).use { i -> f.outputStream().use { i.copyTo(it) } }
                runCatching {
                    ExifInterface(f).apply {
                        for (t in listOf(ExifInterface.TAG_GPS_LATITUDE, ExifInterface.TAG_GPS_LATITUDE_REF, ExifInterface.TAG_GPS_LONGITUDE, ExifInterface.TAG_GPS_LONGITUDE_REF,
                            ExifInterface.TAG_GPS_ALTITUDE, ExifInterface.TAG_GPS_ALTITUDE_REF, ExifInterface.TAG_GPS_TIMESTAMP, ExifInterface.TAG_GPS_DATESTAMP,
                            ExifInterface.TAG_GPS_IMG_DIRECTION, ExifInterface.TAG_GPS_DEST_BEARING, ExifInterface.TAG_GPS_PROCESSING_METHOD)) setAttribute(t, null)
                        saveAttributes()
                    }
                }.getOrElse { error("Không xóa được GPS khỏi $name, đã dừng chia sẻ") }
                FileProvider.getUriForFile(context, "${context.packageName}.files", f)
            }
        })
        return Intent.createChooser(Intent(if (uris.size > 1) Intent.ACTION_SEND_MULTIPLE else Intent.ACTION_SEND).apply {
            type = if (asFile) "application/octet-stream" else if (items.all { it.video }) "video/mp4" else "image/jpeg"
            if (uris.size > 1) putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris) else putExtra(Intent.EXTRA_STREAM, uris.first())
            clipData = android.content.ClipData.newRawUri(null, uris.first()).apply { uris.drop(1).forEach { addItem(android.content.ClipData.Item(it)) } }
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }, null)
    }

    suspend fun thumbnail(m: MediaItem, side: Int, original: Boolean = false): Bitmap? = withContext(Dispatchers.IO) {
        val u = Uri.parse(if (original) m.originalUri else m.watermarkUri ?: m.originalUri)
        // loadThumbnail dùng bộ đệm của hệ thống, nhanh hơn nhiều so với giải mã ảnh 200MP
        runCatching { context.contentResolver.loadThumbnail(u, android.util.Size(side, side), null) }.getOrNull()
            ?: if (m.video) null else engine.preview({ storage.open(u) }, side)
    }

    suspend fun bitmap(m: MediaItem, side: Int, original: Boolean): Bitmap? = withContext(Dispatchers.IO) {
        engine.preview({ storage.open(Uri.parse(if (original) m.originalUri else m.watermarkUri ?: m.originalUri)) }, side)
    }

    // --- Dự án, báo cáo, sao lưu ---
    fun saveProject(p: Project) { viewModelScope.launch { dao.upsert(p) } }
    fun deleteProject(p: Project) { viewModelScope.launch { dao.delete(p) } }

    fun export(spec: ReportSpec, items: List<MediaItem>, done: (Uri, String) -> Unit) = work("Đang xuất báo cáo…") {
        val (uri, mime) = reports.export(spec, items) { busy.value = it }
        withContext(Dispatchers.Main) { done(uri, mime) }
        say("Đã lưu vào Documents/VTPShotCamera/Reports")
    }

    fun collage(items: List<MediaItem>, columns: Int, labels: List<String>) = work("Đang ghép ảnh…") {
        reports.collage(items, columns, labels); say("Đã lưu ảnh ghép vào Pictures/VTPShotCamera/Collage")
    }

    fun backupNow() = work("Đang sao lưu…") { backup.export(); say("Đã sao lưu vào Documents/VTPShotCamera/Backup") }
    fun restore(uri: Uri) = work("Đang khôi phục…") { say(backup.restore(uri)) }
}
