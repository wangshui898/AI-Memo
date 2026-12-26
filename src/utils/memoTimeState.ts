export const MEMO_DUE_GRACE_MS = 60_000;
export const MEMO_UPCOMING_WINDOW_MS = 2 * 60 * 60 * 1000;
export const MEMO_FAST_PULSE_WINDOW_MS = 60 * 60 * 1000;
export const MEMO_STEADY_RED_WINDOW_MS = 30 * 60 * 1000;

export type MemoTimeState = 'normal' | 'upcoming' | 'due' | 'overdue';
export type MemoTimeUrgency = 'normal' | 'two-hour' | 'one-hour' | 'imminent' | 'due' | 'overdue';

/**
 * 倒计时视觉分级：>2h 普通；≤2h 慢呼吸；≤1h 快呼吸；≤30m 深红常亮；到点当分钟常亮；满一分钟过期。
 */
export function memoTimeUrgency(status: 'active' | 'completed', scheduledAt: number | null, now: number): MemoTimeUrgency {
  if (status !== 'active' || scheduledAt === null) return 'normal';
  if (scheduledAt <= now - MEMO_DUE_GRACE_MS) return 'overdue';
  if (scheduledAt <= now) return 'due';
  const remaining = scheduledAt - now;
  if (remaining <= MEMO_STEADY_RED_WINDOW_MS) return 'imminent';
  if (remaining <= MEMO_FAST_PULSE_WINDOW_MS) return 'one-hour';
  if (remaining <= MEMO_UPCOMING_WINDOW_MS) return 'two-hour';
  return 'normal';
}

export function memoTimeState(status: 'active' | 'completed', scheduledAt: number | null, now: number): MemoTimeState {
  const urgency = memoTimeUrgency(status, scheduledAt, now);
  if (urgency === 'overdue' || urgency === 'due' || urgency === 'normal') return urgency;
  return 'upcoming';
}

/** 检查上一次时钟到本次时钟之间是否跨过到期/进入即将提醒的边界。 */
export function crossedMemoTimeBoundary(previous: number, current: number, scheduledTimes: Array<number | null>): boolean {
  if (current <= previous) return current < previous;
  return scheduledTimes.some((scheduledAt) => {
    if (scheduledAt === null) return false;
    const enterUpcoming = scheduledAt - MEMO_UPCOMING_WINDOW_MS;
    const becomeOverdue = scheduledAt + MEMO_DUE_GRACE_MS;
    return (previous < enterUpcoming && current >= enterUpcoming)
      || (previous < becomeOverdue && current >= becomeOverdue);
  });
}
