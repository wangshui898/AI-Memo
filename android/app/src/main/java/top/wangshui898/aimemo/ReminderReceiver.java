package top.wangshui898.aimemo;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;

public class ReminderReceiver extends BroadcastReceiver {
    private static final String CHANNEL_ID = "ai_memo_reminders_channel";

    @Override
    public void onReceive(Context context, Intent intent) {
        String id = intent.getStringExtra("id");
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");
        String repeatRule = intent.getStringExtra("repeatRule");
        if (id == null || title == null) {
            return;
        }
        showNotification(context, id, title, body);
        context.getSharedPreferences("ai_memo_reminders", Context.MODE_PRIVATE)
            .edit().putBoolean("triggered:" + id, true).apply();
        if (repeatRule != null && !repeatRule.isEmpty()) {
            long next = nextTriggerTime(System.currentTimeMillis(), repeatRule);
            if (next > 0) {
                    Intent nextIntent = new Intent(context, ReminderReceiver.class);
                nextIntent.setAction("top.wangshui898.aimemo.REMINDER");
                nextIntent.putExtra("id", id);
                nextIntent.putExtra("title", title);
                nextIntent.putExtra("body", body);
                nextIntent.putExtra("triggerAt", next);
                nextIntent.putExtra("repeatRule", repeatRule);
                PendingIntent pending = PendingIntent.getBroadcast(context, id.hashCode(), nextIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                android.app.AlarmManager manager = (android.app.AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
                if (manager != null) {
                    manager.setExactAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, next, pending);
                }
            }
        }
    }

    private void showNotification(Context context, String id, String title, String body) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "备忘录提醒", NotificationManager.IMPORTANCE_HIGH);
            manager.createNotificationChannel(channel);
        }
        Intent open = new Intent(context, MainActivity.class);
        PendingIntent content = PendingIntent.getActivity(context, id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body == null ? "" : body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(content);
        manager.notify(id.hashCode(), builder.build());
    }

    private long nextTriggerTime(long lastTrigger, String repeatRule) {
        try {
            java.util.Calendar calendar = java.util.Calendar.getInstance();
            calendar.setTimeInMillis(lastTrigger);
            String rule = repeatRule.toUpperCase();
            if (rule.contains("FREQ=DAILY")) {
                calendar.add(java.util.Calendar.DAY_OF_YEAR, 1);
            } else if (rule.contains("FREQ=WEEKLY")) {
                calendar.add(java.util.Calendar.WEEK_OF_YEAR, 1);
            } else if (rule.contains("FREQ=MONTHLY")) {
                calendar.add(java.util.Calendar.MONTH, 1);
            } else {
                return -1;
            }
            return calendar.getTimeInMillis();
        } catch (Exception ignored) {
            return -1;
        }
    }
}