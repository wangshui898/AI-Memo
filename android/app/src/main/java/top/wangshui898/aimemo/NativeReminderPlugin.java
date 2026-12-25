package top.wangshui898.aimemo;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.net.Uri;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashSet;
import java.util.Set;

@CapacitorPlugin(name = "NativeReminder")
public class NativeReminderPlugin extends Plugin {
    private static final String PREFS = "ai_memo_reminders";
    private static final String CHANNEL_ID = "ai_memo_reminders_channel";

    @PluginMethod
    public void schedule(PluginCall call) {
        try {
            String id = call.getString("id");
            String title = call.getString("title", "AI 备忘录提醒");
            String body = call.getString("body", "");
            long triggerAt = call.getLong("triggerAt", 0L);
            String repeatRule = call.getString("repeatRule", null);
            if (id == null || triggerAt <= 0) {
                call.reject("缺少 id 或 triggerAt。");
                return;
            }
            ensureChannel();
            storePending(id, title, body, triggerAt, repeatRule);
            setAlarm(id, title, body, triggerAt, repeatRule);
            JSObject result = new JSObject();
            result.put("scheduled", true);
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
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(id).apply();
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
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("无法打开电池优化设置。", error);
        }
    }

    @PluginMethod
    public void hasNotificationPermission(PluginCall call) {
        JSObject result = new JSObject();
        boolean granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU;
        if (!granted) {
            NotificationManager manager = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
            granted = manager != null && manager.areNotificationsEnabled();
        }
        result.put("value", granted);
        call.resolve(result);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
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
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("无法打开应用设置。", error);
        }
    }

    @PluginMethod
    public void getTriggered(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Set<String> triggered = prefs.getStringSet("triggered", new HashSet<String>());
        JSObject result = new JSObject();
        result.put("ids", new JSONArray(new ArrayList<String>(triggered)));
        call.resolve(result);
    }

    @PluginMethod
    public void clearTriggered(PluginCall call) {
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove("triggered").apply();
        call.resolve();
    }

    private void storePending(String id, String title, String body, long triggerAt, String repeatRule) {
        try {
            JSONObject item = new JSONObject();
            item.put("title", title);
            item.put("body", body);
            item.put("triggerAt", triggerAt);
            item.put("repeatRule", repeatRule == null ? JSONObject.NULL : repeatRule);
            getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(id, item.toString()).apply();
        } catch (Exception ignored) {}
    }

    private void setAlarm(String id, String title, String body, long triggerAt, String repeatRule) {
        AlarmManager manager = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        Intent intent = new Intent(getContext(), ReminderReceiver.class);
        intent.setAction("top.wangshui898.aimemo.REMINDER");
        intent.putExtra("id", id);
        intent.putExtra("title", title);
        intent.putExtra("body", body);
        intent.putExtra("triggerAt", triggerAt);
        intent.putExtra("repeatRule", repeatRule);
        PendingIntent pending = PendingIntent.getBroadcast(getContext(), id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (manager != null && canScheduleExactAlarms()) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
        } else if (manager != null) {
            manager.set(AlarmManager.RTC_WAKEUP, triggerAt, pending);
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

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "备忘录提醒", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("AI 备忘录的计划与定时提醒");
        if (manager != null) {
            manager.createNotificationChannel(channel);
        }
    }
}