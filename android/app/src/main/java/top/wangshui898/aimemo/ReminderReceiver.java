package top.wangshui898.aimemo;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import org.json.JSONObject;

import java.util.Calendar;
import java.util.HashSet;
import java.util.Set;

public class ReminderReceiver extends BroadcastReceiver {
    private static final String PREFS = "ai_memo_reminders";

    @Override
    public void onReceive(Context context, Intent intent) {
        String id = intent.getStringExtra("id");
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");
        String repeatRule = intent.getStringExtra("repeatRule");
        if (id == null || title == null) return;

        int ringIndex = Math.max(0, intent.getIntExtra("ringIndex", 0));
        int ringCount = Math.max(1, Math.min(3, intent.getIntExtra("ringCount", 1)));
        long intervalMs = Math.max(60000L, intent.getLongExtra("intervalMs", 300000L));
        boolean soundEnabled = intent.getBooleanExtra("soundEnabled", true);
        boolean vibrateEnabled = intent.getBooleanExtra("vibrateEnabled", true);
        long triggerAt = intent.getLongExtra("triggerAt", System.currentTimeMillis());
        long originalTriggerAt = intent.getLongExtra("originalTriggerAt", triggerAt);
        showNotification(context, id, title, body, soundEnabled, vibrateEnabled, originalTriggerAt);

        if (ringIndex + 1 < ringCount) {
            int nextIndex = ringIndex + 1;
            long nextAt = System.currentTimeMillis() + intervalMs;
            scheduleNext(context, id, title, body, repeatRule, nextAt, originalTriggerAt, nextIndex, ringCount, intervalMs, soundEnabled, vibrateEnabled);
            storePending(context, id, title, body, nextAt, originalTriggerAt, repeatRule, nextIndex, ringCount, intervalMs, soundEnabled, vibrateEnabled);
            return;
        }

        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Set<String> triggered = new HashSet<>(prefs.getStringSet("triggered", new HashSet<String>()));
        triggered.add(id);
        prefs.edit().putStringSet("triggered", triggered).remove("triggered:" + id).apply();

        if (repeatRule != null && !repeatRule.isEmpty()) {
            long now = System.currentTimeMillis();
            long next = nextTriggerTime(originalTriggerAt, repeatRule);
            for (int guard = 0; next > 0 && next <= now && guard < 1000; guard += 1) next = nextTriggerTime(next, repeatRule);
            if (next > 0) {
                scheduleNext(context, id, title, body, repeatRule, next, next, 0, ringCount, intervalMs, soundEnabled, vibrateEnabled);
                storePending(context, id, title, body, next, next, repeatRule, 0, ringCount, intervalMs, soundEnabled, vibrateEnabled);
                return;
            }
        }
        prefs.edit().remove(id).apply();
    }

    private void showNotification(Context context, String id, String title, String body, boolean soundEnabled, boolean vibrateEnabled, long triggerAt) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        String channelId = ReminderChannels.ensure(context, soundEnabled, vibrateEnabled);
        Intent open = new Intent(context, ReminderAlarmActivity.class);
        open.setAction("top.wangshui898.aimemo.ALARM_SCREEN");
        open.putExtra("id", id);
        open.putExtra("title", title);
        open.putExtra("body", body == null ? "" : body);
        open.putExtra("triggerAt", triggerAt);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(context, id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body == null ? "" : body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(false)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(content)
            .setFullScreenIntent(content, true);
        manager.notify(id.hashCode(), builder.build());
    }

    private void scheduleNext(Context context, String id, String title, String body, String repeatRule,
                              long triggerAt, long originalTriggerAt, int ringIndex, int ringCount, long intervalMs,
                              boolean soundEnabled, boolean vibrateEnabled) {
        Intent nextIntent = new Intent(context, ReminderReceiver.class);
        nextIntent.setAction("top.wangshui898.aimemo.REMINDER");
        nextIntent.putExtra("id", id);
        nextIntent.putExtra("title", title);
        nextIntent.putExtra("body", body);
        nextIntent.putExtra("triggerAt", triggerAt);
        nextIntent.putExtra("originalTriggerAt", originalTriggerAt);
        nextIntent.putExtra("repeatRule", repeatRule);
        nextIntent.putExtra("ringIndex", ringIndex);
        nextIntent.putExtra("ringCount", ringCount);
        nextIntent.putExtra("intervalMs", intervalMs);
        nextIntent.putExtra("soundEnabled", soundEnabled);
        nextIntent.putExtra("vibrateEnabled", vibrateEnabled);
        PendingIntent pending = PendingIntent.getBroadcast(context, id.hashCode(), nextIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
        } else {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
        }
    }

    private void storePending(Context context, String id, String title, String body, long triggerAt, long originalTriggerAt,
                              String repeatRule, int ringIndex, int ringCount, long intervalMs, boolean soundEnabled, boolean vibrateEnabled) {
        try {
            JSONObject stored = new JSONObject();
            stored.put("title", title);
            stored.put("body", body == null ? "" : body);
            stored.put("triggerAt", triggerAt);
            stored.put("originalTriggerAt", originalTriggerAt);
            stored.put("repeatRule", repeatRule == null ? JSONObject.NULL : repeatRule);
            stored.put("ringIndex", ringIndex);
            stored.put("ringCount", ringCount);
            stored.put("intervalMs", intervalMs);
            stored.put("soundEnabled", soundEnabled);
            stored.put("vibrateEnabled", vibrateEnabled);
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(id, stored.toString()).apply();
        } catch (Exception ignored) {}
    }

    private long nextTriggerTime(long lastTrigger, String repeatRule) {
        try {
            Calendar calendar = Calendar.getInstance();
            calendar.setTimeInMillis(lastTrigger);
            String rule = repeatRule.toUpperCase();
            if (rule.contains("FREQ=DAILY")) calendar.add(Calendar.DAY_OF_YEAR, 1);
            else if (rule.contains("FREQ=WEEKLY")) calendar.add(Calendar.WEEK_OF_YEAR, 1);
            else if (rule.contains("FREQ=MONTHLY")) calendar.add(Calendar.MONTH, 1);
            else return -1;
            return calendar.getTimeInMillis();
        } catch (Exception ignored) {
            return -1;
        }
    }
}
