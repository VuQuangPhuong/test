package com.vtp.shotcamera.imaging

import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import androidx.hilt.work.HiltWorker
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.vtp.shotcamera.data.AppJson
import com.vtp.shotcamera.data.AppSettings
import com.vtp.shotcamera.data.Folder
import com.vtp.shotcamera.data.MediaItem
import com.vtp.shotcamera.data.SettingsRepository
import com.vtp.shotcamera.data.Source
import com.vtp.shotcamera.data.StampState
import com.vtp.shotcamera.data.Storage
import com.vtp.shotcamera.data.TimeSource
import com.vtp.shotcamera.data.VtpDao
import com.vtp.shotcamera.jpeg.CancelledTranscodeException
import com.vtp.shotcamera.location.GeoFix
import com.vtp.shotcamera.location.LocationRepository
import com.vtp.shotcamera.location.MapTiles
import com.vtp.shotcamera.location.Orientation
import com.vtp.shotcamera.watermark.WatermarkConfig
import com.vtp.shotcamera.watermark.WatermarkValues
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.time.Instant
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.abs

/**
 * Một lần chụp cho một ảnh watermark trong thư viện máy và một ảnh gốc cất trong ứng dụng.
 * [ingest] lưu ảnh gốc ngay (chép nguyên byte) rồi xếp hàng đóng dấu; [stampNext] chạy trong WorkManager
 * nên ứng dụng bị hệ thống tắt giữa chừng thì lần sau vẫn làm tiếp.
 */
