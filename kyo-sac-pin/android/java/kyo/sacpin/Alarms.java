package kyo.sacpin;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/** Đặt và khôi phục báo thức hệ thống. Danh sách lưu lại để đặt lại sau khi khởi động máy. */
final class Alarms {
    static final int MAX_ID = 3, TEST_ID = 9;
    private static final String PREFS = "alarms", LIST = "list";

    static void replaceAll(Context c, String json) {
        c.getSharedPreferences(PREFS, 0).edit().putString(LIST, json).apply();
        for (int id = 1; id <= MAX_ID; id++) cancel(c, id);
        apply(c, json, false);
    }

    static void restore(Context c) {
        apply(c, c.getSharedPreferences(PREFS, 0).getString(LIST, "[]"), true);
    }

    private static void apply(Context c, String json, boolean ringMissed) {
        long now = System.currentTimeMillis();
        try {
            JSONArray list = new JSONArray(json);
            for (int i = 0; i < list.length(); i++) {
                JSONObject a = list.getJSONObject(i);
                long at = a.getLong("at");
                // Máy tắt nguồn đúng lúc phải báo: báo bù nếu mới trễ dưới 2 giờ
                if (at <= now && ringMissed && a.getInt("id") != 1 && now - at < 7200000L) at = now + 3000;
                if (at > now) set(c, a.getInt("id"), at, a.getString("title"), a.getString("body"), a.getInt("secs"));
            }
        } catch (Exception e) {
            android.util.Log.e("SacKyo", "alarms", e);
        }
    }

    static void set(Context c, int id, long at, String title, String body, int secs) {
        Intent i = new Intent(c, AlarmReceiver.class).putExtra("title", title).putExtra("body", body).putExtra("secs", secs);
        PendingIntent ring = PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent show = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        AlarmManager m = c.getSystemService(AlarmManager.class);
        if (Build.VERSION.SDK_INT >= 31 && !m.canScheduleExactAlarms()) m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring);
        else m.setAlarmClock(new AlarmManager.AlarmClockInfo(at, show), ring);
    }

    private static void cancel(Context c, int id) {
        PendingIntent p = PendingIntent.getBroadcast(c, id, new Intent(c, AlarmReceiver.class), PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (p != null) { c.getSystemService(AlarmManager.class).cancel(p); p.cancel(); }
    }

    static void stopRinging(Context c) { c.stopService(new Intent(c, AlarmService.class)); }
}
