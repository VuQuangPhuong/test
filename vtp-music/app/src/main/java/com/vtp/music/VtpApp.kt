package com.vtp.music

import android.app.Application
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.os.LocaleListCompat
import androidx.hilt.work.HiltWorkerFactory
import androidx.work.Configuration
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.request.crossfade
import com.vtp.music.data.LibraryRepository
import com.vtp.music.data.MediaFiles
import com.vtp.music.download.TaskEngine
import com.vtp.music.ui.SongCoverFetcher
import com.vtp.music.ui.SongCoverKeyer
import dagger.hilt.android.HiltAndroidApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltAndroidApp
class VtpApp : Application(), Configuration.Provider, SingletonImageLoader.Factory {
    @Inject lateinit var workerFactory: HiltWorkerFactory
    @Inject lateinit var engine: TaskEngine
    @Inject lateinit var library: LibraryRepository
    @Inject lateinit var files: MediaFiles
    @Inject lateinit var scope: CoroutineScope

    override val workManagerConfiguration get() = Configuration.Builder().setWorkerFactory(workerFactory).build()

    override fun onCreate() {
        super.onCreate()
        scope.launch { engine.recover() }
        scope.launch { runCatching { library.rescan() } }
    }

    override fun newImageLoader(context: PlatformContext) = ImageLoader.Builder(context)
        .components { add(SongCoverKeyer()); add(SongCoverFetcher.Factory(files)) }.crossfade(200).build()

    companion object {
        fun setLanguage(tag: String) = AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags(tag))
    }
}
