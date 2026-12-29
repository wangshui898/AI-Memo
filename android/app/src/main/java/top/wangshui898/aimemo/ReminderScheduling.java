package top.wangshui898.aimemo;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONObject;

/** 统一维护系统闹钟、提前预备唤醒和取消时的 PendingIntent，避免三处调度逻辑分叉。 */
final class ReminderScheduling {
    static final String PREFS = "ai_memo_reminders";
    static final String ACTION_REMINDER = "top.wangshui898.aimemo.REMINDER";
    static final String ACTION_PREARM = "top.wangshui898.aimemo.REMINDER_PREARM";
    static final long PREARM_LEAD_MS = 5 * 60_000L;
    private static final long INEXACT_PREARM_LEAD_MS = 10 * 60_000L;
    private static final int PENDING_FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    private ReminderScheduling() {}

    static void schedule(Context context, String id, String title, String body, long triggerAt,
                         String repeatRule, int ringCount, long intervalMs, boolean soundEnabled,
                         boolean vibrateEnabled, int ringIndex, long originalTriggerAt) {
        Context app = appContext(context);
        AlarmManager manager = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        Intent reminder = reminderIntent(app, id, title, body, triggerAt, repeatRule, ringCount,
            intervalMs, soundEnabled, vibrateEnabled, ringIndex, originalTriggerAt);
        PendingIntent pending = PendingIntent.getBroadcast(app, id.hashCode(), reminder, PENDING_FLAGS);
        Intent show = showIntent(app, id, title, body, triggerAt, soundEnabled, vibrateEnabled);
        PendingIntent showPending = PendingIntent.getActivity(app, id.hashCode(), show, PENDING_FLAGS);
        boolean exact = canScheduleExact(manager);
        if (exact) {
            manager.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAt, showPending), pending);
        } else {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
        }
        try {
            schedulePreArm(app, manager, exact, id, title, body, triggerAt, repeatRule, ringCount,
                intervalMs, soundEnabled, vibrateEnabled, ringIndex, originalTriggerAt);
        } catch (Exception ignored) {
            // 预备唤醒只是抗厂商延迟的增强；权限被并发撤销或 ROM 拒绝时，主系统闹钟仍然有效。
        }
    }

    /** 提前唤醒守护服务，绕开部分厂商把到点广播延后数分钟的调度策略。 */
    private static void schedulePreArm(Context app, AlarmManager manager, boolean exact, String id,
                                       String title, String body, long triggerAt, String repeatRule,
                                       int ringCount, long intervalMs, boolean soundEnabled,
                                       boolean vibrateEnabled, int ringIndex, long originalTriggerAt) {
        long now = System.currentTimeMillis();
        if (triggerAt <= now + 1_000L) return;
        long lead = exact ? PREARM_LEAD_MS : INEXACT_PREARM_LEAD_MS;
        long preArmAt = Math.max(now + 500L, triggerAt - lead);
        Intent arm = new Intent(app, ReminderGuardService.class);
        arm.setAction(ACTION_PREARM);
        putReminderExtras(arm, id, title, body, triggerAt, repeatRule, ringCount, intervalMs,
            soundEnabled, vibrateEnabled, ringIndex, originalTriggerAt);
        int requestCode = ("prearm:" + id).hashCode();
        PendingIntent pending = PendingIntent.getForegroundService(app, requestCode, arm, PENDING_FLAGS);
        if (exact) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, preArmAt, pending);
        } else {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, preArmAt, pending);
        }
    }

    static void cancel(Context context, String id) {
        Context app = appContext(context);
        AlarmManager manager = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (manager != null) {
            Intent reminder = new Intent(app, ReminderReceiver.class).setAction(ACTION_REMINDER);
            manager.cancel(PendingIntent.getBroadcast(app, id.hashCode(), reminder, PENDING_FLAGS));
            Intent arm = new Intent(app, ReminderGuardService.class).setAction(ACTION_PREARM);
            manager.cancel(PendingIntent.getForegroundService(app, ("prearm:" + id).hashCode(), arm, PENDING_FLAGS));
        }
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove("claim:" + id).commit();
    }

    static boolean isPendingAt(Context context, String id, long expectedTriggerAt) {
        if (id == null || expectedTriggerAt <= 0) return false;
        String raw = appContext(context).getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(id, null);
        if (raw == null) return false;
        try {
            return new JSONObject(raw).optLong("triggerAt", -1L) == expectedTriggerAt;
        } catch (Exception ignored) {
            return false;
        }
    }

    static Intent reminderIntentFrom(Context context, Intent source) {
        Intent fire = new Intent(appContext(context), ReminderReceiver.class).setAction(ACTION_REMINDER);
        if (source != null && source.getExtras() != null) fire.putExtras(source.getExtras());
        return fire;
    }

    private static Intent reminderIntent(Context app, String id, String title, String body, long triggerAt,
                                         String repeatRule, int ringCount, long intervalMs,
                                         boolean soundEnabled, boolean vibrateEnabled, int ringIndex,
                                         long originalTriggerAt) {
        Intent intent = new Intent(app, ReminderReceiver.class).setAction(ACTION_REMINDER);
        putReminderExtras(intent, id, title, body, triggerAt, repeatRule, ringCount, intervalMs,
            soundEnabled, vibrateEnabled, ringIndex, originalTriggerAt);
        return intent;
    }

    private static Intent showIntent(Context app, String id, String title, String body, long triggerAt,
                                     boolean soundEnabled, boolean vibrateEnabled) {
        Intent show = new Intent(app, ReminderAlarmActivity.class);
        show.setAction(ReminderNotifications.ACTION_ALARM_SCREEN);
        show.putExtra("id", id);
        show.putExtra("title", title);
        show.putExtra("body", body == null ? "" : body);
        show.putExtra("triggerAt", triggerAt);
        show.putExtra("soundEnabled", soundEnabled);
        show.putExtra("vibrateEnabled", vibrateEnabled);
        show.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return show;
    }

    private static void putReminderExtras(Intent intent, String id, String title, String body, long triggerAt,
                                          String repeatRule, int ringCount, long intervalMs,
                                          boolean soundEnabled, boolean vibrateEnabled, int ringIndex,
                                          long originalTriggerAt) {
        intent.putExtra("id", id);
        intent.putExtra("title", title);
        intent.putExtra("body", body == null ? "" : body);
        intent.putExtra("triggerAt", triggerAt);
        intent.putExtra("originalTriggerAt", originalTriggerAt);
        intent.putExtra("repeatRule", repeatRule);
        intent.putExtra("ringCount", ringCount);
        intent.putExtra("intervalMs", intervalMs);
        intent.putExtra("soundEnabled", soundEnabled);
        intent.putExtra("vibrateEnabled", vibrateEnabled);
        intent.putExtra("ringIndex", ringIndex);
    }

    private static boolean canScheduleExact(AlarmManager manager) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms();
    }

    private static Context appContext(Context context) {
        Context app = context.getApplicationContext();
        return app == null ? context : app;
    }
}
