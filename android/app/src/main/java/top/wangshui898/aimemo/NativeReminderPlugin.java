package top.wangshui898.aimemo;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.net.Uri;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PermissionState;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

@CapacitorPlugin(
    name = "NativeReminder",
    permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
)
public class NativeReminderPlugin extends Plugin {
    private static final String PREFS = "ai_memo_reminders";

    @PluginMethod
    public void schedule(PluginCall call) {
        try {
            String id = call.getString("id");
            String title = call.getString("title", "AI 备忘录提醒");
            String body = call.getString("body", "");
            long triggerAt = call.getLong("triggerAt", 0L);
            String repeatRule = call.getString("repeatRule", null);
            Integer requestedRingCount = call.getInt("ringCount", 1);
            int ringCount = Math.max(1, Math.min(3, requestedRingCount == null ? 1 : requestedRingCount));
            Long requestedInterval = call.getLong("intervalMs", 300000L);
            long intervalMs = Math.max(60000L, requestedInterval == null ? 300000L : requestedInterval);
            Boolean requestedSound = call.getBoolean("soundEnabled", true);
            boolean soundEnabled = requestedSound == null || requestedSound;
            Boolean requestedVibrate = call.getBoolean("vibrateEnabled", true);
            boolean vibrateEnabled = requestedVibrate == null || requestedVibrate;
            if (id == null || triggerAt <= 0) {
                call.reject("缺少 id 或 triggerAt。");
                return;
            }
            if (triggerAt <= System.currentTimeMillis()) {
                call.reject("提醒时间已经过去。");
                return;
            }
            ReminderChannels.ensure(getContext(), soundEnabled, vibrateEnabled);
            storePending(id, title, body, triggerAt, repeatRule, ringCount, intervalMs, soundEnabled, vibrateEnabled, 0, triggerAt);
            setAlarm(id, title, body, triggerAt, repeatRule, ringCount, intervalMs, soundEnabled, vibrateEnabled, 0, triggerAt);
            ReminderGuardService.syncState(getContext());
            JSObject result = new JSObject();
            result.put("scheduled", true);
            result.put("exact", Build.VERSION.SDK_INT < Build.VERSION_CODES.S || canScheduleExactAlarms());
            result.put("notificationId", id.hashCode());
            call.resolve(result);
        } catch (Exception error) {
            call.reject("注册提醒失败。", error);
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String id = call.getString("id");
        if (id == null) {
            call.reject("缺少 id。");
            return;
        }
        cancelAlarm(id);
        try { getContext().stopService(new Intent(getContext(), ReminderRingService.class)); } catch (Exception ignored) {}
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Set<String> triggered = new HashSet<>(prefs.getStringSet("triggered", new HashSet<String>()));
        SharedPreferences.Editor editor = prefs.edit().remove(id).remove("triggered:" + id);
        if (triggered.remove(id)) editor.putStringSet("triggered", triggered);
        // 关闭操作必须同步落盘：否则用户立刻划掉 App 时，尚未完成的 apply 可能留下旧任务。
        editor.commit();
        NotificationManager notifications = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        if (notifications != null) notifications.cancel(id.hashCode());
        ReminderGuardService.syncState(getContext());
        call.resolve();
    }

    @PluginMethod
    public void hasExactAlarmPermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("value", canScheduleExactAlarms());
        call.resolve(result);
    }

