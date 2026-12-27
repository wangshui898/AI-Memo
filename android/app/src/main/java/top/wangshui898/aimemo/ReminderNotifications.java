package top.wangshui898.aimemo;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

import androidx.core.app.NotificationCompat;

/** 闹钟广播与前台铃声服务共用同一条高优先级全屏通知，避免重复通知。 */
final class ReminderNotifications {
    static final String ACTION_ALARM_SCREEN = "top.wangshui898.aimemo.ALARM_SCREEN";

    private ReminderNotifications() {}

    static Notification build(Context context, String id, String title, String body, long triggerAt,
                              boolean soundEnabled, boolean vibrateEnabled) {
        String channelId = ReminderChannels.ensure(context, soundEnabled, vibrateEnabled);
        Intent open = new Intent(context, ReminderAlarmActivity.class);
        open.setAction(ACTION_ALARM_SCREEN);
        open.putExtra("id", id);
        open.putExtra("title", title);
        open.putExtra("body", body == null ? "" : body);
        open.putExtra("triggerAt", triggerAt);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(context, id.hashCode(), open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title == null ? "备忘录提醒" : title)
            .setContentText(body == null ? "" : body)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(content)
            .setFullScreenIntent(content, true)
            .build();
    }

    static void show(Context context, String id, String title, String body, long triggerAt,
                     boolean soundEnabled, boolean vibrateEnabled) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        try {
            manager.notify(id.hashCode(), build(context, id, title, body, triggerAt, soundEnabled, vibrateEnabled));
        } catch (Exception ignored) {
            // 通知权限被拒时仍继续启动前台铃声服务。
        }
    }
}
