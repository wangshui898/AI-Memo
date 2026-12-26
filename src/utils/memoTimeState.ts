export const MEMO_DUE_GRACE_MS = 60_000;
export const MEMO_UPCOMING_WINDOW_MS = 2 * 60 * 60 * 1000;

export type MemoTimeState = 'normal' | 'upcoming' | 'due' | 'overdue';

export function memoTimeState(status: 'active' | 'completed', scheduledAt: number | null, now: number): MemoTimeState {
  if (status !== 'active' || scheduledAt === null) return 'normal';
  if (scheduledAt <= now - MEMO_DUE_GRACE_MS) return 'overdue';
  if (scheduledAt <= now) return 'due';
  if (scheduledAt <= now + MEMO_UPCOMING_WINDOW_MS) return 'upcoming';
  return 'normal';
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
