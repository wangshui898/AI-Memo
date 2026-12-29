package top.wangshui898.aimemo;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/** 有未来闹钟时运行的低优先级前台守护；进程被回收后 START_STICKY 会尽量恢复。 */
public class ReminderGuardService extends Service {
    private static final String ACTION_SYNC = "top.wangshui898.aimemo.REMINDER_GUARD";
    private static final int NOTIFICATION_ID = 741001;
    private static volatile boolean running = false;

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
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
