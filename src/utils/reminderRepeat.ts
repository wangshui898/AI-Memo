export type ReminderRepeatRule = 'FREQ=HOURLY' | 'FREQ=DAILY' | 'FREQ=WEEKLY' | 'FREQ=MONTHLY' | null;

export const REMINDER_REPEAT_OPTIONS: Array<{ value: ReminderRepeatRule; label: string }> = [
  { value: null, label: '不重复' },
  { value: 'FREQ=HOURLY', label: '每小时' },
  { value: 'FREQ=DAILY', label: '每天' },
  { value: 'FREQ=WEEKLY', label: '每周' },
  { value: 'FREQ=MONTHLY', label: '每月' },
];

const MONTHLY_RULE = /^FREQ=MONTHLY(?:;BYMONTHDAY=([1-9]|[12]\d|3[01]))?$/;

function monthlyAnchor(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = value.trim().toUpperCase().match(MONTHLY_RULE);
  return match?.[1] ? Number(match[1]) : null;
}

export function normalizeReminderRepeatRule(value: unknown): ReminderRepeatRule {
  const key = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (key === 'FREQ=HOURLY') return 'FREQ=HOURLY';
  if (key === 'FREQ=DAILY') return 'FREQ=DAILY';
  if (key === 'FREQ=WEEKLY') return 'FREQ=WEEKLY';
  if (MONTHLY_RULE.test(key)) return 'FREQ=MONTHLY';
  return null;
}

export function isSupportedReminderRepeatRule(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return true;
  const key = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return ['NONE', 'ONCE', 'FREQ=HOURLY', 'FREQ=DAILY', 'FREQ=WEEKLY'].includes(key) || MONTHLY_RULE.test(key);
}

export function reminderRepeatLabel(value: unknown): string {
  const rule = normalizeReminderRepeatRule(value);
  return REMINDER_REPEAT_OPTIONS.find((item) => item.value === rule)?.label ?? '不重复';
}

/** 月重复把首次日号写入规则，短月落到月末后仍能在下个月回到原日号（例如 1/31→2/28→3/31）。 */
export function encodeReminderRepeatRule(value: unknown, timestamp: number): string | null {
  const rule = normalizeReminderRepeatRule(value);
  if (!rule) return null;
  if (rule !== 'FREQ=MONTHLY') return rule;
  const anchor = monthlyAnchor(value) ?? new Date(timestamp).getDate();
  return `FREQ=MONTHLY;BYMONTHDAY=${Math.min(31, Math.max(1, anchor))}`;
}

/** 按本地日历推进一个周期，保留原时刻。 */
export function nextReminderOccurrence(timestamp: number, value: unknown): number | null {
  const rule = normalizeReminderRepeatRule(value);
  if (!rule) return null;
  const next = new Date(timestamp);
  if (rule === 'FREQ=HOURLY') next.setHours(next.getHours() + 1);
  else if (rule === 'FREQ=DAILY') next.setDate(next.getDate() + 1);
  else if (rule === 'FREQ=WEEKLY') next.setDate(next.getDate() + 7);
  else {
    const anchor = monthlyAnchor(value) ?? next.getDate();
    const year = next.getFullYear();
    const month = next.getMonth() + 1;
    const target = new Date(year, month, 1, next.getHours(), next.getMinutes(), next.getSeconds(), next.getMilliseconds());
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(anchor, lastDay));
    return Number.isFinite(target.getTime()) ? target.getTime() : null;
  }
  return Number.isFinite(next.getTime()) ? next.getTime() : null;
}

/** 重复任务只能注册未来时间；若首次时间已过，则顺延至当前时刻后的最近一次。 */
export function firstFutureReminderOccurrence(timestamp: number, value: unknown, now = Date.now()): number | null {
  if (!normalizeReminderRepeatRule(value) || !Number.isFinite(timestamp)) return null;
  let next = timestamp;
  for (let guard = 0; next <= now && guard < 100_000; guard += 1) {
    const following = nextReminderOccurrence(next, value);
    if (following === null || following <= next) return null;
    next = following;
  }
  return next > now ? next : null;
}
