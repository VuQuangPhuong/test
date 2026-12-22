package kyo.sacpin;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class AlarmReceiver extends BroadcastReceiver {
    static final String STOP = "kyo.sacpin.STOP";

    @Override public void onReceive(Context c, Intent i) {
        if (STOP.equals(i.getAction())) { Alarms.stopRinging(c); return; }
        try {
            c.startForegroundService(new Intent(c, AlarmService.class).putExtras(i));
        } catch (RuntimeException e) {
            // Hệ thống chặn dịch vụ chạy nền: vẫn hiện thông báo thay vì im lặng
            android.util.Log.e("SacKyo", "service", e);
            AlarmService.notifyPlain(c, i.getStringExtra("title"), i.getStringExtra("body"));
        }
    }
}
