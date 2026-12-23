package com.vtp.shotcamera.data

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.security.MessageDigest
import javax.inject.Inject
import javax.inject.Singleton

enum class Folder(val path: String) {
    ORIGINAL("${Environment.DIRECTORY_PICTURES}/VTPShotCamera/Original"),
    WATERMARK("${Environment.DIRECTORY_PICTURES}/VTPShotCamera/Watermark"),
    LIGHT("${Environment.DIRECTORY_PICTURES}/VTPShotCamera/Light"),
    COLLAGE("${Environment.DIRECTORY_PICTURES}/VTPShotCamera/Collage"),
    VIDEO("${Environment.DIRECTORY_MOVIES}/VTPShotCamera"),
    REPORT("${Environment.DIRECTORY_DOCUMENTS}/VTPShotCamera/Reports"),
    BACKUP("${Environment.DIRECTORY_DOCUMENTS}/VTPShotCamera/Backup"),
}

/** Ghi file qua MediaStore (Scoped Storage), không cần quyền truy cập toàn bộ bộ nhớ. */
@Singleton
class Storage @Inject constructor(@param:ApplicationContext val context: Context) {
    private val cr get() = context.contentResolver

    fun save(folder: Folder, name: String, mime: String, write: (OutputStream) -> Unit): Uri {
        val collection = when (folder) {
            Folder.VIDEO -> MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            Folder.REPORT, Folder.BACKUP -> MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            else -> MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        }
        val uri = cr.insert(collection, ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, mime)
            put(MediaStore.MediaColumns.RELATIVE_PATH, folder.path)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }) ?: error("Không tạo được file $name")
        try {
            cr.openOutputStream(uri, "w")!!.use(write)
            cr.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
            return uri
        } catch (e: Throwable) {
            cr.delete(uri, null, null)
            throw e
        }
    }

    fun save(folder: Folder, name: String, mime: String, file: File) = save(folder, name, mime) { o ->
        file.inputStream().use { it.copyTo(o, 1 shl 17) }
    }

    /** Mở byte gốc; với ảnh MediaStore yêu cầu bản không bị Android xóa GPS khỏi EXIF nếu có quyền. */
    fun open(uri: Uri): InputStream {
        if (uri.authority == MediaStore.AUTHORITY) {
            try {
                return cr.openInputStream(MediaStore.setRequireOriginal(uri))!!
            } catch (_: Exception) {
                // Chưa có quyền ACCESS_MEDIA_LOCATION hoặc URI của Photo Picker
            }
        }
        return cr.openInputStream(uri) ?: error("Không mở được ảnh")
    }

    fun toTemp(uri: Uri, ext: String = "jpg"): File =
        temp(ext).also { f -> open(uri).use { i -> f.outputStream().use { i.copyTo(it, 1 shl 17) } } }

    fun temp(ext: String, dir: String = "work"): File =
        File(context.cacheDir, dir).apply { mkdirs() }.let { File.createTempFile("vtp", ".$ext", it) }

    fun exists(uri: String): Boolean = runCatching {
        cr.openFileDescriptor(Uri.parse(uri), "r")!!.use { true }
    }.getOrDefault(false)

    fun delete(uri: String) = runCatching { cr.delete(Uri.parse(uri), null, null) > 0 }.getOrDefault(false)

    /** Xóa bản cũ sau khi bản mới đã lưu xong, rồi trả lại đúng tên (MediaStore thêm " (1)" khi hai bản cùng tồn tại). */
    fun replace(old: String?, new: Uri, name: String) {
        if (old == null || old == new.toString() || !delete(old)) return
        if (displayName(new) != name) runCatching { cr.update(new, ContentValues().apply { put(MediaStore.MediaColumns.DISPLAY_NAME, name) }, null, null) }
    }

    fun displayName(uri: Uri): String? = runCatching {
        cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    }.getOrNull()

    fun mime(uri: Uri): String = cr.getType(uri) ?: "image/jpeg"

    fun freeBytes(): Long = context.cacheDir.usableSpace

    /** Ảnh mới xuất hiện trong DCIM kể từ [since], tức ảnh vừa chụp bằng camera của máy. */
    fun newCameraPhotos(since: Long): List<Uri> {
        val base = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val out = ArrayList<Uri>()
        cr.query(
            base, arrayOf(MediaStore.Images.Media._ID),
            "${MediaStore.Images.Media.DATE_ADDED} >= ? AND ${MediaStore.Images.Media.RELATIVE_PATH} LIKE ? AND ${MediaStore.Images.Media.DATE_MODIFIED} <= ?",
            // Camera có thể ghi ảnh rồi xử lý và ghi lại; chỉ nhận khi file đã yên 3 giây
            arrayOf((since / 1000 - 1).toString(), "DCIM/%", (System.currentTimeMillis() / 1000 - 3).toString()),
            "${MediaStore.Images.Media._ID} ASC",
        )?.use { c -> while (c.moveToNext()) out += Uri.withAppendedPath(base, c.getLong(0).toString()) }
        return out
    }

    /** Vài ảnh mới nhất trong DCIM, để biết camera máy lưu ảnh dạng gì. */
    fun latestCameraPhotos(n: Int): List<Uri> {
        val base = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val out = ArrayList<Uri>()
        cr.query(base, arrayOf(MediaStore.Images.Media._ID), "${MediaStore.Images.Media.RELATIVE_PATH} LIKE ?", arrayOf("DCIM/%"), "${MediaStore.Images.Media.DATE_ADDED} DESC")
            ?.use { c -> while (out.size < n && c.moveToNext()) out += Uri.withAppendedPath(base, c.getLong(0).toString()) }
        return out
    }

    /**
     * Dọn file tạm sót lại từ lần chạy bị ngắt; bỏ qua file mới vì có thể đang được xử lý.
     * Ảnh/video đã chụp mà chưa kịp lưu (ứng dụng bị tắt giữa chừng) được chuyển vào thư viện máy, không xóa.
     * @return số file cứu được.
     */
    fun clearTemp(now: Long = System.currentTimeMillis()): Int {
        var rescued = 0
        File(context.cacheDir, "capture").listFiles()?.filter { it.lastModified() < now - 600_000 }?.forEach { f ->
            val name = "KHOI_PHUC_${f.lastModified()}"
            val ok = f.length() == 0L || runCatching {
                if (f.extension == "mp4") save(Folder.VIDEO, "$name.mp4", "video/mp4", f) else save(Folder.ORIGINAL, "$name.jpg", "image/jpeg", f)
                rescued++
            }.isSuccess
            if (ok) f.delete()
        }
        for (d in listOf("work", "share")) File(context.cacheDir, d).listFiles()?.filter { it.lastModified() < now - 3_600_000 }?.forEach { it.delete() }
        return rescued
    }

    companion object {
        fun sha256(input: InputStream): String {
            val md = MessageDigest.getInstance("SHA-256")
            val buf = ByteArray(1 shl 17)
            input.use { while (true) { val n = it.read(buf); if (n < 0) break; md.update(buf, 0, n) } }
            return md.digest().joinToString("") { "%02x".format(it) }
        }

        private val MARKS = Regex("\\p{Mn}+")

        /** "Cống Bến Mẫu" → "CONGBENMAU" để đặt tên file. */
        fun slug(s: String): String = java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD)
            .replace(MARKS, "").replace('đ', 'd').replace('Đ', 'D')
            .uppercase().filter { it in 'A'..'Z' || it in '0'..'9' }.take(24)
    }
}
