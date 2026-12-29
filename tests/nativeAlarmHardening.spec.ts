import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('native alarm hardening contract', () => {
  it('persists pending metadata synchronously, falls back to inexact scheduling and prunes stale native tasks', () => {
    const plugin = read('android/app/src/main/java/top/wangshui898/aimemo/NativeReminderPlugin.java');
    const receiver = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderReceiver.java');
    const rescheduler = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderRescheduler.java');

    expect(plugin).toContain('putString(id, item.toString()).commit()');
    expect(plugin).toContain('editor.commit()');
    expect(receiver).toContain('putString(id, stored.toString()).commit()');
    expect(rescheduler).toContain('putString(id, item.toString()).commit()');
    expect(plugin).toContain('manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)');
    expect(plugin).toContain('public void pruneStored(PluginCall call)');
    expect(plugin).toContain('result.put("present", present)');
    expect(plugin).toContain('public void requestAutoStartPermission(PluginCall call)');
    expect(plugin).toContain('miui.intent.action.OP_AUTO_START');
    expect(plugin).toContain('com.hihonor.systemmanager');
    expect(plugin).toContain('com.hihonor.systemmanager.StartupAppControlActivity');
    expect(plugin).toContain('com.oplus.battery');
    expect(plugin).toContain('com.oplus.startupapp.view.StartupAppListActivity');
    expect(plugin).toContain('com.oneplus.security.autostart.AutoStartAppListActivity');
    expect(plugin).toContain('com.oplus.safe');
    expect(plugin).toContain('tryStartSettingsIntent(intent)');
    expect(plugin).not.toContain('resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)');
    expect(receiver).toContain('if (!prefs.contains(id)) return;');
    expect(receiver).toContain('prefs.edit().remove(id).commit()');
  });

  it('declares a background reminder guard, exact-alarm auto grant and boot re-scheduling', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    const guard = read('android/app/src/main/java/top/wangshui898/aimemo/ReminderGuardService.java');
    const main = read('src/main.ts');
    const permissions = read('src/components/PermissionSettings.vue');
    const alarmView = read('src/views/AlarmView.vue');

    expect(manifest).toContain('android.permission.USE_EXACT_ALARM');
    expect(manifest).toContain('android.permission.FOREGROUND_SERVICE_SPECIAL_USE');
    expect(manifest).toContain('android:name=".ReminderGuardService"');
    expect(manifest).toContain('android:foregroundServiceType="specialUse"');
    expect(manifest).toContain('android:stopWithTask="false"');
    expect(manifest).toContain('android.intent.action.BOOT_COMPLETED');
    expect(manifest).toContain('android.intent.action.MY_PACKAGE_REPLACED');
    expect(guard).toContain('return START_STICKY;');
    expect(main).toContain('services.reminder.synchronizeNativeSchedules()');
    expect(permissions).toContain("title: '全屏闹钟权限'");
    expect(permissions).toContain("title: '自启动与后台运行'");
    expect(permissions).toContain("title: '提醒守护服务'");
    expect(permissions).toContain('reminderBridge.requestAutoStartPermission()');
    expect(alarmView).not.toContain('reminderBridge.requestAutoStartPermission()');
    expect(alarmView).not.toContain("key: 'autoStart'");
    expect(alarmView).not.toContain('点哪一项就只进入哪一项设置');
  });
});