@Singleton
class Pipeline @Inject constructor(
    @param:ApplicationContext private val context: Context,
    private val dao: VtpDao,
    private val storage: Storage,
    private val settings: SettingsRepository,
    private val engine: StampEngine,
    private val location: LocationRepository,
    private val orientation: Orientation,
    private val maps: MapTiles,
) {
    val progress = MutableStateFlow<Float?>(null)
    @Volatile private var cancelled = false
    private val ingestLock = Mutex()

    /** Dữ kiện tại đúng thời điểm bấm máy; gọi trước khi chờ camera trả file. */
    fun snapshot(s: AppSettings, at: Long = System.currentTimeMillis()): Pair<Long, GeoFix?> =
        at to location.fix.value?.takeIf { s.gps && !s.personalMode && at - it.time < 120_000 }

    private fun clockCheck(): TimeSource {
        if (Build.VERSION.SDK_INT < 33) return TimeSource.DEVICE
        val net = runCatching { SystemClock.currentNetworkTimeClock().millis() }.getOrNull() ?: return TimeSource.DEVICE
        return if (abs(net - System.currentTimeMillis()) <= 60_000) TimeSource.DEVICE_CHECKED else TimeSource.DEVICE_MISMATCH
    }

    /**
     * @param file ảnh gốc đã nằm trong bộ nhớ đệm (sẽ bị xóa sau khi chép), hoặc null nếu dùng [uri].
     */
    suspend fun ingest(
        source: Source,
        file: File? = null,
        uri: Uri? = null,
        shot: Pair<Long, GeoFix?>? = null,
        cfgOverride: WatermarkConfig? = null,
    ): Long = withContext(Dispatchers.IO) {
        val s = settings.current()
        val tmp = file ?: storage.toTemp(uri!!, ext(uri))
        var saved = false
        try {
            require(tmp.length() > 0) { "File ảnh rỗng" }
            if (storage.freeBytes() < tmp.length() * 3) error("Bộ nhớ gần đầy, không đủ chỗ lưu ảnh")
            val exif = ExifFacts.read(tmp)
            val exifFix = exif?.takeIf { it.lat != null }?.let { GeoFix(it.lat!!, it.lng!!, null, it.altitude, it.takenAt ?: 0, fromExif = true) }
            val direct = shot != null
            // Chụp bằng ứng dụng Camera của máy: giờ và GPS trong EXIF là của đúng lúc bấm máy, đúng hơn lúc quay lại ứng dụng
            val system = source == Source.HONOR
            val useExif = !direct || (system && exif?.takenAt != null)
            val takenAt = if (useExif) exif?.takenAt else shot!!.first
            val timeSource = when {
                !useExif -> clockCheck()
                takenAt != null -> TimeSource.EXIF
                else -> TimeSource.MISSING
            }
            // Ảnh nhập chỉ dùng GPS của chính nó, không bao giờ lấy vị trí hiện tại
            var fix = when { system -> exifFix ?: shot?.second; direct -> shot.second ?: exifFix; else -> exifFix }
            if (s.personalMode) fix = null
            if (fix != null && fix.address == null) fix = fix.copy(address = location.address(fix.lat, fix.lng))
            val heading = if (direct && !system) orientation.heading.value else exif?.heading
            val project = if (s.personalMode) null else dao.project(s.job.projectId)
            val job = if (s.personalMode) com.vtp.shotcamera.data.JobInfo(note = s.job.note) else s.job
            val profile = if (s.personalMode) com.vtp.shotcamera.data.Profile(name = s.profile.name) else s.profile
            val cfg = cfgOverride ?: s.active

            ingestLock.withLock {
                val now = System.currentTimeMillis()
                val (code, seq) = settings.nextSequence(Instant.ofEpochMilli(takenAt ?: now).atZone(Values.ZONE).toLocalDate())
                val map = if (cfg.showMap && fix != null) maps.snapshot(fix.lat, fix.lng) else ""
                val values = Values.resolve(CaptureFacts(takenAt, timeSource, fix, heading, code, seq, map), profile, job, project)
                val base = listOf(
                    Values.fmt("yyyyMMdd_HHmmss", takenAt ?: now),
                    Storage.slug(project?.site?.ifBlank { null } ?: project?.name.orEmpty()), Storage.slug(job.workItem), "%03d".format(seq),
                ).filter { it.isNotBlank() }.joinToString("_")
                val size = engine.size(tmp)
                val sha = Storage.sha256(tmp.inputStream())
                val stamp = s.stampPhotos || cfgOverride != null
                val mime = if (uri != null) storage.mime(uri) else "image/jpeg"
                val file1 = "$base.${extOf(mime)}"
                // Không đóng dấu thì ảnh gốc là ảnh duy nhất, phải hiện trong thư viện máy
                val orig = if (stamp && !s.showOriginals) storage.saveHidden(file1, tmp) else storage.save(Folder.ORIGINAL, file1, mime, tmp)
                saved = true
                val id = dao.insert(
                    MediaItem(
                        uuid = UUID.randomUUID().toString(), code = code, seq = seq, source = source.name, name = base,
                        originalUri = orig.toString(),
                        state = if (stamp) StampState.PENDING else StampState.NONE,
                        createdAt = now, takenAt = takenAt, timeSource = timeSource.name,
                        lat = fix?.lat, lng = fix?.lng, accuracy = fix?.accuracy, altitude = fix?.altitude, heading = heading,
                        address = fix?.address, mockLocation = fix?.mock == true, locationFromExif = fix?.fromExif == true,
                        projectId = project?.id ?: 0, project = project?.name.orEmpty(), site = project?.site.orEmpty(),
                        workItem = job.workItem, area = job.area, device = job.device, task = job.task, note = job.note, person = profile.name,
                        width = size.width, height = size.height, sizeOriginal = tmp.length(), shaOriginal = sha,
                        signature = Signer.sign(payload(code, takenAt, sha)),
                        configJson = AppJson.encodeToString(WatermarkConfig.serializer(), cfg),
                        valuesJson = AppJson.encodeToString(WatermarkValues.serializer(), values),
                        history = "${Values.dateTime(now)} · Lưu ảnh gốc",
                    ),
                )
                if (stamp) enqueue()
                id
            }
        } catch (e: Throwable) {
            // Ảnh vừa chụp chỉ tồn tại trong file tạm này: cứu nó trước, báo lỗi sau
            if (file != null && !saved && tmp.length() > 0) withContext(NonCancellable) {
                runCatching { storage.save(Folder.ORIGINAL, "${Values.fmt("yyyyMMdd_HHmmss", System.currentTimeMillis())}_CHUA_XU_LY.jpg", "image/jpeg", tmp) }
                    .onFailure { return@withContext }
                throw IllegalStateException("${e.message ?: e.javaClass.simpleName}. Ảnh gốc vẫn được giữ trong thư mục Original", e)
            }
            throw e
        } finally {
            tmp.delete()
        }
    }

    fun enqueue() {
        cancelled = false
        WorkManager.getInstance(context).enqueueUniqueWork("stamp", ExistingWorkPolicy.APPEND_OR_REPLACE, OneTimeWorkRequestBuilder<StampWorker>().build())
    }

    /**
     * Chuyển ảnh gốc của các mục đã có bản watermark từ thư viện máy vào vùng ẩn (dọn ảnh trùng của bản 1.0).
     * Chỉ xóa bản cũ sau khi bản chép đã khớp SHA-256.
     */
    suspend fun hideOriginals() = withContext(Dispatchers.IO) {
        for (m in dao.allMedia()) {
            if (m.state != StampState.DONE || !m.ownsOriginal || storage.isHidden(m.originalUri)) continue
            if (m.watermarkUri?.let(storage::exists) != true) continue
            runCatching {
                if (storage.freeBytes() < m.sizeOriginal * 3 + 100_000_000) return@withContext
                val old = Uri.parse(m.originalUri)
                val tmp = storage.toTemp(old, if (m.video) "mp4" else "jpg")
                try {
                    if (Storage.sha256(tmp.inputStream()) != m.shaOriginal) return@runCatching
                    val new = storage.saveHidden(storage.displayName(old) ?: "${m.name}.${if (m.video) "mp4" else "jpg"}", tmp).toString()
                    val cur = dao.get(m.id)
                    if (Storage.sha256(storage.open(Uri.parse(new))) != m.shaOriginal || cur == null || cur.state != StampState.DONE) { storage.delete(new); return@runCatching }
                    dao.update(cur.copy(originalUri = new))
                    storage.delete(m.originalUri)
                } finally { tmp.delete() }
            }
        }
    }

    suspend fun cancelAll() { cancelled = true; dao.cancelPending() }

    /** Đóng lại dấu từ ảnh gốc với cấu hình/dữ liệu mới. */
    suspend fun restamp(id: Long, cfg: WatermarkConfig? = null, values: WatermarkValues? = null) {
        val m = dao.get(id) ?: return
        dao.update(m.copy(
            state = StampState.PENDING, error = null,
            configJson = cfg?.let { AppJson.encodeToString(WatermarkConfig.serializer(), it) } ?: m.configJson,
            valuesJson = values?.let { AppJson.encodeToString(WatermarkValues.serializer(), it) } ?: m.valuesJson,
            history = m.history + "\n${Values.dateTime(System.currentTimeMillis())} · Xuất lại watermark từ ảnh gốc",
        ))
        enqueue()
    }

    /** @return false khi hết hàng đợi. */
    suspend fun stampNext(): Boolean = withContext(Dispatchers.Default) {
        val m = dao.nextPending() ?: return@withContext false
        val t = SystemClock.elapsedRealtime()
        var src: File? = null
        val dst = storage.temp("jpg")
        progress.value = 0f
        try {
            src = storage.toTemp(Uri.parse(m.originalUri))
            if (storage.freeBytes() < src.length() * 2 + 50_000_000) error("Bộ nhớ gần đầy")
            if (Storage.sha256(src.inputStream()) != m.shaOriginal) error("Ảnh gốc đã bị thay đổi sau khi lưu")
            val cfg = AppJson.decodeFromString<WatermarkConfig>(m.configJson)
            val values = AppJson.decodeFromString<WatermarkValues>(m.valuesJson)
            val r = engine.stamp(src, dst, cfg, values) { p -> progress.value = p; !cancelled }
            val uri = storage.save(Folder.WATERMARK, "${m.name}_WM.jpg", "image/jpeg", dst)
            if (settings.current().lightCopy) {
                val l = storage.temp("jpg")
                engine.lightCopy(dst, l)
                storage.save(Folder.LIGHT, "${m.name}_nhe.jpg", "image/jpeg", l)
                l.delete()
            }
            storage.replace(m.watermarkUri, uri, "${m.name}_WM.jpg")
            // Đọc lại bản ghi: người dùng có thể vừa đánh dấu yêu thích hoặc xóa
            val cur = dao.get(m.id)
            if (cur == null) storage.delete(uri.toString()) else dao.update(cur.copy(
                state = StampState.DONE, watermarkUri = uri.toString(), stampMethod = r.description, error = null,
                shaWatermark = Storage.sha256(dst.inputStream()), sizeWatermark = dst.length(), stampMillis = SystemClock.elapsedRealtime() - t,
            ))
        } catch (_: CancelledTranscodeException) {
            dao.get(m.id)?.let { dao.update(it.copy(state = StampState.CANCELLED)) }
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) { // gồm cả OutOfMemoryError: ảnh gốc vẫn an toàn
            dao.get(m.id)?.let { dao.update(it.copy(state = StampState.FAILED, error = e.message ?: e.javaClass.simpleName)) }
        } finally {
            src?.delete()
            dst.delete()
            progress.value = null
        }
        true
    }

    private fun ext(uri: Uri) = extOf(storage.mime(uri))

    companion object {
        fun payload(code: String, takenAt: Long?, sha: String) = "$code|${takenAt ?: "-"}|$sha"

        fun extOf(mime: String) = when (mime) {
            "image/png" -> "png"; "image/heic" -> "heic"; "image/heif" -> "heif"; "image/webp" -> "webp"
            "image/x-adobe-dng", "image/dng" -> "dng"; else -> "jpg"
        }
    }
}

@HiltWorker
class StampWorker @AssistedInject constructor(
    @Assisted c: Context,
    @Assisted p: WorkerParameters,
    private val pipeline: Pipeline,
) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result {
        while (!isStopped && pipeline.stampNext()) Unit
        return Result.success()
    }
}
