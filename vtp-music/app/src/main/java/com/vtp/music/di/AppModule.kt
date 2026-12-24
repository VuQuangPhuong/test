package com.vtp.music.di

import android.content.Context
import androidx.room.Room
import com.vtp.music.data.VtpDatabase
import com.vtp.music.playback.Levels
import com.vtp.music.source.AndroidRemoteProbe
import com.vtp.music.source.DirectProvider
import com.vtp.music.source.InternetArchiveProvider
import com.vtp.music.source.SourceRegistry
import com.vtp.music.source.YouTubeProvider
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object AppModule {
    @Provides @Singleton fun scope(): CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    @Provides @Singleton fun db(@ApplicationContext c: Context): VtpDatabase = Room.databaseBuilder(c, VtpDatabase::class.java, "vtp.db").build()
    @Provides fun music(db: VtpDatabase) = db.music()
    @Provides fun tasks(db: VtpDatabase) = db.tasks()

    /** Không có CookieJar: ứng dụng không lưu cookie của bất kỳ trang nào. */
    @Provides @Singleton fun http(): OkHttpClient = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build()

    @Provides @Singleton fun levels() = Levels()

    /** Thứ tự ưu tiên; thêm nguồn mới ở đây. DirectProvider nhận mọi link còn lại nên đứng cuối. */
    @Provides @Singleton fun sources(client: OkHttpClient) =
        SourceRegistry(listOf(YouTubeProvider(client), InternetArchiveProvider(client), DirectProvider(client, AndroidRemoteProbe())))
}
