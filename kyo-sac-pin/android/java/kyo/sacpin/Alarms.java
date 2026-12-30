package kyo.sacpin;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Danh sách giờ báo. Mỗi lần báo có hai đường độc lập: dịch vụ chạy nền tự canh giờ (AlarmService)
 * và báo thức hệ thống (AlarmReceiver). Đường nào tới trước thì kêu, đường sau thấy đã kêu nên bỏ qua.
 */
final class Alarms {
    static final int EARLY = 1, TEST = 9;
    private static final int[] IDS = {1, 2, 3, TEST};
    private static final long LATE_OK = 7200000L, EARLY_OK = 240000L;

    static final class Item {
        int id, secs;
        long at;
        String title, body;
    }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("alarms", 0); }

    static void replaceAll(Context c, String json) {
        prefs(c).edit().putString("list", json).commit();
        refresh(c);
    }

    static void test(Context c) {
        prefs(c).edit().putLong("test", System.currentTimeMillis() + 10000).commit();
        refresh(c);
    }

    static List<Item> items(Context c) {
        List<Item> out = new ArrayList<Item>();
        try {
            JSONArray list = new JSONArray(prefs(c).getString("list", "[]"));
            for (int i = 0; i < list.length(); i++) {
                JSONObject a = list.getJSONObject(i);
                Item it = new Item();
                it.id = a.getInt("id");
                it.at = a.getLong("at");
                it.secs = a.getInt("secs");
                it.title = a.getString("title");
                it.body = a.getString("body");
                out.add(it);
            }
        } catch (Exception e) {
            log(c, "Lỗi đọc danh sách: " + e);
        }
        long t = prefs(c).getLong("test", 0);
        if (t > 0) {
            Item it = new Item();
            it.id = TEST;
            it.at = t;
            it.secs = 30;
            it.title = "Thử chuông";
            it.body = "Chuông và rung đang hoạt động.";
            out.add(it);
        }
        return out;
    }

    private static boolean rung(Context c, Item i) { return prefs(c).getLong("rung" + i.id, 0) == i.at; }

    /** Mục đã tới giờ mà chưa kêu. Đánh dấu ngay, để hai đường báo không kêu hai lần. */
    static synchronized Item takeDue(Context c) {
        long now = System.currentTimeMillis();
        Item best = null;
        SharedPreferences.Editor e = prefs(c).edit();
        for (Item i : items(c)) {
            if (i.at > now || rung(c, i)) continue;
            e.putLong("rung" + i.id, i.at);
            if (now - i.at < (i.id == EARLY ? EARLY_OK : LATE_OK) && (best == null || i.at >= best.at)) best = i;
        }
        e.commit();
        return best;
    }

    /** Mục sắp tới gần nhất, hoặc null. */
    static Item next(Context c) {
        long now = System.currentTimeMillis();
        Item best = null;
        for (Item i : items(c)) if (i.at > now && (best == null || i.at < best.at)) best = i;
        return best;
    }

    private static boolean pending(Context c) {
        long now = System.currentTimeMillis();
        for (Item i : items(c)) if (i.at > now || (!rung(c, i) && now - i.at < LATE_OK)) return true;
        return false;
    }

    /** Đặt lại báo thức hệ thống và bảo đảm dịch vụ canh giờ đang chạy. */
    static void refresh(Context c) {
        AlarmManager m = c.getSystemService(AlarmManager.class);
        for (int id : IDS) {
            PendingIntent p = PendingIntent.getBroadcast(c, id, new Intent(c, AlarmReceiver.class), PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (p != null) { m.cancel(p); p.cancel(); }
        }
        long now = System.currentTimeMillis();
        PendingIntent show = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        for (Item i : items(c)) {
            if (i.at <= now) continue;
            PendingIntent ring = PendingIntent.getBroadcast(c, i.id, new Intent(c, AlarmReceiver.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            try {
                if (Build.VERSION.SDK_INT >= 31 && !m.canScheduleExactAlarms()) m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, i.at, ring);
                else m.setAlarmClock(new AlarmManager.AlarmClockInfo(i.at, show), ring);
            } catch (RuntimeException e) {
                log(c, "Không đặt được báo thức hệ thống: " + e);
            }
        }
        if (pending(c) || AlarmService.live != null) wake(c);
    }

    static void wake(Context c) {
        if (AlarmService.live != null) { AlarmService.live.checkSoon(); return; }
        try {
            c.startForegroundService(new Intent(c, AlarmService.class));
        } catch (RuntimeException e) {
            log(c, "Máy chặn dịch vụ chạy nền: " + e);
            Item i = takeDue(c);
            if (i != null) AlarmService.notifyPlain(c, i.title, i.body);
        }
    }

    static void silence() { if (AlarmService.live != null) AlarmService.live.silenceSoon(); }

    // Nhật ký ngắn để tìm lỗi trên máy thật
    static synchronized void log(Context c, String s) {
        String line = new SimpleDateFormat("dd/MM HH:mm:ss", Locale.US).format(new Date()) + "  " + s;
        String all = line + "\n" + prefs(c).getString("log", "");
        String[] l = all.split("\n");
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < Math.min(40, l.length); i++) b.append(l[i]).append('\n');
        prefs(c).edit().putString("log", b.toString()).commit();
    }

    static String log(Context c) { return prefs(c).getString("log", ""); }

    static String hm(long t) { return new SimpleDateFormat("HH:mm", Locale.US).format(new Date(t)); }
}
