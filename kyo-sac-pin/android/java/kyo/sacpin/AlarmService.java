package kyo.sacpin;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;

/** Đổ chuông và rung lặp lại tới khi người dùng tắt hoặc hết giờ. */
public class AlarmService extends Service {
    private static final String CH_RING = "ring", CH_INFO = "info";
    private static final int ID_RING = 1, ID_INFO = 2;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private MediaPlayer player;
    private PowerManager.WakeLock lock;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent i, int flags, int startId) {
        final String title = text(i, "title", "Sạc Kyo"), body = text(i, "body", "");
        int secs = i == null ? 60 : i.getIntExtra("secs", 60);
        Notification n = build(title, body);
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID_RING, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(ID_RING, n);

        silence();
        lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sackyo:ring");
        lock.acquire(secs * 1000L + 5000);
        AudioAttributes attrs = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        play(attrs);
        Vibrator v = getSystemService(Vibrator.class);
        if (v != null && v.hasVibrator()) v.vibrate(VibrationEffect.createWaveform(new long[]{0, 700, 300, 700, 900}, 0), attrs);

        handler.removeCallbacksAndMessages(null);
        handler.postDelayed(new Runnable() {
            @Override public void run() { notifyPlain(AlarmService.this, title, body); stopSelf(); }
        }, secs * 1000L);
        return START_NOT_STICKY;
    }

    private void play(AudioAttributes attrs) {
        int[] types = {RingtoneManager.TYPE_ALARM, RingtoneManager.TYPE_RINGTONE, RingtoneManager.TYPE_NOTIFICATION};
        for (int t : types) {
            Uri u = RingtoneManager.getDefaultUri(t);
            if (u == null) continue;
            MediaPlayer p = new MediaPlayer();
            try {
                p.setAudioAttributes(attrs);
                p.setDataSource(this, u);
                p.setLooping(true);
                p.prepare();
                p.start();
                player = p;
                return;
            } catch (Exception e) {
                p.release();
            }
        }
    }

    private void silence() {
        if (player != null) { player.release(); player = null; }
        Vibrator v = getSystemService(Vibrator.class);
        if (v != null) v.cancel();
        if (lock != null && lock.isHeld()) lock.release();
        lock = null;
    }

    @Override public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        silence();
        AlarmActivity.closeIfOpen();
        super.onDestroy();
    }

    private static String text(Intent i, String k, String or) {
        String s = i == null ? null : i.getStringExtra(k);
        return s == null ? or : s;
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
        return m;
    }

    private Notification build(String title, String body) {
        channels(this);
        PendingIntent stop = PendingIntent.getBroadcast(this, 100, new Intent(this, AlarmReceiver.class).setAction(AlarmReceiver.STOP), PendingIntent.FLAG_IMMUTABLE);
        Intent full = new Intent(this, AlarmActivity.class).putExtra("title", title).putExtra("body", body).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Notification.Builder b = new Notification.Builder(this, CH_RING)
            .setSmallIcon(R.drawable.ic_bolt).setColor(0xff2546f0).setContentTitle(title).setContentText(body)
            .setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(true)
            .setContentIntent(open(this)).setDeleteIntent(stop)
            .setFullScreenIntent(PendingIntent.getActivity(this, 101, full, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE), true)
            .addAction(new Notification.Action.Builder(null, "Tắt chuông", stop).build());
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    static void notifyPlain(Context c, String title, String body) {
        channels(c).notify(ID_INFO, new Notification.Builder(c, CH_INFO).setSmallIcon(R.drawable.ic_bolt).setColor(0xff2546f0)
            .setContentTitle(title).setContentText(body).setContentIntent(open(c)).setAutoCancel(true).build());
    }
}
