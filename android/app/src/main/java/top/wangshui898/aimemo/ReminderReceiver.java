package top.wangshui898.aimemo;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import java.util.HashSet;
import java.util.Set;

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
        android.content.SharedPreferences prefs = context.getSharedPreferences("ai_memo_reminders", Context.MODE_PRIVATE);
        Set<String> triggered = new HashSet<>(prefs.getStringSet("triggered", new HashSet<String>()));
        triggered.add(id);
        prefs.edit().putStringSet("triggered", triggered).remove("triggered:" + id).apply();
        if (repeatRule != null && !repeatRule.isEmpty()) {
            long currentTrigger = intent.getLongExtra("triggerAt", System.currentTimeMillis());
            long next = nextTriggerTime(currentTrigger, repeatRule);
            if (next > 0) {
                    Intent nextIntent = new Intent(context, ReminderReceiver.class);
                nextIntent.setAction("top.wangshui898.aimemo.REMINDER");
                nextIntent.putExtra("id", id);
                nextIntent.putExtra("title", title);
                nextIntent.putExtra("body", body);
                nextIntent.putExtra("triggerAt", next);
                nextIntent.putExtra("repeatRule", repeatRule);
                PendingIntent pending = PendingIntent.getBroadcast(context, id.hashCode(), nextIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
                if (manager != null) {
                    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()) {
                        manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pending);
                    } else {
                        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pending);
                    }
                }
                try {
                    org.json.JSONObject stored = new org.json.JSONObject();
                    stored.put("title", title);
                    stored.put("body", body == null ? "" : body);
                    stored.put("triggerAt", next);
                    stored.put("repeatRule", repeatRule);
                    prefs.edit().putString(id, stored.toString()).apply();
                } catch (Exception ignored) {}
            }
        }
    }

    private void showNotification(Context context, String id, String title, String body) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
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
