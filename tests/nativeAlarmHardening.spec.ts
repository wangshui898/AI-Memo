import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('native alarm hardening contract', () => {
  it('persists pending metadata synchronously, falls back to inexact scheduling and prunes stale native tasks', () => {
    const plugin = read('android/app/src/main/java/top/wangshui898/aimemo/NativeReminderPlugin.java');
    const receiver = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderReceiver.java');
    const rescheduler = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderRescheduler.java');
    const scheduling = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderScheduling.java');

    expect(plugin).toContain('putString(id, item.toString()).commit()');
    expect(plugin).toContain('editor.commit()');
    expect(receiver).toContain('putString(id, stored.toString()).commit()');
    expect(rescheduler).toContain('putString(id, item.toString()).commit()');
    expect(scheduling).toContain('manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)');
    expect(scheduling).toContain('manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, preArmAt, pending)');
    expect(plugin).toContain('public void pruneStored(PluginCall call)');
    expect(plugin).toContain('result.put("present", present)');
    expect(receiver).toContain('if (!prefs.contains(id)) return;');
    expect(receiver).toContain('if (!ReminderScheduling.isPendingAt(context, id, triggerAt)) return;');
    expect(receiver).toContain('prefs.edit().remove(id).commit()');
  });

  it('adds reliable background ring fallbacks for blocked foreground services and short wake windows', () => {
    const plugin = read('android/app/src/main/java/top/wangshui898/aimemo/NativeReminderPlugin.java');
    const receiver = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderReceiver.java');
    const ring = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderRingService.java');
    const activity = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderAlarmActivity.java');
    const notifications = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderNotifications.java');
    const channels = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderChannels.java');

    expect(receiver).toContain('boolean ringStarted = false;');
    expect(receiver).toContain('ReminderNotifications.showFallbackAudio(context');
    expect(ring).toContain('AudioAttributes.USAGE_ALARM');
    expect(ring).toContain('PowerManager.PARTIAL_WAKE_LOCK');
    expect(ring).toContain('ReminderNotifications.showFallbackAudio(this');
    expect(ring).toContain('static boolean isActiveFor(String id)');
    expect(activity).toContain('ensureRinging(intent, triggerAt);');
    expect(activity).toContain('ContextCompat.startForegroundService(this, ring);');
    expect(activity).toContain('ReminderNotifications.cancel(this, reminderId);');
    expect(notifications).toContain('static int fallbackId(String id)');
    expect(notifications).toContain('setOnlyAlertOnce(alertOnce)');
    expect(notifications).toContain('setFullScreenIntent(content, true)');
    expect(notifications).toContain('static void cancelFallback(Context context, String id)');
    expect(ring).toContain('ReminderNotifications.cancelFallback(this, id);');
    expect(channels).toContain('static String ensureFallbackAudio');
    expect(channels).toContain('RingtoneManager.TYPE_ALARM');
    expect(channels).toContain('.setUsage(AudioAttributes.USAGE_ALARM)');
    expect(plugin).toContain('ReminderNotifications.cancel(getContext(), id);');
  });

  it('guides manual OEM background settings through a reliable app details page instead of private auto-start components', () => {
    const plugin = read('android/app/src/main/java/top/wangshui898/aimemo/NativeReminderPlugin.java');
    const bridge = read('src/native/reminderBridge.ts');
    const service = read('src/services/reminderService.ts');
    const permissions = read('src/components/PermissionSettings.vue');
    const alarmView = read('src/views/AlarmView.vue');

    expect(plugin).toContain('public void openAppDetails(PluginCall call)');
    expect(plugin).toContain('Settings.ACTION_APPLICATION_DETAILS_SETTINGS');
    expect(plugin).not.toContain('requestAutoStartPermission');
    expect(plugin).not.toContain('com.oplus.battery');
    expect(plugin).not.toContain('com.oneplus.security');
    expect(plugin).not.toContain('resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)');
    expect(bridge).toContain('exact: result.exact !== false');
    expect(bridge).toContain('openAppDetails(): Promise<void>');
    expect(bridge).not.toContain('requestAutoStartPermission');
    expect(service).toContain('promptExactAlarm');
    expect(service).toContain('reminderBridge.requestExactAlarmPermission()');
    expect(plugin).toContain('Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM');
    expect(plugin).not.toMatch(/requestExactAlarmPermission[\s\S]{0,180}if \(canScheduleExactAlarms\(\)\)/);
    expect(permissions).toContain('触发闹钟的关键权限');
    expect(permissions).toContain("title: '精确闹钟权限'");
    expect(permissions).toContain("item.key === 'backgroundPolicy' || item.key === 'exactAlarm'");
    expect(permissions).toContain("item.key === 'exactAlarm' ? '管理' : '去设置'");
    expect(permissions).toContain("title: '通知权限'");
    expect(permissions).toContain("title: '全屏闹钟权限'");
    expect(permissions).toContain("title: '后台与电池优化'");
    expect(permissions).toContain("title: '厂商自启动与后台行为'");
    expect(permissions).toContain("title: '提醒守护服务'");
    expect(permissions).toContain("title: '麦克风权限'");
    expect(permissions).toContain('ColorOS / 一加：设置 > 应用 > 自启动');
    expect(permissions).toContain('reminderBridge.openAppDetails()');
    expect(permissions).not.toContain('requestAutoStartPermission');
    expect(alarmView).toContain('延迟几分钟甚至不响');
    expect(alarmView).toContain('ColorOS / 一加还需手动开启');
    expect(alarmView).not.toContain('reminderBridge.requestAutoStartPermission()');
    expect(alarmView).not.toContain("key: 'autoStart'");
  });

  it('declares a background reminder guard, exact-alarm auto grant and boot re-scheduling', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    const guard = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderGuardService.java');
    const scheduling = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderScheduling.java');
    const receiver = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderReceiver.java');
    const main = read('src/main.ts');

    expect(manifest).toContain('android.permission.SCHEDULE_EXACT_ALARM');
    expect(manifest).not.toContain('android.permission.USE_EXACT_ALARM');
    expect(manifest).toContain('android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK');
    expect(manifest).toContain('android.permission.FOREGROUND_SERVICE_SPECIAL_USE');
    expect(manifest).toContain('android:name=".ReminderGuardService"');
    expect(manifest).toContain('android:foregroundServiceType="specialUse"');
    expect(manifest).toContain('android:foregroundServiceType="mediaPlayback"');
    expect(manifest).toContain('android:stopWithTask="false"');
    expect(manifest).toContain('android.intent.action.BOOT_COMPLETED');
    expect(manifest).toContain('android.intent.action.MY_PACKAGE_REPLACED');
    expect(guard).toContain('return START_STICKY;');
    expect(manifest).toContain('android.permission.WAKE_LOCK');
    expect(scheduling).toContain('static final long PREARM_LEAD_MS = 5 * 60_000L;');
    expect(scheduling).toContain('PendingIntent.getForegroundService');
    expect(guard).toContain('ReminderScheduling.ACTION_PREARM.equals(intent.getAction())');
    expect(guard).toContain('acquireArmWakeLock(delay + ARM_GRACE_MS);');
    expect(guard).toContain('sendBroadcast(ReminderScheduling.reminderIntentFrom(this, source));');
    expect(receiver).toContain('if (!claimDelivery(context, id, triggerAt)) return;');
    expect(main).toContain('services.reminder.synchronizeNativeSchedules()');
  });
});
