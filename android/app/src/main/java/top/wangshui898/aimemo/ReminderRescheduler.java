package top.wangshui898.aimemo;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.util.Map;

public final class ReminderRescheduler {
    private ReminderRescheduler() {}

    public static void reschedule(Context context) {
        SharedPreferences prefs = context.getSharedPreferences("ai_memo_reminders", Context.MODE_PRIVATE);
        Map<String, ?> all = prefs.getAll();
        long now = System.currentTimeMillis();
        for (Map.Entry<String, ?> entry : all.entrySet()) {
            String id = entry.getKey();
            if (!(entry.getValue() instanceof String) || id.startsWith("triggered:")) {
                continue;
            }
            try {
                JSONObject item = new JSONObject((String) entry.getValue());
                long triggerAt = item.getLong("triggerAt");
                if (triggerAt <= now) {
                    continue;
                }
                String title = item.optString("title", "AI 备忘录提醒");
                String body = item.optString("body", "");
                String repeatRule = item.has("repeatRule") && !item.isNull("repeatRule") ? item.getString("repeatRule") : null;
                Intent intent = new Intent(context, ReminderReceiver.class);
                intent.setAction("top.wangshui898.aimemo.REMINDER");
                intent.putExtra("id", id);
                intent.putExtra("title", title);
                intent.putExtra("body", body);
                intent.putExtra("triggerAt", triggerAt);
                intent.putExtra("repeatRule", repeatRule);
                PendingIntent pending = PendingIntent.getBroadcast(context, id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
                if (manager != null) {
                    manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
                }
            } catch (Exception ignored) {}
        }
    }
}