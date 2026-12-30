package kyo.sacpin;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Báo thức hệ thống tới giờ, hoặc nút "Tắt chuông" trên thông báo. */
public class AlarmReceiver extends BroadcastReceiver {
    static final String STOP = "kyo.sacpin.STOP";

    @Override public void onReceive(Context c, Intent i) {
        if (STOP.equals(i.getAction())) { Alarms.silence(); return; }
        Alarms.log(c, "Báo thức hệ thống gọi" + (AlarmService.live == null ? " (dịch vụ đã bị máy tắt)" : ""));
        Alarms.wake(c);
    }
}
