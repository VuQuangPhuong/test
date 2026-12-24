package com.vtp.music.data

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import androidx.room.Transaction
import androidx.room.Update
import androidx.room.Upsert
import com.vtp.music.domain.Codec
import com.vtp.music.domain.Links
import com.vtp.music.domain.OutputFormat
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "songs", indices = [Index("uri", unique = true), Index("sourceKey"), Index("contentId")])
data class Song(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val uri: String,
    val fileName: String,
    val folder: String,
    val title: String,
    val artist: String = "",
    val album: String = "",
    val albumArtist: String = "",
    val year: String = "",
    val genre: String = "",
    val durationMs: Long = 0,
    val sizeBytes: Long = 0,
    val codec: Codec = Codec.OTHER,
    val bitrate: Int = 0,
    val sampleRate: Int = 0,
    val channels: Int = 0,
    val sourceUrl: String? = null,
    val sourceKey: String? = null,
    val sourceBitrate: Int = 0,
    val contentId: String? = null,
    val dateAdded: Long = 0,
    val dateModified: Long = 0,
    val downloaded: Boolean = false,
    val favorite: Boolean = false,
    val playCount: Int = 0,
    val lastPlayed: Long = 0,
    val lyrics: String? = null,
    val coverPath: String? = null,
    val lufs: Float? = null,
    val peak: Float = 0f,
    val analyzed: Boolean = false,
)

@Entity(tableName = "playlists")
data class Playlist(@PrimaryKey(autoGenerate = true) val id: Long = 0, val name: String, val createdAt: Long)

@Entity(
    tableName = "playlist_songs", primaryKeys = ["playlistId", "songId"], indices = [Index("songId")],
    foreignKeys = [
        ForeignKey(Playlist::class, ["id"], ["playlistId"], onDelete = ForeignKey.CASCADE),
        ForeignKey(Song::class, ["id"], ["songId"], onDelete = ForeignKey.CASCADE),
    ],
)
data class PlaylistSong(val playlistId: Long, val songId: Long, val position: Int)

enum class TaskStatus { ANALYZING, WAITING_NETWORK, WAITING_SOURCE, QUEUED, DOWNLOADING, PAUSED, WAITING_CONVERT, CONVERTING, TAGGING, COMPLETED, FAILED }

enum class TaskError {
    NETWORK, HTTP, NO_SPACE, NOT_AUDIO, CORRUPT, UNSUPPORTED, ENCODER, STORAGE, FILE_GONE,
    YOUTUBE_NO_LICENSED_DOWNLOAD, NOT_MEDIA, ACCESS_RESTRICTED, NOT_FOUND, UNKNOWN
}

@Entity(tableName = "tasks", indices = [Index("sourceKey")])
data class Task(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    /** Đường dẫn người dùng đưa vào, hoặc rỗng khi nhập file trên máy. */
    val sourceUrl: String = "",
    val sourceKey: String,
    val providerId: String? = null,
    val videoId: String? = null,
    /** Địa chỉ tải thật do nhà cung cấp trả về. */
    val downloadUrl: String? = null,
    /** File trên máy do người dùng chọn. Không bao giờ bị xóa. */
    val localUri: String? = null,
    /** File tạm do ứng dụng tạo ra trong filesDir/work. */
    val tempPath: String? = null,
    val fileName: String? = null,
    val title: String? = null,
    val artist: String? = null,
    val album: String? = null,
    val year: String? = null,
    val channel: String? = null,
    val thumbnailUrl: String? = null,
    val durationMs: Long = 0,
    val sourceBitrate: Int = 0,
    val format: OutputFormat,
    val status: TaskStatus,
    val downloaded: Long = 0,
    val total: Long = -1,
    val validator: String? = null,
    val attempts: Int = 0,
    val error: TaskError? = null,
    val errorDetail: String? = null,
    /** Trùng với bài đã có: không tạo file thứ hai. */
    val duplicate: Boolean = false,
    val force: Boolean = false,
    @ColumnInfo(index = true) val resultSongId: Long? = null,
    val createdAt: Long,
) {
    val displayTitle get() = title ?: fileName ?: Links.decode(sourceUrl)
}

@Entity(tableName = "eq_profiles")
data class EqProfile(@PrimaryKey val deviceKey: String, val label: String, val json: String)