    @PluginMethod
    public void requestExactAlarmPermission(PluginCall call) {
        if (canScheduleExactAlarms()) {
            call.resolve();
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("无法打开精确闹钟设置。", error);
        }
    }

    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        JSObject result = new JSObject();
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        result.put("value", pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        call.resolve(result);
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
                call.resolve();
            } catch (Exception fallbackError) {
                call.reject("无法打开电池优化设置。", fallbackError);
            }
        }
    }

    @PluginMethod
    public void hasNotificationPermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("value", hasNotificationAccess());
        call.resolve(result);
    }

    @PluginMethod
    public void hasFullScreenIntentPermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("value", canUseFullScreenIntent());
        call.resolve(result);
    }

    @PluginMethod
    public void requestFullScreenIntentPermission(PluginCall call) {
        if (canUseFullScreenIntent()) {
            call.resolve();
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                Intent intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("无法打开全屏通知权限设置。", error);
        }
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (hasNotificationAccess()) {
            call.resolve();
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
            return;
        }
        openNotificationSettings(call);
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        if (hasNotificationAccess()) {
            call.resolve();
            return;
        }
        openNotificationSettings(call);
    }

    private void openNotificationSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("无法打开通知设置。", error);
        }
    }

    @PluginMethod
    public void hasMicrophonePermission(PluginCall call) {
        JSObject result = new JSObject();
        boolean granted = getContext().checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED;
        result.put("value", granted);
        call.resolve(result);
    }

    @PluginMethod
    public void requestMicrophonePermission(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("无法打开应用设置。", error);
        }
    }

    @PluginMethod
    public void getTriggered(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Set<String> triggered = new HashSet<>(prefs.getStringSet("triggered", new HashSet<String>()));
        // Backward compatibility for builds that stored boolean keys named triggered:<id>.
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            if (entry.getKey().startsWith("triggered:") && Boolean.TRUE.equals(entry.getValue())) {
                triggered.add(entry.getKey().substring("triggered:".length()));
            }
        }
        JSObject result = new JSObject();
        result.put("ids", new JSONArray(new ArrayList<>(triggered)));
        call.resolve(result);
    }

    @PluginMethod
    public void clearTriggered(PluginCall call) {
        SharedPreferences.Editor editor = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove("triggered");
        for (String key : getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getAll().keySet()) {
            if (key.startsWith("triggered:")) editor.remove(key);
        }
        editor.commit();
        call.resolve();
    }

    @PluginMethod
    public void pruneStored(PluginCall call) {
        try {
            JSONArray keepArray = call.getArray("ids");
            Set<String> keep = new HashSet<>();
            if (keepArray != null) {
                for (int i = 0; i < keepArray.length(); i += 1) keep.add(keepArray.optString(i));
            }
            SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            Set<String> triggered = new HashSet<>(prefs.getStringSet("triggered", new HashSet<String>()));
            JSONArray present = new JSONArray();
            Set<String> presentIds = new HashSet<>();
            SharedPreferences.Editor editor = prefs.edit();
            int pruned = 0;
            for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
                String id = entry.getKey();
                if (id == null || id.equals("triggered") || id.startsWith("triggered:")) continue;
                if (!(entry.getValue() instanceof String)) continue;
                if (keep.contains(id)) {
                    presentIds.add(id);
                    continue;
                }
                cancelAlarm(id);
                editor.remove(id).remove("triggered:" + id);
                pruned += 1;
            }
            for (String id : new HashSet<>(triggered)) {
                if (keep.contains(id)) continue;
                cancelAlarm(id);
                triggered.remove(id);
                editor.remove(id).remove("triggered:" + id);
                pruned += 1;
            }
            editor.putStringSet("triggered", triggered);
            editor.commit();
            for (String id : presentIds) present.put(id);
            ReminderGuardService.syncState(getContext());
            JSObject result = new JSObject();
            result.put("pruned", pruned);
            result.put("present", present);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("清理系统闹钟残留失败。", error);
        }
    }

    @PluginMethod
    public void isReminderGuardRunning(PluginCall call) {
        JSObject result = new JSObject();
        result.put("value", ReminderGuardService.isRunning());
        call.resolve(result);
    }

    @PluginMethod
    public void requestAutoStartPermission(PluginCall call) {
        String[][] targets = {
            {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
            {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
            {"com.honor.systemmanager", "com.honor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
            {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
            {"com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity"},
            {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
            {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
            {"com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"}
        };
        for (String[] target : targets) {
            try {
                Intent intent = new Intent().setComponent(new ComponentName(target[0], target[1]));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (getContext().getPackageManager().resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY) == null) continue;
                getContext().startActivity(intent);
                call.resolve();
                return;
            } catch (Exception ignored) {}
        }
        try {
            Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
            details.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(details);
            call.resolve();
        } catch (Exception error) {
            call.reject("无法打开自启动或应用设置。", error);
        }
    }

    @PluginMethod
    public void rescheduleStored(PluginCall call) {
        try {
            ReminderRescheduler.reschedule(getContext());
            call.resolve();
        } catch (Exception error) {
            call.reject("恢复系统闹钟失败。", error);
        }
    }

    private void storePending(String id, String title, String body, long triggerAt, String repeatRule,
                              int ringCount, long intervalMs, boolean soundEnabled, boolean vibrateEnabled,
                              int ringIndex, long originalTriggerAt) {
        try {
            JSONObject item = new JSONObject();
            item.put("title", title);
            item.put("body", body);
            item.put("triggerAt", triggerAt);
            item.put("originalTriggerAt", originalTriggerAt);
            item.put("repeatRule", repeatRule == null ? JSONObject.NULL : repeatRule);
            item.put("ringCount", ringCount);
            item.put("intervalMs", intervalMs);
            item.put("soundEnabled", soundEnabled);
            item.put("vibrateEnabled", vibrateEnabled);
            item.put("ringIndex", ringIndex);
            getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(id, item.toString()).commit();
        } catch (Exception ignored) {}
    }

    private void setAlarm(String id, String title, String body, long triggerAt, String repeatRule,
                          int ringCount, long intervalMs, boolean soundEnabled, boolean vibrateEnabled,
                          int ringIndex, long originalTriggerAt) {
        AlarmManager manager = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        Intent intent = new Intent(getContext(), ReminderReceiver.class);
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
        PendingIntent pending = PendingIntent.getBroadcast(getContext(), id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (manager != null) {
            Intent show = new Intent(getContext(), ReminderAlarmActivity.class);
            show.setAction(ReminderNotifications.ACTION_ALARM_SCREEN);
            show.putExtra("id", id);
            show.putExtra("title", title);
            show.putExtra("body", body == null ? "" : body);
            show.putExtra("triggerAt", triggerAt);
            show.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent showIntent = PendingIntent.getActivity(getContext(), id.hashCode(), show, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()) {
                manager.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAt, showIntent), pending);
            } else {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
            }
        }
    }

    private void cancelAlarm(String id) {
        AlarmManager manager = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        Intent intent = new Intent(getContext(), ReminderReceiver.class);
        intent.setAction("top.wangshui898.aimemo.REMINDER");
        PendingIntent pending = PendingIntent.getBroadcast(getContext(), id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (manager != null) {
            manager.cancel(pending);
        }
    }

    private boolean canScheduleExactAlarms() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true;
        }
        AlarmManager manager = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        return manager != null && manager.canScheduleExactAlarms();
    }

    private boolean hasNotificationAccess() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        NotificationManager manager = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        return manager != null && manager.areNotificationsEnabled();
    }

    private boolean canUseFullScreenIntent() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true;
        NotificationManager manager = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        return manager != null && manager.canUseFullScreenIntent();
    }

}
