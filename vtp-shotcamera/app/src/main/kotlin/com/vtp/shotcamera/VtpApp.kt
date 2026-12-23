package com.vtp.shotcamera

import android.app.Application
import android.content.Context
import androidx.hilt.work.HiltWorkerFactory
import androidx.room.Room
import androidx.work.Configuration
import com.vtp.shotcamera.data.Project
import com.vtp.shotcamera.data.SettingsRepository
import com.vtp.shotcamera.data.Storage
import com.vtp.shotcamera.data.VtpDao
import com.vtp.shotcamera.data.VtpDb
import com.vtp.shotcamera.imaging.Pipeline
import com.vtp.shotcamera.watermark.Templates
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.HiltAndroidApp
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

@HiltAndroidApp
class VtpApp : Application(), Configuration.Provider {
    @Inject lateinit var workerFactory: HiltWorkerFactory
    @Inject lateinit var settings: SettingsRepository
    @Inject lateinit var dao: VtpDao
    @Inject lateinit var scope: CoroutineScope
    @Inject lateinit var pipeline: Pipeline
    @Inject lateinit var storage: Storage

    override val workManagerConfiguration get() = Configuration.Builder().setWorkerFactory(workerFactory).build()

    override fun onCreate() {
        super.onCreate()
        scope.launch(Dispatchers.IO) {
            firstRun()
            storage.clearTemp()
            dao.failInterruptedVideos()
            // Làm tiếp các ảnh chưa đóng dấu xong từ lần chạy trước
            if (dao.nextPending() != null) pipeline.enqueue()
            if (!settings.current().showOriginals) pipeline.hideOriginals()
        }
    }

    private suspend fun firstRun() {
        if (settings.current().initialized) return
        val seed = settings.seed()
        if (dao.projectCount() == 0) seed.projects.forEachIndexed { i, p ->
            dao.upsert(Project(name = p.name, site = p.site, items = p.items.joinToString("\n"), sort = i))
        }
        settings.update {
            it.copy(initialized = true, developer = seed.developer, profile = seed.profile, templates = Templates.all, activeTemplate = "site")
        }
    }
}

@Module
@InstallIn(SingletonComponent::class)
object AppModule {
    @Provides @Singleton
    fun scope(): CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    @Provides @Singleton
    fun db(@ApplicationContext c: Context): VtpDb = Room.databaseBuilder(c, VtpDb::class.java, "vtp.db").build()

    @Provides
    fun dao(db: VtpDb): VtpDao = db.dao()
}
