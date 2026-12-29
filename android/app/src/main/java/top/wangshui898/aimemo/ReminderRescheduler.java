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
                long originalTriggerAt = item.optLong("originalTriggerAt", triggerAt);
                int ringCount = Math.max(1, Math.min(3, item.optInt("ringCount", 1)));
                long intervalMs = Math.max(60000L, item.optLong("intervalMs", 300000L));
                boolean soundEnabled = item.optBoolean("soundEnabled", true);
                boolean vibrateEnabled = item.optBoolean("vibrateEnabled", true);
                int ringIndex = Math.max(0, item.optInt("ringIndex", 0));
                if (triggerAt <= now && repeatRule != null && !repeatRule.isEmpty()) {
                    for (int guard = 0; triggerAt <= now && guard < 100000; guard += 1) {
                        long next = nextTriggerTime(triggerAt, repeatRule);
                        if (next <= triggerAt) break;
                        triggerAt = next;
                    }
                    originalTriggerAt = triggerAt;
                    ringIndex = 0;
                }
                if (triggerAt <= now) {
                    // 没有重复规则且已经过点：删除残留元数据，避免下次冷启动继续尝试恢复旧闹钟。
                    Intent stale = new Intent(context, ReminderReceiver.class);
                    stale.setAction("top.wangshui898.aimemo.REMINDER");
                    PendingIntent stalePending = PendingIntent.getBroadcast(context, id.hashCode(), stale, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                    manager.cancel(stalePending);
                    prefs.edit().remove(id).remove("triggered:" + id).commit();
                    continue;
                }
                item.put("triggerAt", triggerAt);
                item.put("originalTriggerAt", originalTriggerAt);
                item.put("ringCount", ringCount);
                item.put("intervalMs", intervalMs);
                item.put("soundEnabled", soundEnabled);
                item.put("vibrateEnabled", vibrateEnabled);
                item.put("ringIndex", ringIndex);
                prefs.edit().putString(id, item.toString()).commit();

                String title = item.optString("title", "AI 备忘录提醒");
                String body = item.optString("body", "");
                Intent intent = new Intent(context, ReminderReceiver.class);
                intent.setAction("top.wangshui898.aimemo.REMINDER");
                intent.putExtra("id", id);
                intent.putExtra("title", title);
                intent.putExtra("body", body);
                intent.putExtra("triggerAt", triggerAt);
                intent.putExtra("originalTriggerAt", originalTriggerAt);
                intent.putExtra("repeatRule", repeatRule);
                intent.putExtra("ringCount", ringCount);
                intent.putExtra("intervalMs", intervalMs);
                intent.putExtra("soundEnabled", soundEnabled);
                intent.putExtra("vibrateEnabled", vibrateEnabled);
                intent.putExtra("ringIndex", ringIndex);
                PendingIntent pending = PendingIntent.getBroadcast(context, id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                Intent show = new Intent(context, ReminderAlarmActivity.class);
                show.setAction(ReminderNotifications.ACTION_ALARM_SCREEN);
                show.putExtra("id", id);
                show.putExtra("title", title);
                show.putExtra("body", body);
                show.putExtra("triggerAt", triggerAt);
                show.putExtra("soundEnabled", soundEnabled);
                show.putExtra("vibrateEnabled", vibrateEnabled);
                show.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent showIntent = PendingIntent.getActivity(context, id.hashCode(), show, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                schedule(manager, triggerAt, pending, showIntent);
            } catch (Exception ignored) {}
        }
        ReminderGuardService.syncState(context);
    }

    static int pendingCount(Context context) {
        SharedPreferences prefs = context.getSharedPreferences("ai_memo_reminders", Context.MODE_PRIVATE);
        int count = 0;
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            String id = entry.getKey();
            if (id == null || id.equals("triggered") || id.startsWith("triggered:")) continue;
            if (entry.getValue() instanceof String) count += 1;
        }
        return count;
    }

    private static void schedule(AlarmManager manager, long triggerAt, PendingIntent pending, PendingIntent showIntent) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()) {
            manager.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAt, showIntent), pending);
        } else {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
        }
    }

    static long nextTriggerTime(long lastTrigger, String repeatRule) {
        try {
            Calendar calendar = Calendar.getInstance();
            calendar.setTimeInMillis(lastTrigger);
            String rule = repeatRule.toUpperCase();
            if (rule.startsWith("FREQ=HOURLY")) {
                calendar.add(Calendar.HOUR_OF_DAY, 1);
            } else if (rule.startsWith("FREQ=DAILY")) {
                calendar.add(Calendar.DAY_OF_YEAR, 1);
            } else if (rule.startsWith("FREQ=WEEKLY")) {
                calendar.add(Calendar.WEEK_OF_YEAR, 1);
            } else if (rule.startsWith("FREQ=MONTHLY")) {
                int originalDay = calendar.get(Calendar.DAY_OF_MONTH);
                int anchorDay = repeatAnchorDay(rule);
                calendar.set(Calendar.DAY_OF_MONTH, 1);
                calendar.add(Calendar.MONTH, 1);
                int lastDay = calendar.getActualMaximum(Calendar.DAY_OF_MONTH);
                calendar.set(Calendar.DAY_OF_MONTH, Math.min(anchorDay > 0 ? anchorDay : originalDay, lastDay));
            } else {
                return -1;
            }
            return calendar.getTimeInMillis();
        } catch (Exception ignored) {
            return -1;
        }
    }

    private static int repeatAnchorDay(String rule) {
        int start = rule.indexOf("BYMONTHDAY=");
        if (start < 0) return -1;
        int valueStart = start + "BYMONTHDAY=".length();
        int end = rule.indexOf(';', valueStart);
        String raw = end >= 0 ? rule.substring(valueStart, end) : rule.substring(valueStart);
        try {
            int day = Integer.parseInt(raw.trim());
            return day >= 1 && day <= 31 ? day : -1;
        } catch (Exception ignored) {
            return -1;
        }
    }
}
