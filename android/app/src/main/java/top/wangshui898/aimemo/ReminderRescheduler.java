package top.wangshui898.aimemo;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONObject;

import java.util.Calendar;
import java.util.Map;

public final class ReminderRescheduler {
    private ReminderRescheduler() {}

    public static void reschedule(Context context) {
        SharedPreferences prefs = context.getSharedPreferences("ai_memo_reminders", Context.MODE_PRIVATE);
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        long now = System.currentTimeMillis();
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            String id = entry.getKey();
            if (!(entry.getValue() instanceof String) || id.startsWith("triggered:")) continue;
            try {
                JSONObject item = new JSONObject((String) entry.getValue());
                long triggerAt = item.getLong("triggerAt");
                String repeatRule = item.has("repeatRule") && !item.isNull("repeatRule") ? item.getString("repeatRule") : null;
                if (triggerAt <= now && repeatRule != null && !repeatRule.isEmpty()) {
                    for (int guard = 0; triggerAt <= now && guard < 1000; guard += 1) {
                        long next = nextTriggerTime(triggerAt, repeatRule);
                        if (next <= triggerAt) break;
                        triggerAt = next;
                    }
                }
                if (triggerAt <= now) continue;
                item.put("triggerAt", triggerAt);
                prefs.edit().putString(id, item.toString()).apply();

                String title = item.optString("title", "AI 备忘录提醒");
                String body = item.optString("body", "");
                Intent intent = new Intent(context, ReminderReceiver.class);
                intent.setAction("top.wangshui898.aimemo.REMINDER");
                intent.putExtra("id", id);
                intent.putExtra("title", title);
                intent.putExtra("body", body);
                intent.putExtra("triggerAt", triggerAt);
                intent.putExtra("repeatRule", repeatRule);
                PendingIntent pending = PendingIntent.getBroadcast(context, id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                schedule(manager, triggerAt, pending);
            } catch (Exception ignored) {}
        }
    }

    private static void schedule(AlarmManager manager, long triggerAt, PendingIntent pending) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
        } else {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
        }
    }

    private static long nextTriggerTime(long lastTrigger, String repeatRule) {
        try {
            Calendar calendar = Calendar.getInstance();
            calendar.setTimeInMillis(lastTrigger);
            String rule = repeatRule.toUpperCase();
            if (rule.contains("FREQ=DAILY")) {
                calendar.add(Calendar.DAY_OF_YEAR, 1);
            } else if (rule.contains("FREQ=WEEKLY")) {
                calendar.add(Calendar.WEEK_OF_YEAR, 1);
            } else if (rule.contains("FREQ=MONTHLY")) {
                calendar.add(Calendar.MONTH, 1);
            } else {
                return -1;
            }
            return calendar.getTimeInMillis();
        } catch (Exception ignored) {
            return -1;
        }
    }
}
