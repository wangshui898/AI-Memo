package top.wangshui898.aimemo;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;

final class ReminderChannels {
    private ReminderChannels() {}

    static String ensureGuard(Context context) {
        String id = "ai_memo_reminder_guard_v1";
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            NotificationChannel channel = new NotificationChannel(id, "提醒守护", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("有即将触发的闹钟时保持提醒调度稳定");
            channel.setSound(null, null);
            channel.enableVibration(false);
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }
        return id;
    }

    static String ensure(Context context, boolean sound, boolean vibrate) {
        // v4 渠道只负责高优先级视觉/全屏通知；实际闹铃与震动由 ReminderRingService 直接控制。
        String id = "ai_memo_alarm_visual_v4";
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            NotificationChannel channel = new NotificationChannel(id, "备忘录闹钟", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("AI 备忘录的原生闹钟与全屏提醒");
            // 不使用通知渠道声音/震动，避免与原生铃声服务重复播放或被旧渠道设置静音。
            channel.setSound(null, null);
            channel.enableVibration(false);
            channel.setShowBadge(true);
            manager.createNotificationChannel(channel);
        }
        return id;
    }

    /** 前台铃声服务无法启动时的系统兜底渠道：由系统播放闹铃声音并震动，不依赖应用在前台。 */
    static String ensureFallbackAudio(Context context, boolean sound, boolean vibrate) {
        String mode = sound ? (vibrate ? "both" : "sound") : "vibrate";
        String id = "ai_memo_alarm_fallback_" + mode + "_v1";
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            NotificationChannel channel = new NotificationChannel(id, "备忘录闹钟（系统响铃）", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("应用无法在后台启动铃声服务时由系统播放闹铃");
            if (sound) {
                Uri tone = RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_ALARM);
                if (tone == null) tone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (tone == null) tone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                AudioAttributes attributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
                channel.setSound(tone, attributes);
            } else {
                channel.setSound(null, null);
            }
            channel.enableVibration(vibrate);
            channel.setShowBadge(true);
            manager.createNotificationChannel(channel);
        }
        return id;
    }
}
