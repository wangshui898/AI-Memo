/** 根据事项计划时间与提前/延后分钟数，计算真正触发原生提醒的时间。 */
export function reminderTriggerAt(scheduledAt: number, remindBeforeMinutes = 0, remindAfterMinutes = 0): number {
  if (remindBeforeMinutes > 0) return scheduledAt - remindBeforeMinutes * 60_000;
  if (remindAfterMinutes > 0) return scheduledAt + remindAfterMinutes * 60_000;
  return scheduledAt;
}

/** 以实际提醒时间相对计划时间的偏移调整：负数表示提前，正数表示延后。 */
export function shiftReminderOffset(remindBeforeMinutes: number, remindAfterMinutes: number, deltaMinutes: number): { remindBeforeMinutes: number; remindAfterMinutes: number } {
  const currentOffset = remindAfterMinutes - remindBeforeMinutes;
  const nextOffset = currentOffset + deltaMinutes;
  return {
    remindBeforeMinutes: Math.max(0, -nextOffset),
    remindAfterMinutes: Math.max(0, nextOffset),
  };
}
