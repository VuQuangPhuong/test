package com.vtp.music.download

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import android.util.Log
import androidx.core.net.toUri
import com.vtp.music.audio.AudioConverter
import com.vtp.music.audio.ConvertException
import com.vtp.music.audio.Tagger
import com.vtp.music.audio.Tags
import com.vtp.music.data.MediaFiles
import com.vtp.music.data.MusicDao
import com.vtp.music.data.SettingsRepository
import com.vtp.music.data.Song
import com.vtp.music.data.Task
import com.vtp.music.data.TaskDao
import com.vtp.music.data.TaskError
import com.vtp.music.data.TaskStatus
import com.vtp.music.data.TaskStatus.*
import com.vtp.music.domain.Links
import com.vtp.music.domain.Names
import com.vtp.music.domain.OutputFormat
import com.vtp.music.domain.RemoteTrack
import com.vtp.music.domain.SourceInfo
import com.vtp.music.source.HttpDownloader
import com.vtp.music.source.HttpStatusException
import com.vtp.music.source.NotMediaException
import com.vtp.music.source.SourceRegistry
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.supervisorScope
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import java.io.File
import java.io.FileInputStream
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import javax.inject.Inject
import javax.inject.Singleton

/** Tiến độ tức thời, chỉ giữ trong bộ nhớ. */
data class Live(val done: Long = 0, val total: Long = -1, val bytesPerSec: Long = 0, val fraction: Float? = null) {
    val etaSec: Long? get() = if (total > 0 && bytesPerSec > 0) (total - done) / bytesPerSec else null
}

sealed interface Submit {
    data class Added(val taskId: Long) : Submit
    data class SongExists(val song: Song) : Submit
    data class TaskExists(val task: Task) : Submit
}

