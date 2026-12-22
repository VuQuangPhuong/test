package kyo.sacpin;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

public class MainActivity extends Activity {
    private WebView web;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.bg));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.addJavascriptInterface(new Bridge(), "KyoNative");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html"); // chỉ nạp trang có sẵn trong ứng dụng, không dùng mạng
    }

    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }

    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    private boolean notifOk() { return getSystemService(NotificationManager.class).areNotificationsEnabled(); }
    private boolean exactOk() { return Build.VERSION.SDK_INT < 31 || getSystemService(AlarmManager.class).canScheduleExactAlarms(); }
    private boolean fullOk() { return Build.VERSION.SDK_INT < 34 || getSystemService(NotificationManager.class).canUseFullScreenIntent(); }
    private boolean batteryOk() { return getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName()); }

    /** Tên quyền đầu tiên còn thiếu, hoặc "" khi đã đủ. */
    private String missing() { return !notifOk() ? "notif" : !exactOk() ? "exact" : !fullOk() ? "full" : !batteryOk() ? "battery" : ""; }

    private void open(String action, boolean withPackage) {
        Uri me = Uri.parse("package:" + getPackageName());
        try { startActivity(withPackage ? new Intent(action, me) : new Intent(action).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())); }
        catch (RuntimeException e) { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me)); }
    }

    private final class Bridge {
        @JavascriptInterface public void setAlarms(String json) { Alarms.replaceAll(getApplicationContext(), json); }
        @JavascriptInterface public void stop() { Alarms.stopRinging(getApplicationContext()); }
        @JavascriptInterface public void test() {
            Alarms.set(getApplicationContext(), Alarms.TEST_ID, System.currentTimeMillis() + 10000, "Thử chuông", "Chuông và rung đang hoạt động tốt.", 30);
        }
        @JavascriptInterface public String missing() { return MainActivity.this.missing(); }
        @JavascriptInterface public boolean muted() { return getSystemService(AudioManager.class).getStreamVolume(AudioManager.STREAM_ALARM) == 0; }
        @JavascriptInterface public void copy(final String s) {
            runOnUiThread(new Runnable() { @Override public void run() {
                getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Nhật ký sạc", s));
            }});
        }
        @JavascriptInterface public void grant() {
            runOnUiThread(new Runnable() { @Override public void run() { ask(); } });
        }
    }

    private boolean asked;

    private void ask() {
        String m = missing();
        if (m.equals("notif")) {
            if (Build.VERSION.SDK_INT >= 33 && !asked) { asked = true; requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1); }
            else open(Settings.ACTION_APP_NOTIFICATION_SETTINGS, false);
        }
        else if (m.equals("exact")) open(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, true);
        else if (m.equals("full")) open("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", true);
        else if (m.equals("battery")) open(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, true);
    }
}
