package top.wangshui898.aimemo;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.IBinder;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import java.util.HashMap;
import java.util.Map;

/** 有未来闹钟时运行的低优先级前台守护；进程被回收后 START_STICKY 会尽量恢复。 */
public class ReminderGuardService extends Service {
    private static final String ACTION_SYNC = "top.wangshui898.aimemo.REMINDER_GUARD";
    private static final int NOTIFICATION_ID = 741001;
    private static final long ARM_GRACE_MS = 15_000L;
    private static volatile boolean running = false;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Map<String, Runnable> armedCallbacks = new HashMap<>();
    private PowerManager.WakeLock armWakeLock;
    private long armWakeUntil = 0L;

    public static boolean isRunning() {
        return running;
    }

    public static void syncState(Context context) {
        if (ReminderRescheduler.pendingCount(context) > 0) start(context);
        else stop(context);
    }

    public static void start(Context context) {
        try {
            ContextCompat.startForegroundService(context, new Intent(context, ReminderGuardService.class).setAction(ACTION_SYNC));
        } catch (Exception ignored) {
            // 部分厂商限制后台启动前台服务；AlarmManager 与开机重排仍然有效。
        }
    }

    public static void stop(Context context) {
        try { context.stopService(new Intent(context, ReminderGuardService.class)); } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        int pending = ReminderRescheduler.pendingCount(this);
        if (pending <= 0) {
            running = false;
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }
        String channel = ReminderChannels.ensureGuard(this);
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(this, NOTIFICATION_ID, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new NotificationCompat.Builder(this, channel)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("AI-Memo 提醒守护中")
            .setContentText("有 " + pending + " 个待触发提醒，退出应用后仍会按系统闹钟调度")
            .setContentIntent(content)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .build();
        startForeground(NOTIFICATION_ID, notification);
        running = true;
        if (intent != null && ReminderScheduling.ACTION_PREARM.equals(intent.getAction())) {
            armReminder(intent);
        }
        return START_STICKY;
    }

    /** 预备唤醒到达后保持 CPU 活跃到真正的提醒时刻，绕开厂商把到点广播延后的行为。 */
    private void armReminder(Intent source) {
        String id = source.getStringExtra("id");
        long triggerAt = source.getLongExtra("triggerAt", 0L);
        if (id == null || !ReminderScheduling.isPendingAt(this, id, triggerAt)) return;
        String key = id + ":" + triggerAt;
        Runnable previous = armedCallbacks.remove(key);
        if (previous != null) handler.removeCallbacks(previous);
        long delay = Math.max(0L, triggerAt - System.currentTimeMillis());
        acquireArmWakeLock(delay + ARM_GRACE_MS);
        Runnable fire = () -> {
            armedCallbacks.remove(key);
            if (ReminderScheduling.isPendingAt(this, id, triggerAt)) {
                sendBroadcast(ReminderScheduling.reminderIntentFrom(this, source));
            }
            if (armedCallbacks.isEmpty()) releaseArmWakeLock();
        };
        armedCallbacks.put(key, fire);
        handler.postDelayed(fire, delay);
    }

    private void acquireArmWakeLock(long timeoutMs) {
        long desiredUntil = System.currentTimeMillis() + timeoutMs;
        if (armWakeLock != null && armWakeLock.isHeld() && desiredUntil <= armWakeUntil) return;
        try {
            if (armWakeLock == null) {
                PowerManager manager = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (manager == null) return;
                armWakeLock = manager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AI-Memo:ReminderPreArm");
                armWakeLock.setReferenceCounted(false);
            }
            armWakeUntil = desiredUntil;
            armWakeLock.acquire(Math.max(ARM_GRACE_MS, timeoutMs));
        } catch (Exception ignored) {
            armWakeLock = null;
            armWakeUntil = 0L;
        }
    }

    private void releaseArmWakeLock() {
        armWakeUntil = 0L;
        if (armWakeLock == null) return;
        try {
            if (armWakeLock.isHeld()) armWakeLock.release();
        } catch (Exception ignored) {}
        armWakeLock = null;
    }

    @Override
    public void onDestroy() {
        running = false;
        for (Runnable callback : armedCallbacks.values()) handler.removeCallbacks(callback);
        armedCallbacks.clear();
        releaseArmWakeLock();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
