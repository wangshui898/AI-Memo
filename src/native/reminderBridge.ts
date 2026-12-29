import { Capacitor, registerPlugin } from '@capacitor/core';

export interface ReminderScheduleInput {
  id: string;
  title: string;
  body: string;
  triggerAt: number;
  repeatRule?: string | null;
  ringCount?: 1 | 3;
  intervalMs?: number;
  soundEnabled?: boolean;
  vibrateEnabled?: boolean;
}

interface NativeReminderPlugin {
  schedule(input: ReminderScheduleInput): Promise<{ scheduled: boolean; notificationId?: number; exact?: boolean }>;
  cancel(input: { id: string }): Promise<void>;
  hasExactAlarmPermission(): Promise<{ value: boolean }>;
  requestExactAlarmPermission(): Promise<void>;
  hasNotificationPermission(): Promise<{ value: boolean }>;
  requestNotificationPermission(): Promise<void>;
  hasFullScreenIntentPermission(): Promise<{ value: boolean }>;
  requestFullScreenIntentPermission(): Promise<void>;
  isIgnoringBatteryOptimizations(): Promise<{ value: boolean }>;
  requestIgnoreBatteryOptimizations(): Promise<void>;
  hasMicrophonePermission(): Promise<{ value: boolean }>;
  requestMicrophonePermission(): Promise<void>;
  getTriggered(): Promise<{ ids: string[] }>;
  clearTriggered(): Promise<void>;
  rescheduleStored(): Promise<void>;
  pruneStored(input: { ids: string[] }): Promise<{ pruned: number; present: string[] }>;
  isReminderGuardRunning(): Promise<{ value: boolean }>;
  openAppDetails(): Promise<void>;
}

const native = registerPlugin<NativeReminderPlugin>('NativeReminder');

export const reminderBridge = {
  isNative: Capacitor.isNativePlatform(),
  async schedule(input: ReminderScheduleInput): Promise<{ scheduled: boolean; notificationId: number | null; exact: boolean }> {
    if (this.isNative) {
      const result = await native.schedule(input);
      return {
        scheduled: result.scheduled,
        notificationId: typeof result.notificationId === 'number' ? result.notificationId : null,
        exact: result.exact !== false,
      };
    }
    return { scheduled: true, notificationId: null, exact: true };
  },
  async cancel(id: string): Promise<void> {
    if (this.isNative) {
      await native.cancel({ id });
    }
  },
  async hasExactAlarmPermission(): Promise<boolean> {
    return this.isNative ? (await native.hasExactAlarmPermission()).value : true;
  },
  async requestExactAlarmPermission(): Promise<void> {
    if (this.isNative) {
      await native.requestExactAlarmPermission();
    }
  },
  async hasNotificationPermission(): Promise<boolean> {
    return this.isNative ? (await native.hasNotificationPermission()).value : true;
  },
  async requestNotificationPermission(): Promise<void> {
    if (this.isNative) {
      await native.requestNotificationPermission();
    }
  },
  async hasFullScreenIntentPermission(): Promise<boolean> {
    return this.isNative ? (await native.hasFullScreenIntentPermission()).value : true;
  },
  async requestFullScreenIntentPermission(): Promise<void> {
    if (this.isNative) await native.requestFullScreenIntentPermission();
  },
  async isIgnoringBatteryOptimizations(): Promise<boolean> {
    return this.isNative ? (await native.isIgnoringBatteryOptimizations()).value : true;
  },
  async requestIgnoreBatteryOptimizations(): Promise<void> {
    if (this.isNative) {
      await native.requestIgnoreBatteryOptimizations();
    }
  },
  async hasMicrophonePermission(): Promise<boolean> {
    return this.isNative ? (await native.hasMicrophonePermission()).value : true;
  },
  async requestMicrophonePermission(): Promise<void> {
    if (this.isNative) await native.requestMicrophonePermission();
  },
  async getTriggered(): Promise<string[]> {
    return this.isNative ? (await native.getTriggered()).ids : [];
  },
  async clearTriggered(): Promise<void> {
    if (this.isNative) {
      await native.clearTriggered();
    }
  },
  /** 冷启动时让原生层按已保存的待触发元数据恢复系统任务，不阻塞 WebView 首屏。 */
  async rescheduleStored(): Promise<void> {
    if (this.isNative) await native.rescheduleStored();
  },
  async pruneStored(ids: string[]): Promise<{ pruned: number; present: string[] }> {
    return this.isNative ? native.pruneStored({ ids }) : { pruned: 0, present: [...ids] };
  },
  async isReminderGuardRunning(): Promise<boolean> {
    return this.isNative ? (await native.isReminderGuardRunning()).value : true;
  },
  async openAppDetails(): Promise<void> {
    if (this.isNative) await native.openAppDetails();
  },
};