@Singleton
class TaskEngine @Inject constructor(
    @ApplicationContext private val context: Context,
    private val tasks: TaskDao,
    private val music: MusicDao,
    private val files: MediaFiles,
    private val converter: AudioConverter,
    private val settings: SettingsRepository,
    private val sources: SourceRegistry,
    private val client: OkHttpClient,
    private val scheduler: TaskScheduler,
    private val notifier: Notifier,
    private val scope: CoroutineScope,
) {
    val live = MutableStateFlow<Map<Long, Live>>(emptyMap())
    private val downloader = HttpDownloader(client)
    private val jobs = ConcurrentHashMap<Long, Job>()
    private val lock = Mutex()
    /** Tiến trình nền chỉ chạy sau khi hàng đợi đã được khôi phục và file tạm mồ côi đã được dọn. */
    private val ready = CompletableDeferred<Unit>()
    private val connectivity = context.getSystemService(ConnectivityManager::class.java)

    // ---- Nhận yêu cầu ----

    suspend fun submitLink(url: String, info: SourceInfo? = null, track: RemoteTrack? = null, title: String? = null, format: OutputFormat? = null, force: Boolean = false): Submit {
        val key = if (track != null && info != null && info.tracks.size > 1) Links.key(track.url) else Links.key(url)
        if (!force) music.songBySource(key)?.let { if (files.exists(it.uri)) return Submit.SongExists(it) }
        tasks.pending(key)?.let { return Submit.TaskExists(it) }
        val s = settings.now()
        val status = when {
            info != null && !info.downloadable -> WAITING_SOURCE
            !online(s.wifiOnly) -> WAITING_NETWORK
            track == null -> ANALYZING
            else -> QUEUED
        }
        var t = Task(sourceUrl = url, sourceKey = key, videoId = Links.youtubeId(url), format = format ?: s.format, status = status, force = force, createdAt = System.currentTimeMillis())
        if (info != null) t = t.with(info, track)
        if (title != null) t = t.copy(title = title)
        val id = tasks.insert(t)
        if (status != WAITING_SOURCE) scheduler.network(s.wifiOnly)
        return Submit.Added(id)
    }

    /**
     * Nhập file có sẵn. File gốc chỉ được đọc, không bao giờ bị sửa hay xóa.
     * [transient] = quyền đọc sẽ mất khi activity đóng (nhận qua Chia sẻ) nên phải chép tạm ngay.
     */
    suspend fun submitFiles(uris: List<Uri>, transient: Boolean): Int = withContext(Dispatchers.IO) {
        ready.await()
        val s = settings.now()
        var n = 0
        for (uri in uris) {
            val key = "file:$uri"
            if (tasks.pending(key) != null) continue
            val name = displayName(uri)
            val keep = !transient && persist(uri)
            val id = tasks.insert(Task(sourceKey = key, localUri = uri.toString().takeIf { keep }, fileName = name, format = s.format, status = if (keep) WAITING_CONVERT else ANALYZING, createdAt = System.currentTimeMillis()))
            n++
            if (!keep) stage(id, uri)
        }
        scheduler.convert()
        n
    }

    /** Gắn file nhạc của người dùng cho một link đang chờ nguồn; giữ tiêu đề và ảnh bìa của link. */
    suspend fun attach(taskId: Long, uri: Uri) = withContext(Dispatchers.IO) {
        val keep = persist(uri)
        mutate(taskId) { it.copy(localUri = uri.toString().takeIf { keep }, status = if (keep) WAITING_CONVERT else ANALYZING, error = null, errorDetail = null) }
        if (!keep) stage(taskId, uri)
        scheduler.convert()
    }

    private fun persist(uri: Uri) = try {
        context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION); true
    } catch (_: SecurityException) { false }

    /** Chép tạm trong phạm vi tiến trình ứng dụng, khi quyền đọc còn hiệu lực. */
    private suspend fun stage(id: Long, uri: Uri) {
        val f = File(files.workDir, "$id.src")
        try {
            val size = context.contentResolver.openFileDescriptor(uri, "r")?.use { it.statSize } ?: -1
            if (size > 0 && files.freeBytes() < size + RESERVE) throw NoSpace()
            (context.contentResolver.openInputStream(uri) ?: throw IOException("Không mở được file")).use { i -> f.outputStream().use { i.copyTo(it, 1 shl 16) } }
            mutate(id) { it.copy(tempPath = f.path, status = WAITING_CONVERT) }
        } catch (e: Exception) {
            f.delete()
            if (e is CancellationException) throw e
            fail(id, if (isNoSpace(e)) TaskError.NO_SPACE else TaskError.FILE_GONE, e.message)
        }
    }

    private fun displayName(uri: Uri): String? = runCatching {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    }.getOrNull() ?: uri.lastPathSegment?.substringAfterLast('/')

    // ---- Điều khiển ----

    suspend fun pause(id: Long) {
        mutate(id) { if (it.status in setOf(QUEUED, DOWNLOADING, ANALYZING, WAITING_NETWORK) && it.sourceUrl.isNotEmpty()) it.copy(status = PAUSED) else null }
        jobs[id]?.cancel()
    }

    suspend fun resume(id: Long) = retry(id)

    suspend fun retry(id: Long) {
        val s = settings.now()
        mutate(id) {
            if (it.status !in setOf(PAUSED, FAILED, WAITING_SOURCE)) return@mutate null
            val ready = it.localUri != null || (it.tempPath != null && it.total >= 0 && File(it.tempPath).length() == it.total && it.downloaded == it.total)
            it.copy(status = when { ready -> WAITING_CONVERT; it.sourceUrl.isEmpty() -> FAILED; online(s.wifiOnly) -> QUEUED; else -> WAITING_NETWORK }, attempts = 0, error = if (!ready && it.sourceUrl.isEmpty()) TaskError.FILE_GONE else null, errorDetail = null)
        }
        scheduler.network(s.wifiOnly); scheduler.convert()
    }

    /** Hủy và xóa dữ liệu tạm. Không động tới file gốc hoặc file đã hoàn tất. */
    suspend fun cancel(id: Long) {
        val t = lock.withLock { tasks.get(id)?.also { tasks.delete(id) } } ?: return
        jobs[id]?.let { it.cancel(); it.join() }
        t.tempPath?.let { File(it).delete() }
        File(files.workDir, "$id.src").delete()
        live.update { it - id }
    }

    suspend fun rename(id: Long, title: String) = mutate(id) { it.copy(title = title.trim().ifEmpty { it.title }) }
    suspend fun clearHistory() = tasks.clearCompleted()

    suspend fun onNetworkRuleChanged() { scheduler.network(settings.now().wifiOnly, replace = true) }

    /** Khôi phục hàng đợi sau khi ứng dụng bị đóng hoặc điện thoại khởi động lại. */
    suspend fun recover() = withContext(Dispatchers.IO) {
        try { restoreStates() } finally { ready.complete(Unit) }
        val s = settings.now()
        if (tasks.byStatus(NETWORK_STATES).any { it.sourceUrl.isNotEmpty() }) scheduler.network(s.wifiOnly)
        if (tasks.byStatus(listOf(WAITING_CONVERT)).isNotEmpty()) scheduler.convert()
    }

    private suspend fun restoreStates() {
        for (t in tasks.allNow()) {
                when (t.status) {
                DOWNLOADING -> tasks.move(t.id, listOf(DOWNLOADING), QUEUED)
                CONVERTING, TAGGING -> tasks.move(t.id, listOf(CONVERTING, TAGGING), WAITING_CONVERT)
                ANALYZING -> if (t.sourceUrl.isEmpty()) fail(t.id, TaskError.FILE_GONE, null)
                else -> Unit
            }
        }
        val used = tasks.allNow().filter { it.status != COMPLETED }.mapNotNullTo(HashSet()) { it.tempPath }
        files.workDir.listFiles()?.filter { it.path !in used }?.forEach { it.delete() }
    }

    // ---- Chạy nền: phân tích + tải ----

    /** Worker mới phải đợi worker cũ dừng hẳn, nếu không nó sẽ thấy hàng đợi trống và bỏ sót bài. */
    private val networkLock = Mutex()

    /** Trả về true nếu còn việc phải chờ mạng. */
    suspend fun runNetwork(): Boolean = networkLock.withLock {
        ready.await()
        val deferred = ConcurrentHashMap.newKeySet<Long>()
        val workers = settings.now().parallel
        supervisorScope {
            repeat(workers) {
                launch {
                    while (true) {
                        val t = lock.withLock {
                            tasks.byStatus(NETWORK_STATES).firstOrNull { it.sourceUrl.isNotEmpty() && it.localUri == null && it.id !in deferred && !jobs.containsKey(it.id) }
                                ?.also { jobs[it.id] = Job() } // giữ chỗ
                        } ?: break
                        // launch con riêng để Tạm dừng một bài không làm dừng cả hàng đợi.
                        val job = this@supervisorScope.launch { if (!download(t.id)) deferred += t.id }
                        jobs[t.id] = job
                        // finally: mất mạng thì WorkManager hủy cả worker; không gỡ dấu ở đây thì bài này sẽ không bao giờ được chạy lại.
                        try { job.join() } finally { jobs.remove(t.id); live.update { it - t.id } }
                    }
                }
            }
        }
        deferred.isNotEmpty()
    }

    /** false = phải đợi mạng rồi làm lại. */
    private suspend fun download(id: Long): Boolean {
        while (true) {
            try {
                downloadOnce(id)
                return true
            } catch (e: CancellationException) {
                withContext(NonCancellable) { lock.withLock { tasks.move(id, listOf(ANALYZING, DOWNLOADING, QUEUED), WAITING_NETWORK) } }
                throw e
            } catch (e: Exception) {
                Log.w(TAG, "download $id", e)
                val code = (e as? HttpStatusException)?.code
                when {
                    isNoSpace(e) -> { fail(id, TaskError.NO_SPACE, null); return true }
                    e is NotMediaException -> { fail(id, TaskError.NOT_MEDIA, e.message); return true }
                    code == 404 || code == 410 -> { fail(id, TaskError.NOT_FOUND, e.message); return true }
                    code == 401 || code == 403 || code == 451 -> { fail(id, TaskError.ACCESS_RESTRICTED, e.message); return true }
                    e !is IOException -> { fail(id, TaskError.UNKNOWN, e.toString()); return true }
                    !online(settings.now().wifiOnly) -> { mutate(id) { if (it.status == PAUSED) null else it.copy(status = WAITING_NETWORK) }; return false }
                }
                val attempts = (tasks.get(id) ?: return true).attempts + 1
                mutate(id) { it.copy(attempts = attempts) }
                if (attempts >= MAX_ATTEMPTS) { fail(id, if (code != null) TaskError.HTTP else TaskError.NETWORK, e.message); return true }
                delay(2_000L shl (attempts - 1))
            }
        }
    }

    private suspend fun downloadOnce(id: Long) {
        var t = tasks.get(id) ?: return
        if (t.downloadUrl == null) {
            mutate(id) { if (it.status == PAUSED) null else it.copy(status = ANALYZING) }
            val info = sources.analyze(t.sourceUrl)
            if (!info.downloadable) {
                mutate(id) { if (it.status == PAUSED) null else it.with(info, null).copy(status = WAITING_SOURCE) }
                tasks.get(id)?.let { notifier.needsSource(it) }
                return
            }
            mutate(id) { it.with(info, info.tracks.first()) }
            // Một link chứa nhiều bài (album): mỗi bài là một tác vụ riêng.
            for (extra in info.tracks.drop(1)) submitLink(t.sourceUrl, info, extra, format = t.format)
            t = tasks.get(id) ?: return
        }
        if (mutate(id) { if (it.status in NETWORK_STATES) it.copy(status = DOWNLOADING) else null } == null) return
        val file = File(files.workDir, "$id.src")
        if (t.tempPath == null) mutate(id) { it.copy(tempPath = file.path) }
        val remaining = if (t.total > 0) t.total - file.length() else 0
        if (files.freeBytes() < remaining + RESERVE) throw NoSpace()
        var mark = System.nanoTime(); var markBytes = file.length(); var speed = 0.0; var saved = mark
        downloader.download(t.downloadUrl!!, file, t.validator, t.fileName, onStart = { r ->
            if (r.total > 0 && files.freeBytes() < r.total - file.length() + RESERVE) throw NoSpace()
            markBytes = -1
            mutate(id) { it.copy(validator = r.validator, total = r.total) }
        }) { done, total ->
            if (markBytes < 0) markBytes = done
            val now = System.nanoTime()
            if (now - mark >= 400_000_000 || done == total) {
                val dt = (now - mark) / 1e9
                if (dt > 0.05) { val v = (done - markBytes) / dt; speed = if (speed == 0.0) v else speed * 0.7 + v * 0.3 }
                mark = now; markBytes = done
                live.update { it + (id to Live(done, total, speed.toLong(), if (total > 0) done.toFloat() / total else null)) }
                if (now - saved > 2_000_000_000 || done == total) { saved = now; tasks.progress(id, done, total) }
            }
        }
        val size = file.length()
        mutate(id) { if (it.status == DOWNLOADING) it.copy(status = WAITING_CONVERT, downloaded = size, total = size) else it.copy(downloaded = size, total = size) }
        scheduler.convert()
    }

    // ---- Chạy nền: chuyển đổi (mỗi lúc một bài để hạn chế nóng máy) ----

    private val convertLock = Mutex()

    suspend fun runConvert() = convertLock.withLock {
        ready.await()
        supervisorScope {
            while (true) {
                val t = lock.withLock { tasks.byStatus(listOf(WAITING_CONVERT)).firstOrNull() } ?: break
                val job = launch(Dispatchers.IO) { convert(t.id) }
                jobs[t.id] = job
                try { job.join() } finally { jobs.remove(t.id); live.update { it - t.id } }
            }
        }
    }

    private suspend fun convert(id: Long) {
        val out = File(files.workDir, "$id.out")
        val ctx = kotlin.coroutines.coroutineContext
        try {
            val t = mutate(id) { if (it.status == WAITING_CONVERT) it.copy(status = CONVERTING, error = null, errorDetail = null) else null } ?: return
            live.update { it + (id to Live(fraction = 0f)) }
            openSource(t).use { pfd ->
                val size = pfd.statSize
                val contentId = MediaFiles.contentId(size, { ParcelFileDescriptor.AutoCloseInputStream(openSource(t)) }, FileInputStream(pfd.fileDescriptor).channel)
                if (!t.force) music.songByContent(contentId)?.takeIf { files.exists(it.uri) }?.let { dup ->
                    // Gắn link nguồn cho bài đã có, thay vì tạo thêm một file giống hệt.
                    if (dup.sourceKey == null && t.sourceUrl.isNotEmpty()) music.update(dup.copy(sourceKey = t.sourceKey, sourceUrl = t.sourceUrl))
                    mutate(id) { it.copy(status = COMPLETED, duplicate = true, resultSongId = dup.id, title = it.title ?: dup.title) }
                    t.tempPath?.let { p -> File(p).delete() }
                    return
                }
                val probe = converter.probe(pfd)
                val estimate = t.format.estimateBytes(probe.durationMs, size)
                if (files.freeBytes() < estimate * 2 + RESERVE) throw NoSpace()
                var last = 0L
                val r = converter.convert(pfd, probe, out, t.format, { f ->
                    val now = System.nanoTime()
                    if (now - last > 200_000_000 || f >= 1f) { last = now; live.update { it + (id to Live(fraction = f)) } }
                }) { ctx.ensureActive() }

                mutate(id) { if (it.status == CONVERTING) it.copy(status = TAGGING, sourceBitrate = probe.bitrate, durationMs = r.durationMs) else null } ?: return
                val cur = tasks.get(id) ?: return
                val s = settings.now()
                val raw = cur.title ?: probe.title ?: cur.fileName?.let(Names::baseName) ?: "VTP Music"
                val title = if (s.cleanTitle) Names.clean(raw) else raw
                val picture = cur.thumbnailUrl?.let { sources.image(client, it) } ?: embedded(pfd)
                val cover = picture?.let(files::normalizeCover)
                val tags = Tags(title, cur.artist ?: probe.artist, cur.album ?: probe.album, probe.albumArtist, cur.year ?: probe.year, probe.genre, cur.sourceUrl.ifEmpty { null }, null, cover)
                val tagged = File(files.workDir, "$id.${r.ext}")
                if (!out.renameTo(tagged)) throw IOException("Không đổi tên được file tạm")
                try {
                    val embeddedTags = Tagger.supports(r.codec, r.ext) && runCatching { Tagger.write(tagged, r.codec, tags) }.onFailure { Log.w(TAG, "tag $id", it) }.isSuccess
                    ctx.ensureActive()
                    val stored = files.save(tagged, Names.fileName(title, r.ext), r.mime, s.folder, title)
                    val now = System.currentTimeMillis()
                    val song = Song(
                        uri = stored.uri, fileName = stored.fileName, folder = stored.folder, title = title, artist = tags.artist.orEmpty(), album = tags.album.orEmpty(),
                        albumArtist = tags.albumArtist.orEmpty(), year = tags.year.orEmpty(), genre = tags.genre.orEmpty(), durationMs = r.durationMs, sizeBytes = stored.size,
                        codec = r.codec, bitrate = r.bitrate, sampleRate = r.sampleRate, channels = r.channels, sourceUrl = tags.sourceUrl,
                        sourceKey = cur.sourceKey.takeIf { cur.sourceUrl.isNotEmpty() }, sourceBitrate = probe.bitrate, contentId = contentId, dateAdded = now, downloaded = true,
                        coverPath = if (cover != null && !embeddedTags) files.storeCover(cover) else null,
                        lufs = r.lufs, peak = r.peak, analyzed = r.reencoded,
                    )
                    val songId = withContext(NonCancellable) { insertSong(song) }
                    if (s.keepTemp && cur.tempPath != null && cur.sourceUrl.isNotEmpty()) runCatching { keepOriginal(File(cur.tempPath), cur.fileName ?: "$title.bin") }
                    withContext(NonCancellable) { mutate(id) { it.copy(status = COMPLETED, resultSongId = songId, title = title) } }
                    cur.tempPath?.let { File(it).delete() }
                    notifier.completed(title)
                } finally { tagged.delete() }
            }
        } catch (e: CancellationException) {
            withContext(NonCancellable) { lock.withLock { tasks.move(id, listOf(CONVERTING, TAGGING), WAITING_CONVERT) } }
            throw e
        } catch (e: Throwable) {
            Log.w(TAG, "convert $id", e)
            fail(id, when {
                isNoSpace(e) -> TaskError.NO_SPACE
                e is ConvertException -> TaskError.valueOf(e.error.name)
                e is java.io.FileNotFoundException || e is SecurityException -> TaskError.FILE_GONE
                e is IOException -> TaskError.STORAGE
                else -> TaskError.UNKNOWN
            }, e.cause?.message ?: e.message)
            notifier.failed(tasks.get(id)?.displayTitle.orEmpty())
        } finally { out.delete(); File(files.workDir, "$id.stream").delete() }
    }

    /** Bộ quét MediaStore có thể đã thêm file này trước; khi đó cập nhật thay vì chèn trùng. */
    private suspend fun insertSong(song: Song): Long {
        repeat(3) {
            music.songByUri(song.uri)?.let { old ->
                music.update(song.copy(id = old.id, favorite = old.favorite, playCount = old.playCount, lastPlayed = old.lastPlayed)); return old.id
            }
            try { return music.insert(song) } catch (_: android.database.sqlite.SQLiteConstraintException) { }
        }
        throw IOException("Không thêm được vào thư viện")
    }

    private fun openSource(t: Task): ParcelFileDescriptor {
        t.tempPath?.let { return ParcelFileDescriptor.open(File(it), ParcelFileDescriptor.MODE_READ_ONLY) }
        val pfd = context.contentResolver.openFileDescriptor((t.localUri ?: throw java.io.FileNotFoundException()).toUri(), "r") ?: throw java.io.FileNotFoundException()
        val seekable = pfd.statSize >= 0 && try { Os.lseek(pfd.fileDescriptor, 0, OsConstants.SEEK_CUR); true } catch (_: ErrnoException) { false }
        if (seekable) return pfd
        // File trên đám mây (Drive...) chỉ đọc tuần tự: chép tạm về máy.
        pfd.close()
        val f = File(files.workDir, "${t.id}.stream")
        if (!f.exists()) context.contentResolver.openInputStream(t.localUri.toUri())!!.use { i -> f.outputStream().use { i.copyTo(it) } }
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    private fun embedded(pfd: ParcelFileDescriptor): ByteArray? {
        val r = android.media.MediaMetadataRetriever()
        return try { r.setDataSource(pfd.fileDescriptor, 0, pfd.statSize); r.embeddedPicture } catch (_: Exception) { null } finally { r.release() }
    }

    private fun keepOriginal(f: File, name: String) {
        val v = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, name)
            put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/VTP Music")
        }
        val uri = context.contentResolver.insert(MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v) ?: return
        context.contentResolver.openOutputStream(uri)!!.use { o -> f.inputStream().use { it.copyTo(o) } }
    }

    // ---- Tiện ích ----

    private suspend fun mutate(id: Long, change: (Task) -> Task?): Task? = lock.withLock {
        tasks.get(id)?.let(change)?.also { tasks.update(it) }
    }

    private suspend fun fail(id: Long, e: TaskError, detail: String?) { mutate(id) { if (it.status == PAUSED) null else it.copy(status = FAILED, error = e, errorDetail = detail) } }

    fun online(wifiOnly: Boolean): Boolean {
        val c = connectivity.getNetworkCapabilities(connectivity.activeNetwork ?: return false) ?: return false
        return c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) && (!wifiOnly || c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED))
    }

    private fun Task.with(i: SourceInfo, r: RemoteTrack?): Task = copy(
        sourceUrl = i.sourceUrl, providerId = i.providerId, videoId = i.videoId, channel = i.channel, thumbnailUrl = i.thumbnailUrl,
        title = title ?: r?.title ?: i.title.takeIf { i.tracks.size <= 1 }, artist = r?.artist ?: i.artist, album = r?.album, year = r?.year,
        downloadUrl = r?.url, fileName = r?.fileName, total = r?.sizeBytes ?: -1, durationMs = r?.durationMs ?: 0, sourceBitrate = r?.bitrate ?: 0,
        error = i.denial?.let { TaskError.valueOf(it.name) },
    )

    private class NoSpace : IOException("Hết dung lượng")

    private fun isNoSpace(e: Throwable?): Boolean =
        e is NoSpace || (e as? ErrnoException)?.errno == OsConstants.ENOSPC || (e?.message?.contains("ENOSPC") == true) || (e?.cause != null && e.cause !== e && isNoSpace(e.cause))

    companion object {
        private const val TAG = "VtpTasks"
        private const val MAX_ATTEMPTS = 4
        const val RESERVE = 50L shl 20
        val NETWORK_STATES = listOf(ANALYZING, WAITING_NETWORK, QUEUED)
    }
}