@Dao
interface MusicDao {
    @Query("SELECT * FROM songs") fun songs(): Flow<List<Song>>
    @Query("SELECT * FROM songs") suspend fun songsNow(): List<Song>
    @Query("SELECT * FROM songs WHERE id = :id") suspend fun song(id: Long): Song?
    @Query("SELECT * FROM songs WHERE id IN (:ids)") suspend fun songsByIds(ids: List<Long>): List<Song>
    @Query("SELECT * FROM songs WHERE uri = :uri") suspend fun songByUri(uri: String): Song?
    @Query("SELECT * FROM songs WHERE sourceKey = :key LIMIT 1") suspend fun songBySource(key: String): Song?
    @Query("SELECT * FROM songs WHERE contentId = :id LIMIT 1") suspend fun songByContent(id: String): Song?
    @Insert suspend fun insert(song: Song): Long
    @Insert(onConflict = OnConflictStrategy.IGNORE) suspend fun insertAll(songs: List<Song>)
    @Update suspend fun update(song: Song)
    @Update suspend fun updateAll(songs: List<Song>)
    @Query("DELETE FROM songs WHERE id IN (:ids)") suspend fun deleteSongs(ids: List<Long>)
    @Query("UPDATE songs SET favorite = :fav WHERE id IN (:ids)") suspend fun setFavorite(ids: List<Long>, fav: Boolean)
    @Query("UPDATE songs SET lastPlayed = :at WHERE id = :id") suspend fun markPlayed(id: Long, at: Long)
    @Query("UPDATE songs SET playCount = playCount + 1 WHERE id = :id") suspend fun countPlay(id: Long)
    @Query("UPDATE songs SET lyrics = :lyrics WHERE id = :id") suspend fun setLyrics(id: Long, lyrics: String?)
    @Query("UPDATE songs SET lufs = :lufs, peak = :peak, analyzed = 1 WHERE id = :id") suspend fun setLoudness(id: Long, lufs: Float?, peak: Float)

    @Query("SELECT * FROM playlists ORDER BY name COLLATE NOCASE") fun playlists(): Flow<List<Playlist>>
    @Query("SELECT * FROM playlists") suspend fun playlistsNow(): List<Playlist>
    @Query("SELECT * FROM playlist_songs ORDER BY position") fun playlistSongs(): Flow<List<PlaylistSong>>
    @Query("SELECT * FROM playlist_songs WHERE playlistId = :id ORDER BY position") suspend fun playlistSongsNow(id: Long): List<PlaylistSong>
    @Insert suspend fun insert(p: Playlist): Long
    @Query("UPDATE playlists SET name = :name WHERE id = :id") suspend fun renamePlaylist(id: Long, name: String)
    @Query("DELETE FROM playlists WHERE id = :id") suspend fun deletePlaylist(id: Long)
    @Query("DELETE FROM playlist_songs WHERE playlistId = :id") suspend fun clearPlaylist(id: Long)
    @Query("DELETE FROM playlist_songs WHERE playlistId = :id AND songId IN (:songs)") suspend fun removeFromPlaylist(id: Long, songs: List<Long>)
    @Insert(onConflict = OnConflictStrategy.IGNORE) suspend fun insertPlaylistSongs(items: List<PlaylistSong>)

    @Transaction
    suspend fun addToPlaylist(id: Long, songs: List<Long>) {
        val start = (playlistSongsNow(id).maxOfOrNull { it.position } ?: -1) + 1
        insertPlaylistSongs(songs.mapIndexed { i, s -> PlaylistSong(id, s, start + i) })
    }

    @Transaction
    suspend fun setPlaylistOrder(id: Long, songs: List<Long>) {
        clearPlaylist(id)
        insertPlaylistSongs(songs.mapIndexed { i, s -> PlaylistSong(id, s, i) })
    }

    @Query("SELECT * FROM eq_profiles") fun eqProfiles(): Flow<List<EqProfile>>
    @Query("SELECT * FROM eq_profiles") suspend fun eqProfilesNow(): List<EqProfile>
    @Query("SELECT * FROM eq_profiles WHERE deviceKey = :key") suspend fun eqProfile(key: String): EqProfile?
    @Upsert suspend fun upsert(p: EqProfile)
}

@Dao
interface TaskDao {
    @Query("SELECT * FROM tasks ORDER BY createdAt DESC, id DESC") fun all(): Flow<List<Task>>
    @Query("SELECT * FROM tasks ORDER BY createdAt, id") suspend fun allNow(): List<Task>
    @Query("SELECT * FROM tasks WHERE status IN (:s) ORDER BY createdAt, id") suspend fun byStatus(s: List<TaskStatus>): List<Task>
    @Query("SELECT * FROM tasks WHERE id = :id") suspend fun get(id: Long): Task?
    @Query("SELECT * FROM tasks WHERE sourceKey = :key AND status != 'COMPLETED' LIMIT 1") suspend fun pending(key: String): Task?
    @Insert suspend fun insert(t: Task): Long
    @Update suspend fun update(t: Task)
    @Query("UPDATE tasks SET downloaded = :done, total = :total WHERE id = :id") suspend fun progress(id: Long, done: Long, total: Long)
    /** Chuyển trạng thái có điều kiện, để lệnh Tạm dừng/Hủy của người dùng không bị tiến trình nền ghi đè. */
    @Query("UPDATE tasks SET status = :to WHERE id = :id AND status IN (:from)") suspend fun move(id: Long, from: List<TaskStatus>, to: TaskStatus): Int
    @Query("DELETE FROM tasks WHERE id = :id") suspend fun delete(id: Long)
    @Query("DELETE FROM tasks WHERE status = 'COMPLETED'") suspend fun clearCompleted()
}

@Database(entities = [Song::class, Playlist::class, PlaylistSong::class, Task::class, EqProfile::class], version = 1)
abstract class VtpDatabase : RoomDatabase() {
    abstract fun music(): MusicDao
    abstract fun tasks(): TaskDao
}
