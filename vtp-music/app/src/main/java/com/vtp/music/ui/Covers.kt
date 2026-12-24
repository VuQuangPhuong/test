package com.vtp.music.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.shape.RoundedCornerShape
import coil3.ImageLoader
import coil3.compose.AsyncImage
import coil3.decode.DataSource
import coil3.decode.ImageSource
import coil3.fetch.FetchResult
import coil3.fetch.Fetcher
import coil3.fetch.SourceFetchResult
import coil3.key.Keyer
import coil3.request.Options
import com.vtp.music.data.MediaFiles
import com.vtp.music.data.Song
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okio.Buffer
import java.io.File

/** Ảnh bìa của bài hát: bìa riêng do người dùng đặt, nếu không có thì đọc bìa nhúng trong file. */
data class SongCover(val uri: String, val coverPath: String?, val version: Long)

fun Song.cover() = SongCover(uri, coverPath, dateModified + sizeBytes)

class SongCoverKeyer : Keyer<SongCover> {
    override fun key(data: SongCover, options: Options) = "cover:${data.uri}:${data.coverPath}:${data.version}"
}

class SongCoverFetcher(private val data: SongCover, private val options: Options, private val files: MediaFiles) : Fetcher {
    override suspend fun fetch(): FetchResult? {
        val bytes = withContext(Dispatchers.IO) {
            data.coverPath?.let { p -> File(p).takeIf { it.exists() }?.readBytes() } ?: files.embeddedCover(data.uri)
        } ?: throw NoCover()
        return SourceFetchResult(ImageSource(Buffer().write(bytes), options.fileSystem), null, DataSource.DISK)
    }
    class NoCover : Exception("no cover")
    class Factory(private val files: MediaFiles) : Fetcher.Factory<SongCover> {
        override fun create(data: SongCover, options: Options, imageLoader: ImageLoader) = SongCoverFetcher(data, options, files)
    }
}

@Composable
fun Cover(model: Any?, size: Dp?, modifier: Modifier = Modifier, shape: Shape = RoundedCornerShape(10.dp), icon: Dp = 24.dp) {
    var loaded by remember(model) { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    Box(
        (if (size != null) modifier.size(size) else modifier).clip(shape).background(Brush.linearGradient(listOf(c.surfaceContainerHighest, c.surfaceContainerHigh))),
        contentAlignment = Alignment.Center,
    ) {
        if (!loaded) Icon(Icons.Rounded.MusicNote, null, Modifier.size(icon), tint = c.primary.copy(alpha = 0.7f))
        if (model != null) AsyncImage(model, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop, onSuccess = { loaded = true })
    }
}
