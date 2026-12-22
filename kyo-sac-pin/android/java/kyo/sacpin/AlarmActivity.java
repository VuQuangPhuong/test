package kyo.sacpin;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Màn hình báo giờ, hiện cả khi điện thoại đang khoá. */
public class AlarmActivity extends Activity {
    private static AlarmActivity current;

    static void closeIfOpen() { if (current != null) current.finish(); }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        current = this;
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(0xffd63c15);
        getWindow().setNavigationBarColor(0xffd63c15);
        draw(getIntent());
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); draw(i); }

    @Override protected void onDestroy() { if (current == this) current = null; super.onDestroy(); }

    private void draw(Intent i) {
        int p = dp(28);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.BOTTOM);
        box.setPadding(p, p, p, p);
        box.setBackgroundColor(0xffd63c15);
        box.addView(label(i.getStringExtra("title"), 44, true));
        TextView body = label(i.getStringExtra("body"), 18, false);
        body.setPadding(0, dp(10), 0, dp(36));
        box.addView(body);
        box.addView(button("Tắt chuông", 0xffffffff, 0xff14151a, new View.OnClickListener() {
            @Override public void onClick(View v) { Alarms.stopRinging(AlarmActivity.this); finish(); }
        }));
        box.addView(button("Tắt chuông và mở ứng dụng", 0x33ffffff, 0xffffffff, new View.OnClickListener() {
            @Override public void onClick(View v) {
                Alarms.stopRinging(AlarmActivity.this);
                startActivity(new Intent(AlarmActivity.this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                finish();
            }
        }));
        setContentView(box);
    }

    private TextView label(String s, int sp, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(0xffffffff);
        if (bold) t.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return t;
    }

    private Button button(String s, int bg, int fg, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(18);
        b.setTextColor(fg);
        b.setStateListAnimator(null);
        GradientDrawable d = new GradientDrawable();
        d.setColor(bg);
        d.setCornerRadius(dp(18));
        b.setBackground(d);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, dp(64));
        lp.topMargin = dp(12);
        b.setLayoutParams(lp);
        b.setOnClickListener(l);
        return b;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
