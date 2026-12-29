package top.wangshui898.aimemo;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.content.ContextCompat;

import org.json.JSONObject;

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
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        // 取消会同步删除待触发元数据；即使广播已在队列中，也不能让迟到的旧任务再次响铃。
        if (!prefs.contains(id)) return;

        int ringIndex = Math.max(0, intent.getIntExtra("ringIndex", 0));
        int ringCount = Math.max(1, Math.min(3, intent.getIntExtra("ringCount", 1)));
        long intervalMs = Math.max(60000L, intent.getLongExtra("intervalMs", 300000L));
        boolean soundEnabled = intent.getBooleanExtra("soundEnabled", true);
        boolean vibrateEnabled = intent.getBooleanExtra("vibrateEnabled", true);
        long triggerAt = intent.getLongExtra("triggerAt", System.currentTimeMillis());
        long originalTriggerAt = intent.getLongExtra("originalTriggerAt", triggerAt);
        boolean ringStarted = false;
        if (soundEnabled || vibrateEnabled) {
            Intent ring = new Intent(context, ReminderRingService.class);
            ring.setAction(ReminderRingService.ACTION_START);
            ring.putExtra("id", id);
            ring.putExtra("title", title);
            ring.putExtra("body", body == null ? "" : body);
            ring.putExtra("triggerAt", originalTriggerAt);
            ring.putExtra("soundEnabled", soundEnabled);
            ring.putExtra("vibrateEnabled", vibrateEnabled);
            try {
                ContextCompat.startForegroundService(context, ring);
                ringStarted = true;
            } catch (Exception ignored) {}
        }
        if (!ringStarted) {
            if (soundEnabled || vibrateEnabled) {
                ReminderNotifications.showFallbackAudio(context, id, title, body, originalTriggerAt, soundEnabled, vibrateEnabled);
            } else {
                ReminderNotifications.show(context, id, title, body, originalTriggerAt, soundEnabled, vibrateEnabled);
            }
        }

        if (ringIndex + 1 < ringCount) {
            int nextIndex = ringIndex + 1;
            long nextAt = System.currentTimeMillis() + intervalMs;
            scheduleNext(context, id, title, body, repeatRule, nextAt, originalTriggerAt, nextIndex, ringCount, intervalMs, soundEnabled, vibrateEnabled);
            storePending(context, id, title, body, nextAt, originalTriggerAt, repeatRule, nextIndex, ringCount, intervalMs, soundEnabled, vibrateEnabled);
            return;
        }

        Set<String> triggered = new HashSet<>(prefs.getStringSet("triggered", new HashSet<String>()));
        triggered.add(id);
        prefs.edit().putStringSet("triggered", triggered).remove("triggered:" + id).commit();

        if (repeatRule != null && !repeatRule.isEmpty()) {
            long now = System.currentTimeMillis();
            long next = ReminderRescheduler.nextTriggerTime(originalTriggerAt, repeatRule);
            for (int guard = 0; next > 0 && next <= now && guard < 100_000; guard += 1) next = ReminderRescheduler.nextTriggerTime(next, repeatRule);
            if (next > 0) {
                scheduleNext(context, id, title, body, repeatRule, next, next, 0, ringCount, intervalMs, soundEnabled, vibrateEnabled);
                storePending(context, id, title, body, next, next, repeatRule, 0, ringCount, intervalMs, soundEnabled, vibrateEnabled);
                return;
            }
        }
        prefs.edit().remove(id).commit();
        ReminderGuardService.syncState(context);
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
            Intent show = new Intent(context, ReminderAlarmActivity.class);
            show.setAction(ReminderNotifications.ACTION_ALARM_SCREEN);
            show.putExtra("id", id);
            show.putExtra("title", title);
            show.putExtra("body", body == null ? "" : body);
            show.putExtra("triggerAt", triggerAt);
            show.putExtra("soundEnabled", soundEnabled);
            show.putExtra("vibrateEnabled", vibrateEnabled);
            show.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent showIntent = PendingIntent.getActivity(context, id.hashCode(), show, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            manager.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAt, showIntent), pending);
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
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(id, stored.toString()).commit();
        } catch (Exception ignored) {}
    }

}
