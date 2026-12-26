/** 根据事项计划时间与提前/延后分钟数，计算真正触发原生提醒的时间。 */
export function reminderTriggerAt(scheduledAt: number, remindBeforeMinutes = 0, remindAfterMinutes = 0): number {
  if (remindBeforeMinutes > 0) return scheduledAt - remindBeforeMinutes * 60_000;
  if (remindAfterMinutes > 0) return scheduledAt + remindAfterMinutes * 60_000;
  return scheduledAt;
}
