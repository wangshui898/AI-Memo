package top.wangshui898.aimemo;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.util.Calendar;
import java.util.Map;

public final class ReminderRescheduler {
    private ReminderRescheduler() {}

    public static void reschedule(Context context) {
        SharedPreferences prefs = context.getSharedPreferences("ai_memo_reminders", Context.MODE_PRIVATE);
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
                    ReminderScheduling.cancel(context, id);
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
                ReminderScheduling.schedule(context, id, title, body, triggerAt, repeatRule, ringCount,
                    intervalMs, soundEnabled, vibrateEnabled, ringIndex, originalTriggerAt);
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
