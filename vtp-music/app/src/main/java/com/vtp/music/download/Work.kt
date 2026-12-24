package com.vtp.music.download

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.hilt.work.HiltWorker
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.vtp.music.MainActivity
import com.vtp.music.R
import com.vtp.music.data.Task
import com.vtp.music.data.TaskDao
import com.vtp.music.data.TaskStatus
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton

/** WorkManager giữ hàng đợi qua khởi động lại máy và tự chạy khi có mạng; không có việc thì không có tiến trình nền. */
@Singleton
class TaskScheduler @Inject constructor(@ApplicationContext private val context: Context) {
    fun network(wifiOnly: Boolean, replace: Boolean = false) {
        val req = OneTimeWorkRequestBuilder<NetworkWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(if (wifiOnly) NetworkType.UNMETERED else NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.LINEAR, 10, TimeUnit.SECONDS).build()
        WorkManager.getInstance(context).enqueueUniqueWork("vtp-network", if (replace) ExistingWorkPolicy.REPLACE else ExistingWorkPolicy.APPEND_OR_REPLACE, req)
    }

    fun convert() {
        WorkManager.getInstance(context).enqueueUniqueWork("vtp-convert", ExistingWorkPolicy.APPEND_OR_REPLACE, OneTimeWorkRequestBuilder<ConvertWorker>().build())
    }
}

@Singleton
class Notifier @Inject constructor(@ApplicationContext private val context: Context) {
    private val nm = context.getSystemService(NotificationManager::class.java)

    init {
        nm.createNotificationChannel(NotificationChannel(PROGRESS, context.getString(R.string.channel_progress), NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel(RESULT, context.getString(R.string.channel_result), NotificationManager.IMPORTANCE_LOW))
    }

    private fun open() = PendingIntent.getActivity(
        context, 1, Intent(context, MainActivity::class.java).setAction(MainActivity.ACTION_TASKS).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    fun progress(title: String, text: String, fraction: Float?) = NotificationCompat.Builder(context, PROGRESS)
        .setSmallIcon(R.drawable.ic_stat_vtp).setContentTitle(title).setContentText(text).setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
        .setProgress(100, ((fraction ?: 0f) * 100).toInt(), fraction == null).setContentIntent(open()).build()

    fun update(id: Int, title: String, text: String, fraction: Float?) = nm.notify(id, progress(title, text, fraction))

    private fun result(tag: String, title: String, text: String) = nm.notify(tag, 30, NotificationCompat.Builder(context, RESULT)
        .setSmallIcon(R.drawable.ic_stat_vtp).setContentTitle(title).setContentText(text).setAutoCancel(true).setContentIntent(open()).build())

    fun completed(title: String) = result("done", context.getString(R.string.notif_done), title)
    fun failed(title: String) = result("fail", context.getString(R.string.notif_failed), title)
    fun needsSource(t: Task) = result("src${t.id}", context.getString(R.string.notif_needs_source), t.displayTitle)

    companion object { const val PROGRESS = "progress"; const val RESULT = "result" }
}

abstract class TaskWorker(context: Context, params: WorkerParameters, private val notifier: Notifier, private val engine: TaskEngine, private val tasks: TaskDao) : CoroutineWorker(context, params) {
    abstract val notificationId: Int
    abstract val fgsType: Int
    abstract val states: List<TaskStatus>

    override suspend fun getForegroundInfo() = ForegroundInfo(notificationId, notifier.progress(applicationContext.getString(R.string.app_name), applicationContext.getString(R.string.notif_preparing), null), fgsType)

    protected suspend fun <T> withProgress(block: suspend () -> T): T = coroutineScope {
        // Khi được gọi lại lúc ứng dụng ở nền, Android có thể từ chối foreground service; WorkManager vẫn cho chạy theo lượt.
        val fg = try { setForeground(getForegroundInfo()); true } catch (_: IllegalStateException) { false }
        val job = launch {
            while (fg) {
                val t = tasks.byStatus(states).firstOrNull()
                if (t != null) {
                    val l = engine.live.value[t.id]
                    val label = applicationContext.getString(if (t.status == TaskStatus.DOWNLOADING || t.status == TaskStatus.ANALYZING) R.string.status_DOWNLOADING else R.string.status_CONVERTING)
                    val pct = l?.fraction?.let { " ${(it * 100).toInt()}%" }.orEmpty()
                    notifier.update(notificationId, t.displayTitle, label + pct, l?.fraction)
                }
                delay(1_000)
            }
        }
        try { block() } finally { job.cancel() }
    }
}

@HiltWorker
class NetworkWorker @AssistedInject constructor(@Assisted context: Context, @Assisted params: WorkerParameters, notifier: Notifier, private val engine: TaskEngine, private val dao: TaskDao) : TaskWorker(context, params, notifier, engine, dao) {
    override val notificationId = 11
    override val fgsType = ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
    override val states = listOf(TaskStatus.DOWNLOADING, TaskStatus.ANALYZING)
    override suspend fun doWork(): Result {
        if (dao.byStatus(TaskEngine.NETWORK_STATES).isEmpty()) return Result.success()
        return if (withProgress { engine.runNetwork() }) Result.retry() else Result.success()
    }
}

@HiltWorker
class ConvertWorker @AssistedInject constructor(@Assisted context: Context, @Assisted params: WorkerParameters, notifier: Notifier, private val engine: TaskEngine, private val dao: TaskDao) : TaskWorker(context, params, notifier, engine, dao) {
    override val notificationId = 12
    override val fgsType = if (Build.VERSION.SDK_INT >= 35) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING else ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
    override val states = listOf(TaskStatus.CONVERTING, TaskStatus.TAGGING)
    override suspend fun doWork(): Result {
        if (dao.byStatus(listOf(TaskStatus.WAITING_CONVERT)).isNotEmpty()) withProgress { engine.runConvert() }
        return Result.success()
    }
}
