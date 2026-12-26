import type { SqliteDriver } from '@/database';
import { DefaultSettingsService } from './settingsService';

const SETTINGS_KEY = 'alarm.settings.v1';

export type AlarmNotificationMode = 'sound_vibrate' | 'sound' | 'vibrate' | 'silent';
export type AlarmRingMode = 'once' | 'three';
export type AlarmFollowUpMinutes = 1 | 3 | 5 | 10;

export interface AlarmSettings {
  defaultEnabled: boolean;
  notificationMode: AlarmNotificationMode;
  ringMode: AlarmRingMode;
  followUpMinutes: AlarmFollowUpMinutes;
}

export const DEFAULT_ALARM_SETTINGS: AlarmSettings = {
  defaultEnabled: true,
  notificationMode: 'sound_vibrate',
  ringMode: 'once',
  followUpMinutes: 5,
};

function normalize(input: Partial<AlarmSettings>): AlarmSettings {
  const notificationMode = ['sound_vibrate', 'sound', 'vibrate', 'silent'].includes(String(input.notificationMode))
    ? input.notificationMode as AlarmNotificationMode
    : DEFAULT_ALARM_SETTINGS.notificationMode;
  const ringMode = input.ringMode === 'three' ? 'three' : 'once';
  const minutes = Number(input.followUpMinutes);
  const followUpMinutes: AlarmFollowUpMinutes = minutes === 1 || minutes === 3 || minutes === 5 || minutes === 10 ? minutes : 5;
  return {
    defaultEnabled: input.defaultEnabled !== false,
    notificationMode,
    ringMode,
    followUpMinutes,
  };
}

export class DefaultAlarmSettingsService {
  private readonly settings: DefaultSettingsService;

  constructor(driver: SqliteDriver) {
    this.settings = new DefaultSettingsService(driver);
  }

  async get(): Promise<AlarmSettings> {
    const raw = await this.settings.get(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_ALARM_SETTINGS };
    try { return normalize(JSON.parse(raw) as Partial<AlarmSettings>); }
    catch { return { ...DEFAULT_ALARM_SETTINGS }; }
  }

  async save(input: AlarmSettings): Promise<AlarmSettings> {
    const normalized = normalize(input);
    await this.settings.set(SETTINGS_KEY, JSON.stringify(normalized));
    return normalized;
  }
}
