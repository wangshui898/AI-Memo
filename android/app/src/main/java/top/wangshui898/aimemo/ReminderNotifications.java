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

    static int fallbackId(String id) {
        return ("ai_memo_fallback:" + id).hashCode();
    }

    static Notification build(Context context, String id, String title, String body, long triggerAt,
                              boolean soundEnabled, boolean vibrateEnabled) {
        String channelId = ReminderChannels.ensure(context, soundEnabled, vibrateEnabled);
        return buildWithChannel(context, channelId, id, title, body, triggerAt, true);
    }

    private static Notification buildWithChannel(Context context, String channelId, String id, String title,
                                                 String body, long triggerAt, boolean alertOnce) {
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
            .setOnlyAlertOnce(alertOnce)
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

    /** 后台不允许启动前台服务或播放失败时，改用系统通知渠道播放闹铃，避免静默丢提醒。 */
    static void showFallbackAudio(Context context, String id, String title, String body, long triggerAt,
                                  boolean soundEnabled, boolean vibrateEnabled) {
        if (!soundEnabled && !vibrateEnabled) {
            show(context, id, title, body, triggerAt, soundEnabled, vibrateEnabled);
            return;
        }
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        try {
            String channelId = ReminderChannels.ensureFallbackAudio(context, soundEnabled, vibrateEnabled);
            manager.notify(fallbackId(id), buildWithChannel(context, channelId, id, title, body, triggerAt, false));
        } catch (Exception ignored) {}
    }

    static void cancelFallback(Context context, String id) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        try { manager.cancel(fallbackId(id)); } catch (Exception ignored) {}
    }

    static void cancel(Context context, String id) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        try { manager.cancel(id.hashCode()); } catch (Exception ignored) {}
        try { manager.cancel(fallbackId(id)); } catch (Exception ignored) {}
    }
}
