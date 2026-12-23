package com.vtp.shotcamera.data

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Delete
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import androidx.room.Update
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable

object StampState {
    const val NONE = "NONE"           // chỉ lưu ảnh gốc
    const val PENDING = "PENDING"
    const val DONE = "DONE"
    const val FAILED = "FAILED"
    const val CANCELLED = "CANCELLED"
}

/** Nguồn ảnh – luôn hiển thị nguyên văn cho người dùng để không nhầm ảnh nhập với ảnh chụp trực tiếp. */
enum class Source(val label: String) {
    CAMERAX("Chụp trực tiếp (CameraX)"),
    CAMERA2("Chụp trực tiếp (Camera2 độ phân giải tối đa)"),
    HONOR("Nhận trực tiếp từ camera mặc định"),
    HONOR_GALLERY("Lấy từ thư mục camera sau khi mở camera mặc định"),
    SHARED("Nhận qua Chia sẻ"),
    IMPORTED("Nhập từ thư viện"),
    VIDEO("Quay trực tiếp (CameraX)"),
}

enum class TimeSource(val label: String) {
    DEVICE("Giờ thiết bị"),
    DEVICE_CHECKED("Giờ thiết bị, khớp giờ mạng"),
    DEVICE_MISMATCH("Giờ thiết bị, LỆCH giờ mạng"),
    EXIF("Giờ chụp gốc trong EXIF"),
    MANUAL("Người dùng nhập bổ sung"),
    MISSING("Thiếu thời gian chụp"),
}

@Entity(tableName = "media", indices = [Index("takenAt"), Index("projectId")])
@Serializable
data class MediaItem(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val uuid: String,
    val code: String,
    val seq: Int,
    val video: Boolean = false,
    val source: String,
    val name: String,
    val originalUri: String,
    /** false khi ảnh gốc là file của camera HONOR trong DCIM, ứng dụng chỉ tham chiếu. */
    val ownsOriginal: Boolean = true,
    val watermarkUri: String? = null,
    val state: String,
    val error: String? = null,
    val stampMethod: String? = null,
    val createdAt: Long,
    val takenAt: Long?,
    val timeSource: String,
    val lat: Double? = null,
    val lng: Double? = null,
    val accuracy: Float? = null,
    val altitude: Double? = null,
    val heading: Float? = null,
    val address: String? = null,
    val mockLocation: Boolean = false,
    /** Vị trí đọc từ EXIF của ảnh (true) hay từ GPS lúc chụp (false). */
    val locationFromExif: Boolean = false,
    val projectId: Long = 0,
    val project: String = "",
    val site: String = "",
    val workItem: String = "",
    val area: String = "",
    val device: String = "",
    val task: String = "",
    val note: String = "",
    val person: String = "",
    val width: Int = 0,
    val height: Int = 0,
    val sizeOriginal: Long = 0,
    val sizeWatermark: Long = 0,
    val shaOriginal: String = "",
    val shaWatermark: String? = null,
    val signature: String? = null,
    val favorite: Boolean = false,
    val stampMillis: Long = 0,
    /** Cấu hình + dữ liệu watermark tại thời điểm chụp, để xuất lại từ ảnh gốc. */
    val configJson: String = "",
    val valuesJson: String = "",
    val history: String = "",
)

@Entity(tableName = "project")
@Serializable
data class Project(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val site: String = "",
    val investor: String = "",
    val contractor: String = "",
    val subcontractor: String = "",
    val consultant: String = "",
    val items: String = "", // mỗi hạng mục một dòng
    val lat: Double? = null,
    val lng: Double? = null,
    val sort: Int = 0,
    val archived: Boolean = false,
) {
    val display get() = listOf(site, name).filter { it.isNotBlank() }.joinToString(" · ")
    val itemList get() = items.lines().filter { it.isNotBlank() }
}

@Dao
interface VtpDao {
    @Query("SELECT * FROM media ORDER BY COALESCE(takenAt, createdAt) DESC, id DESC")
    fun media(): Flow<List<MediaItem>>

    @Query("SELECT * FROM media WHERE id = :id")
    fun observe(id: Long): Flow<MediaItem?>

    @Query("SELECT * FROM media WHERE id = :id")
    suspend fun get(id: Long): MediaItem?

    @Query("SELECT * FROM media WHERE id IN (:ids)")
    suspend fun getAll(ids: List<Long>): List<MediaItem>

    @Query("SELECT * FROM media WHERE state = 'PENDING' AND video = 0 ORDER BY id LIMIT 1")
    suspend fun nextPending(): MediaItem?

    @Query("SELECT COUNT(*) FROM media WHERE state = 'PENDING'")
    fun pendingCount(): Flow<Int>

    @Query("SELECT originalUri FROM media")
    suspend fun knownOriginals(): List<String>

    @Query("UPDATE media SET state = 'FAILED', error = 'Bị ngắt khi đang tạo video có watermark' WHERE state = 'PENDING' AND video = 1")
    suspend fun failInterruptedVideos()

    @Query("UPDATE media SET state = 'CANCELLED' WHERE state = 'PENDING'")
    suspend fun cancelPending()

    @Insert suspend fun insert(m: MediaItem): Long
    @Update suspend fun update(m: MediaItem)
    @Delete suspend fun delete(m: MediaItem)

    @Query("SELECT * FROM project ORDER BY archived, sort, id")
    fun projects(): Flow<List<Project>>

    @Query("SELECT * FROM project WHERE id = :id")
    suspend fun project(id: Long): Project?

    @Query("SELECT COUNT(*) FROM project")
    suspend fun projectCount(): Int

    @Upsert suspend fun upsert(p: Project): Long
    @Delete suspend fun delete(p: Project)

    @Query("SELECT * FROM media") suspend fun allMedia(): List<MediaItem>
    @Query("SELECT * FROM project") suspend fun allProjects(): List<Project>
}

@Database(entities = [MediaItem::class, Project::class], version = 1, exportSchema = true)
abstract class VtpDb : RoomDatabase() {
    abstract fun dao(): VtpDao
}
