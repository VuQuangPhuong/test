package kyo.sacpin;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;

/**
 * Chạy nền suốt lúc sạc hoặc chờ nguội, kèm thông báo đếm ngược. Nhờ vậy máy không tắt ứng dụng khi
 * người dùng chuyển sang app khác, và dịch vụ tự đổ chuông khi tới giờ.
 */
public class AlarmService extends Service {
    static volatile AlarmService live;
    private static final String CH_RING = "ring", CH_INFO = "info", CH_WAIT = "wait";
    private static final int ID_RING = 1, ID_INFO = 2, ID_WAIT = 3;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private MediaPlayer player;
    private PowerManager.WakeLock lock;
    private Alarms.Item ringing;
    private int oldVolume = -1, startId;

    private final Runnable check = new Runnable() { @Override public void run() { check(); } };
    private final Runnable silence = new Runnable() { @Override public void run() { stopSound(); check(); } };
    private final Runnable timeout = new Runnable() {
        @Override public void run() {
            Alarms.Item i = ringing;
            stopSound();
            if (i != null) { Alarms.log(AlarmService.this, "Hết giờ kêu, chưa ai tắt"); notifyPlain(AlarmService.this, i.title, i.body); }
            check();
        }
    };

    void checkSoon() { handler.post(check); }
    void silenceSoon() { handler.post(silence); }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        live = this;
        channels(this);
        lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sackyo:wait");
        lock.setReferenceCounted(false);
    }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        live = this;
        startId = id;
        if (ringing == null) foreground(ID_WAIT, waiting(Alarms.next(this))); // Android đòi hiện thông báo ngay khi khởi động
        check();
        return START_STICKY;
    }

    @Override public void onTaskRemoved(Intent i) { Alarms.log(this, "Ứng dụng bị vuốt khỏi danh sách gần đây"); }

    @Override public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        stopSound();
        if (lock.isHeld()) lock.release();
        if (live == this) live = null;
        super.onDestroy();
    }

    private void check() {
        handler.removeCallbacks(check);
        Alarms.Item due = Alarms.takeDue(this);
        if (due != null) ring(due);
        Alarms.Item next = Alarms.next(this);
        if (ringing == null) {
            if (next == null) { live = null; stopForeground(true); stopSelf(startId); return; } // có lệnh mới tới thì không dừng
            foreground(ID_WAIT, waiting(next));
        }
        // Giữ CPU thức để canh giờ; tự nhả nếu có gì bất thường
        lock.acquire(120000);
        long left = next == null ? 20000 : next.at - System.currentTimeMillis();
        handler.postDelayed(check, Math.max(100, Math.min(left, 20000)));
    }

    private void ring(Alarms.Item i) {
        stopSound();
        ringing = i;
        foreground(ID_RING, alarm(i));
        getSystemService(NotificationManager.class).cancel(ID_WAIT);
        AudioAttributes attrs = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        String sound = play(attrs), vib = vibrate(attrs);
        Alarms.log(this, "Đổ chuông \"" + i.title + "\", trễ " + (System.currentTimeMillis() - i.at) / 1000 + " giây; " + sound + "; " + vib);
        handler.postDelayed(timeout, i.secs * 1000L);
    }

    private String play(AudioAttributes attrs) {
        AudioManager am = getSystemService(AudioManager.class);
        try { // Âm lượng báo thức quá nhỏ thì nâng tạm, tắt chuông xong trả lại
            int max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM), now = am.getStreamVolume(AudioManager.STREAM_ALARM), want = Math.round(max * 0.7f);
            if (now < want) { am.setStreamVolume(AudioManager.STREAM_ALARM, want, 0); oldVolume = now; }
        } catch (RuntimeException e) { Alarms.log(this, "Không chỉnh được âm lượng: " + e); }
        for (int k = 0; k < 2; k++) {
            MediaPlayer p = new MediaPlayer();
            try {
                p.setAudioAttributes(attrs);
                if (k == 0) {
                    AssetFileDescriptor f = getResources().openRawResourceFd(R.raw.chuong);
                    p.setDataSource(f.getFileDescriptor(), f.getStartOffset(), f.getLength());
                    f.close();
                } else p.setDataSource(this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM));
                p.setLooping(true);
                p.prepare();
                p.start();
                player = p;
                return "tiếng: có, âm lượng " + am.getStreamVolume(AudioManager.STREAM_ALARM) + "/" + am.getStreamMaxVolume(AudioManager.STREAM_ALARM);
            } catch (Exception e) {
                p.release();
                Alarms.log(this, "Lỗi phát tiếng: " + e);
            }
        }
        return "tiếng: LỖI";
    }

    private String vibrate(AudioAttributes attrs) {
        Vibrator v = getSystemService(Vibrator.class);
        if (v == null || !v.hasVibrator()) return "rung: máy không có";
        try {
            v.vibrate(VibrationEffect.createWaveform(new long[]{0, 700, 300, 700, 900}, 0), attrs);
            return "rung: có";
        } catch (RuntimeException e) { return "rung: LỖI " + e; }
    }

    private void stopSound() {
        handler.removeCallbacks(timeout);
        if (player != null) { player.release(); player = null; }
        if (ringing != null) {
            ringing = null;
            Vibrator v = getSystemService(Vibrator.class);
            if (v != null) v.cancel();
            AlarmActivity.closeIfOpen();
        }
        if (oldVolume >= 0) {
            try { getSystemService(AudioManager.class).setStreamVolume(AudioManager.STREAM_ALARM, oldVolume, 0); } catch (RuntimeException e) { Alarms.log(this, "Không trả lại được âm lượng: " + e); }
            oldVolume = -1;
        }
    }

    private void foreground(int id, Notification n) {
        try {
            int media = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
            if (Build.VERSION.SDK_INT >= 34) startForeground(id, n, media | ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else if (Build.VERSION.SDK_INT >= 29) startForeground(id, n, media);
            else startForeground(id, n);
        } catch (RuntimeException e) { Alarms.log(this, "Máy chặn thông báo chạy nền: " + e); }
    }

    private static PendingIntent open(Context c) {
        return PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    }

    private static NotificationManager channels(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        NotificationChannel ring = new NotificationChannel(CH_RING, "Chuông báo sạc", NotificationManager.IMPORTANCE_HIGH);
        ring.setSound(null, null);          // chuông và rung do dịch vụ này phát
        ring.enableVibration(false);
        ring.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        m.createNotificationChannel(ring);
        m.createNotificationChannel(new NotificationChannel(CH_INFO, "Nhắc lại sau chuông", NotificationManager.IMPORTANCE_DEFAULT));
        m.createNotificationChannel(new NotificationChannel(CH_WAIT, "Đang đếm giờ", NotificationManager.IMPORTANCE_LOW));
        return m;
    }

    private Notification.Builder base(String channel, String title, String body) {
        Notification.Builder b = new Notification.Builder(this, channel).setSmallIcon(R.drawable.ic_bolt).setColor(0xff2546f0)
            .setContentTitle(title).setContentText(body).setContentIntent(open(this)).setOngoing(true).setVisibility(Notification.VISIBILITY_PUBLIC);
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b;
    }

    private Notification waiting(Alarms.Item i) {
        if (i == null) return base(CH_WAIT, "Sạc Kyo", "Đang kiểm tra giờ báo").build();
        return base(CH_WAIT, "Sẽ báo lúc " + Alarms.hm(i.at), i.title + ". Đừng tắt ứng dụng này.")
            .setWhen(i.at).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true).setOnlyAlertOnce(true).build();
    }

    private Notification alarm(Alarms.Item i) {
        PendingIntent stop = PendingIntent.getBroadcast(this, 100, new Intent(this, AlarmReceiver.class).setAction(AlarmReceiver.STOP), PendingIntent.FLAG_IMMUTABLE);
        Intent full = new Intent(this, AlarmActivity.class).putExtra("title", i.title).putExtra("body", i.body).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return base(CH_RING, i.title, i.body).setCategory(Notification.CATEGORY_ALARM).setDeleteIntent(stop)
            .setFullScreenIntent(PendingIntent.getActivity(this, 101, full, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE), true)
            .addAction(new Notification.Action.Builder(null, "Tắt chuông", stop).build()).build();
    }

    static void notifyPlain(Context c, String title, String body) {
        channels(c).notify(ID_INFO, new Notification.Builder(c, CH_INFO).setSmallIcon(R.drawable.ic_bolt).setColor(0xff2546f0)
            .setContentTitle(title).setContentText(body).setContentIntent(open(c)).setAutoCancel(true).build());
    }
}
