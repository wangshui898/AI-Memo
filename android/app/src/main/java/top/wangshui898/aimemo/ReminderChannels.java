package top.wangshui898.aimemo;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.provider.Settings;

final class ReminderChannels {
    private ReminderChannels() {}

    static String ensure(Context context, boolean sound, boolean vibrate) {
        String id;
        String name;
        if (sound && vibrate) {
            id = "ai_memo_reminder_sound_vibrate_v2";
            name = "备忘录提醒（响铃并震动）";
        } else if (sound) {
            id = "ai_memo_reminder_sound_v2";
            name = "备忘录提醒（仅响铃）";
        } else if (vibrate) {
            id = "ai_memo_reminder_vibrate_v2";
            name = "备忘录提醒（仅震动）";
        } else {
            id = "ai_memo_reminder_silent_v2";
            name = "备忘录提醒（静音）";
        }
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            NotificationChannel channel = new NotificationChannel(id, name, sound || vibrate ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("AI 备忘录的原生定时提醒");
            if (sound) {
                AudioAttributes audio = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
                channel.setSound(Settings.System.DEFAULT_NOTIFICATION_URI, audio);
            } else {
                channel.setSound(null, null);
            }
            channel.enableVibration(vibrate);
            if (vibrate) channel.setVibrationPattern(new long[] { 0, 500, 250, 500 });
            channel.setShowBadge(true);
            manager.createNotificationChannel(channel);
        }
        return id;
    }
}
