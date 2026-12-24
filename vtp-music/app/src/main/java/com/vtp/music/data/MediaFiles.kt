package com.vtp.music.data

import android.Manifest
import android.app.PendingIntent
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.MediaStore
import androidx.core.net.toUri
import com.vtp.music.domain.Codec
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import javax.inject.Inject
import javax.inject.Singleton

data class StoredFile(val uri: String, val fileName: String, val folder: String, val size: Long)

/** Mọi thao tác với file nhạc trong bộ nhớ dùng chung, qua MediaStore và Scoped Storage. */
@Singleton
class MediaFiles @Inject constructor(@ApplicationContext private val context: Context) {
    private val resolver = context.contentResolver
    private val collection = MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)

    val workDir get() = File(context.filesDir, "work").apply { mkdirs() }
    private val coverDir get() = File(context.filesDir, "covers").apply { mkdirs() }

    val readPermission = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO else Manifest.permission.READ_EXTERNAL_STORAGE
    fun canReadAll() = context.checkSelfPermission(readPermission) == PackageManager.PERMISSION_GRANTED

    fun freeBytes() = StatFs(context.filesDir.path).availableBytes

    /** Chép file đã hoàn tất vào Music/[folder]. File chỉ hiện ra khi chép xong nguyên vẹn. */
    fun save(file: File, displayName: String, mime: String, folder: String, title: String): StoredFile {
        val values = ContentValues().apply {
            put(MediaStore.Audio.Media.DISPLAY_NAME, displayName)
            put(MediaStore.Audio.Media.MIME_TYPE, mime)
            put(MediaStore.Audio.Media.RELATIVE_PATH, listOf(Environment.DIRECTORY_MUSIC, folder).filter { it.isNotBlank() }.joinToString("/"))
            put(MediaStore.Audio.Media.TITLE, title)
            put(MediaStore.Audio.Media.IS_MUSIC, 1)
            put(MediaStore.Audio.Media.IS_PENDING, 1)
        }
        val uri = resolver.insert(collection, values) ?: throw IOException("MediaStore từ chối tạo file")
        try {
            resolver.openFileDescriptor(uri, "w")!!.use { pfd ->
                java.io.FileOutputStream(pfd.fileDescriptor).use { out -> file.inputStream().use { it.copyTo(out, 1 shl 16) }; out.fd.sync() }
            }
            resolver.update(uri, ContentValues().apply { put(MediaStore.Audio.Media.IS_PENDING, 0) }, null, null)
            resolver.query(uri, arrayOf(MediaStore.Audio.Media.DISPLAY_NAME, MediaStore.Audio.Media.RELATIVE_PATH), null, null, null)!!.use {
                if (!it.moveToFirst()) throw IOException("File vừa lưu không tồn tại")
                val size = resolver.openFileDescriptor(uri, "r")!!.use { p -> p.statSize }
                if (size != file.length()) throw IOException("File lưu không đủ dung lượng")
                return StoredFile(uri.toString(), it.getString(0), it.getString(1).orEmpty().trimEnd('/'), size)
            }
        } catch (e: Exception) { runCatching { resolver.delete(uri, null, null) }; throw e }
    }

    fun scan(): List<Song> {
        val m = MediaStore.Audio.Media.IS_MUSIC
        val cols = arrayOf(
            MediaStore.Audio.Media._ID, MediaStore.Audio.Media.DISPLAY_NAME, MediaStore.Audio.Media.RELATIVE_PATH, MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST, MediaStore.Audio.Media.ALBUM, MediaStore.Audio.Media.YEAR, MediaStore.Audio.Media.DURATION,
            MediaStore.Audio.Media.SIZE, MediaStore.Audio.Media.MIME_TYPE, MediaStore.Audio.Media.DATE_ADDED, MediaStore.Audio.Media.DATE_MODIFIED,
        )
        val out = ArrayList<Song>()
        resolver.query(collection, cols, "$m != 0", null, null)?.use { c ->
            while (c.moveToNext()) {
                fun s(i: Int) = c.getString(i)?.takeIf { it != MediaStore.UNKNOWN_STRING }.orEmpty()
                val name = s(1)
                val folder = s(2).trimEnd('/')
                val dur = c.getLong(7); val size = c.getLong(8)
                out += Song(
                    uri = ContentUris.withAppendedId(collection, c.getLong(0)).toString(), fileName = name, folder = folder,
                    title = s(3).ifEmpty { name.substringBeforeLast('.') }, artist = s(4),
                    // Android dùng tên thư mục làm album khi file không có thẻ album.
                    album = s(5).takeIf { it != folder.substringAfterLast('/') }.orEmpty(),
                    year = c.getInt(6).takeIf { it > 0 }?.toString().orEmpty(), durationMs = dur, sizeBytes = size,
                    codec = codec(s(9), name), bitrate = if (dur > 0) (size * 8000 / dur).toInt() else 0,
                    dateAdded = c.getLong(10) * 1000, dateModified = c.getLong(11),
                )
            }
        }
        return out
    }

    private fun codec(mime: String, name: String) = when (name.substringAfterLast('.').lowercase()) {
        "mp3" -> Codec.MP3; "m4a", "aac" -> Codec.AAC; "flac" -> Codec.FLAC; "opus" -> Codec.OPUS; "wav" -> Codec.PCM
        else -> if ("mpeg" in mime) Codec.MP3 else Codec.OTHER
    }

    fun exists(uri: String) = runCatching { resolver.openFileDescriptor(uri.toUri(), "r")?.use { true } }.getOrNull() == true

    /** Sửa file tại chỗ thông qua bản sao tạm: chỉ ghi đè khi [edit] thành công. Ném SecurityException nếu cần xin quyền. */
    fun edit(song: Song, edit: (File) -> Unit): Long {
        val uri = song.uri.toUri()
        resolver.openFileDescriptor(uri, "rw")!!.close() // kiểm tra quyền trước khi làm việc nặng
        val tmp = File(workDir, "edit-${song.id}.${song.fileName.substringAfterLast('.')}")
        try {
            resolver.openInputStream(uri)!!.use { i -> tmp.outputStream().use { i.copyTo(it) } }
            edit(tmp)
            resolver.openFileDescriptor(uri, "rwt")!!.use { pfd ->
                java.io.FileOutputStream(pfd.fileDescriptor).use { out -> tmp.inputStream().use { it.copyTo(out) }; out.fd.sync() }
            }
            return tmp.length()
        } finally { tmp.delete() }
    }

    /** Xóa file; trả về yêu cầu xác nhận của hệ thống nếu file không do ứng dụng tạo. */
    fun delete(songs: List<Song>): Pair<List<Song>, PendingIntent?> {
        val done = ArrayList<Song>(); val blocked = ArrayList<Song>()
        for (s in songs) {
            try { resolver.delete(s.uri.toUri(), null, null); if (exists(s.uri)) blocked += s else done += s }
            catch (_: SecurityException) { blocked += s }
        }
        val ask = if (blocked.isNotEmpty() && Build.VERSION.SDK_INT >= 30) MediaStore.createDeleteRequest(resolver, blocked.map { it.uri.toUri() }) else null
        return done to ask
    }

    fun writeRequest(songs: List<Song>): PendingIntent? =
        if (Build.VERSION.SDK_INT >= 30) MediaStore.createWriteRequest(resolver, songs.map { it.uri.toUri() }) else null

    fun embeddedCover(uri: String): ByteArray? {
        val r = MediaMetadataRetriever()
        return try { r.setDataSource(context, uri.toUri()); r.embeddedPicture } catch (_: Exception) { null } finally { r.release() }
    }

    /** Chuẩn hóa ảnh bìa về JPEG tối đa 1000 px để nhúng vào file nhạc. */
    fun normalizeCover(data: ByteArray): ByteArray? {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(data, 0, data.size, o)
        val big = maxOf(o.outWidth, o.outHeight)
        if (big <= 0) return null
        if (big <= 1000 && o.outMimeType == "image/jpeg") return data
        val bmp = BitmapFactory.decodeByteArray(data, 0, data.size, BitmapFactory.Options().apply { inSampleSize = Integer.highestOneBit(maxOf(1, big / 1000)) }) ?: return null
        val k = minOf(1f, 1000f / maxOf(bmp.width, bmp.height))
        val scaled = if (k < 1f) Bitmap.createScaledBitmap(bmp, (bmp.width * k).toInt().coerceAtLeast(1), (bmp.height * k).toInt().coerceAtLeast(1), true) else bmp
        return ByteArrayOutputStream().also { scaled.compress(Bitmap.CompressFormat.JPEG, 90, it) }.toByteArray()
    }

    fun storeCover(jpeg: ByteArray): String {
        val f = File(coverDir, "${sha(jpeg).take(24)}.jpg")
        if (!f.exists()) f.writeBytes(jpeg)
        return f.path
    }

    fun readBytes(uri: Uri, limit: Int = 20 shl 20): ByteArray? = runCatching {
        resolver.openInputStream(uri)?.use { i ->
            val out = ByteArrayOutputStream(); val b = ByteArray(1 shl 16)
            while (true) { val n = i.read(b); if (n < 0) break; out.write(b, 0, n); if (out.size() > limit) return null }
            out.toByteArray()
        }
    }.getOrNull()

    companion object {
        private fun sha(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }

        /** Mã nhận diện file: kích thước + 1 MB đầu + 1 MB cuối. Nhanh kể cả với video nhiều GB. */
        fun contentId(size: Long, open: () -> InputStream, seekable: java.nio.channels.FileChannel? = null): String {
            val md = MessageDigest.getInstance("SHA-256")
            md.update(size.toString().toByteArray())
            val mb = 1 shl 20
            val b = ByteArray(mb)
            fun fill(i: InputStream): Int { var n = 0; while (n < mb) { val r = i.read(b, n, mb - n); if (r < 0) break; n += r }; return n }
            open().use { md.update(b, 0, fill(it)) }
            if (seekable != null && size > 2L * mb) {
                val bb = java.nio.ByteBuffer.wrap(b); var pos = size - mb
                while (bb.hasRemaining()) { val n = seekable.read(bb, pos); if (n < 0) break; pos += n }
                md.update(b, 0, bb.position())
            }
            return md.digest().joinToString("") { "%02x".format(it) }
        }
    }
}
