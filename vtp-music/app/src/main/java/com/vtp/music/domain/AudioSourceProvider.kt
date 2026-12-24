package com.vtp.music.domain

/** Một bản ghi có thể tải trực tiếp. */
data class RemoteTrack(
    val url: String,
    val fileName: String,
    val title: String? = null,
    val artist: String? = null,
    val album: String? = null,
    val year: String? = null,
    val mimeType: String? = null,
    val sizeBytes: Long = -1,
    val durationMs: Long = 0,
    val bitrate: Int = 0,
    val resumable: Boolean = false,
)

data class SourceInfo(
    val providerId: String,
    val sourceUrl: String,
    val sourceKey: String,
    val title: String? = null,
    val artist: String? = null,
    val channel: String? = null,
    val thumbnailUrl: String? = null,
    val videoId: String? = null,
    /** Rỗng nghĩa là nhà cung cấp không cho phép ứng dụng tải. */
    val tracks: List<RemoteTrack> = emptyList(),
    val denial: Denial? = null,
) {
    val downloadable get() = tracks.isNotEmpty()
}

enum class Denial { YOUTUBE_NO_LICENSED_DOWNLOAD, NOT_MEDIA, ACCESS_RESTRICTED, NOT_FOUND }

/**
 * Điểm mở rộng nguồn nhạc. Thêm nguồn mới: cài đặt interface này rồi đăng ký trong AppModule.
 * [analyze] ném IOException khi lỗi mạng (sẽ thử lại) và trả [SourceInfo.denial] khi nguồn không cho tải.
 */
interface AudioSourceProvider {
    val id: String
    fun canHandle(url: String): Boolean
    suspend fun analyze(url: String): SourceInfo
}
