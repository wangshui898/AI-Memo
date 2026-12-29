package top.wangshui898.aimemo;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.content.ContextCompat;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** 原生全屏闹钟页面：不依赖 WebView 是否运行，用于锁屏/后台准点展示与关闭。 */
public class ReminderAlarmActivity extends Activity {
    private static final long AUTO_CLOSE_MS = 120_000L;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable autoClose = () -> finishAndRemoveTask();
    private TextView timeView;
    private TextView titleView;
    private TextView bodyView;
    private String reminderId = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
            | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
        setContentView(buildContent());
        setVolumeControlStream(AudioManager.STREAM_ALARM);
        applyIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        applyIntent(intent);
    }

    private ViewGroup buildContent() {
        int pad = dp(24);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(15, 23, 42));

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        column.setPadding(pad, pad, pad, pad);
        FrameLayout.LayoutParams columnParams = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        root.addView(column, columnParams);

        TextView badge = new TextView(this);
        badge.setText("备忘录闹钟");
        badge.setTextColor(Color.rgb(147, 197, 253));
        badge.setTextSize(16);
        badge.setGravity(Gravity.CENTER);
        column.addView(badge, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        timeView = new TextView(this);
        timeView.setTextColor(Color.WHITE);
        timeView.setTextSize(64);
        timeView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams timeParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        timeParams.topMargin = dp(18);
        column.addView(timeView, timeParams);

        titleView = new TextView(this);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(26);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titleParams.topMargin = dp(20);
        column.addView(titleView, titleParams);

        bodyView = new TextView(this);
        bodyView.setTextColor(Color.rgb(203, 213, 225));
        bodyView.setTextSize(16);
        bodyView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams bodyParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bodyParams.topMargin = dp(10);
        column.addView(bodyView, bodyParams);

        TextView stop = new TextView(this);
        stop.setText("关闭闹钟");
        stop.setTextColor(Color.WHITE);
        stop.setTextSize(18);
        stop.setGravity(Gravity.CENTER);
        stop.setPadding(pad, dp(14), pad, dp(14));
        GradientDrawable background = new GradientDrawable();
        background.setColor(Color.rgb(79, 140, 255));
        background.setCornerRadius(dp(28));
        stop.setBackground(background);
        stop.setOnClickListener(view -> dismissAlarm());
        LinearLayout.LayoutParams stopParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        stopParams.topMargin = dp(30);
        column.addView(stop, stopParams);
        return root;
    }

    private void applyIntent(Intent intent) {
        if (intent == null) return;
        reminderId = intent.getStringExtra("id");
        if (reminderId == null) reminderId = "";
        long triggerAt = intent.getLongExtra("triggerAt", System.currentTimeMillis());
        timeView.setText(new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(triggerAt)));
        titleView.setText(intent.getStringExtra("title") == null ? "备忘录提醒" : intent.getStringExtra("title"));
        String body = intent.getStringExtra("body");
        bodyView.setText(body == null ? "" : body);
        ensureRinging(intent, triggerAt);
        handler.removeCallbacks(autoClose);
        handler.postDelayed(autoClose, AUTO_CLOSE_MS);
    }

    /** 全屏页可见时可正常启动来电铃声服务；补上广播阶段被系统拦截的响铃兜底。 */
    private void ensureRinging(Intent intent, long triggerAt) {
        if (reminderId.isEmpty()) return;
        if (System.currentTimeMillis() - triggerAt > 30_000L) return;
        if (ReminderRingService.isActiveFor(reminderId)) return;
        boolean sound = intent.getBooleanExtra("soundEnabled", true);
        boolean vibrate = intent.getBooleanExtra("vibrateEnabled", true);
        if (!sound && !vibrate) return;
        Intent ring = new Intent(this, ReminderRingService.class);
        ring.setAction(ReminderRingService.ACTION_START);
        ring.putExtra("id", reminderId);
        ring.putExtra("title", intent.getStringExtra("title"));
        ring.putExtra("body", intent.getStringExtra("body"));
        ring.putExtra("triggerAt", triggerAt);
        ring.putExtra("soundEnabled", sound);
        ring.putExtra("vibrateEnabled", vibrate);
        try { ContextCompat.startForegroundService(this, ring); } catch (Exception ignored) {}
    }

    private void dismissAlarm() {
        stopService(new Intent(this, ReminderRingService.class));
        if (!reminderId.isEmpty()) ReminderNotifications.cancel(this, reminderId);
        finishAndRemoveTask();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(autoClose);
        super.onDestroy();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
