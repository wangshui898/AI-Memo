import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServices, type ServiceRegistry } from '@/services';
import { reminderBridge } from '@/native/reminderBridge';
import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';
import type { DatabaseManager } from '@/database';
import { encodeReminderRepeatRule, firstFutureReminderOccurrence, nextReminderOccurrence, normalizeReminderRepeatRule, reminderRepeatLabel } from '@/utils/reminderRepeat';

describe('reminder repeat rules', () => {
  it('rolls past hourly/daily/weekly/monthly starts forward to the next future occurrence', () => {
    const now = new Date(2026, 11, 25, 18, 0, 0, 0).getTime();
    const start = new Date(2026, 11, 25, 17, 0, 0, 0).getTime();
    expect(firstFutureReminderOccurrence(start, 'FREQ=HOURLY', now)).toBe(new Date(2026, 11, 25, 19, 0, 0, 0).getTime());
    expect(firstFutureReminderOccurrence(start, 'FREQ=DAILY', now)).toBe(new Date(2026, 11, 26, 17, 0, 0, 0).getTime());
    expect(firstFutureReminderOccurrence(start, 'FREQ=WEEKLY', now)).toBe(new Date(2027, 0, 1, 17, 0, 0, 0).getTime());
    expect(firstFutureReminderOccurrence(start, 'FREQ=MONTHLY', now)).toBe(new Date(2027, 0, 25, 17, 0, 0, 0).getTime());
    expect(firstFutureReminderOccurrence(start, 'FREQ=YEARLY', now)).toBeNull();
    expect(reminderRepeatLabel(null)).toBe('不重复');
    expect(reminderRepeatLabel('FREQ=HOURLY')).toBe('每小时');
  });

  it('keeps a month-end anchor across short months instead of drifting the day', () => {
    const january = new Date(2027, 0, 31, 8, 30, 0, 0).getTime();
    const rule = encodeReminderRepeatRule('FREQ=MONTHLY', january);
    expect(rule).toBe('FREQ=MONTHLY;BYMONTHDAY=31');
    expect(normalizeReminderRepeatRule(rule)).toBe('FREQ=MONTHLY');
    const february = nextReminderOccurrence(january, rule) as number;
    expect(new Date(february).getDate()).toBe(28);
    const march = nextReminderOccurrence(february, rule) as number;
    expect(new Date(march).getDate()).toBe(31);
    expect(new Date(march).getMonth()).toBe(2);
  });
});

describe('native reminder scheduling chain', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let services: ServiceRegistry;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    services = createServices(driver);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await manager.close();
  });

  it('persists native notification id and retries failed registrations after permission is granted', async () => {
    const remindAt = Date.now() + 3_600_000;
    const memo = await services.memo.create({ title: '吃药', content: '饭后服用', scheduledAt: remindAt });
    const scheduleSpy = vi.spyOn(reminderBridge, 'schedule').mockRejectedValueOnce(new Error('精确闹钟权限未开启。'));
    await expect(services.reminder.schedule(memo.id, remindAt)).rejects.toThrow('提醒未成功注册：精确闹钟权限未开启');
    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('failed');

    scheduleSpy.mockResolvedValueOnce({ scheduled: true, notificationId: 24680, exact: true });
    const reconciled = await services.reminder.reconcile();
    expect(reconciled).toMatchObject({ total: 1, synced: 1, failed: 0 });
    const reminder = await services.reminder.findByMemoId(memo.id);
    expect(reminder).toMatchObject({ status: 'scheduled', notificationId: 24680, remindAt });
  });

  it('backfills timed memos that never had a reminder row and excludes past, deleted and cancelled items', async () => {
    const future = Date.now() + 7_200_000;
    const timed = await services.memo.create({ title: '未来会议', scheduledAt: future });
    await services.memo.create({ title: '过去事项', scheduledAt: Date.now() - 60_000 });
    const deleted = await services.memo.create({ title: '已删除事项', scheduledAt: future });
    await services.memo.remove(deleted.id);
    const cancelled = await services.memo.create({ title: '手动关闭提醒', scheduledAt: future });
    await services.reminder.schedule(cancelled.id, future);
    await services.reminder.cancelByMemoId(cancelled.id);

    const reconciled = await services.reminder.reconcile();
    expect(reconciled).toMatchObject({ total: 1, synced: 1, failed: 0 });
    const scheduled = await services.reminder.list('scheduled');
    expect(scheduled.map((item) => item.memoId)).toEqual([timed.id]);
    expect(scheduled[0]).toMatchObject({ title: '未来会议', status: 'scheduled', remindAt: future });
    expect((await services.reminder.findByMemoId(cancelled.id))?.status).toBe('cancelled');
    expect((await services.reminder.list()).map((item) => item.memoId)).not.toContain(cancelled.id);
    await services.memo.restore(deleted.id);
    await services.reminder.reconcile();
    expect((await services.reminder.list()).map((item) => item.memoId)).toContain(deleted.id);
    await services.memo.remove(deleted.id);
    expect((await services.reminder.list()).map((item) => item.memoId)).not.toContain(deleted.id);
  });

  it('skips already scheduled native alarms during routine reconcile and only forces them after restore', async () => {
    const remindAt = Date.now() + 3_600_000;
    const memo = await services.memo.create({ title: '已注册的会议', scheduledAt: remindAt });
    const scheduleSpy = vi.spyOn(reminderBridge, 'schedule').mockResolvedValue({ scheduled: true, notificationId: 11223, exact: true });
    await services.reminder.schedule(memo.id, remindAt);
    scheduleSpy.mockClear();

    const routine = await services.reminder.reconcile();
    expect(routine).toMatchObject({ total: 0, synced: 0, failed: 0 });
    expect(scheduleSpy).not.toHaveBeenCalled();

    const afterRestore = await services.reminder.reconcile(Date.now(), { includeScheduled: true });
    expect(afterRestore).toMatchObject({ total: 1, synced: 1, failed: 0 });
    expect(scheduleSpy).toHaveBeenCalledTimes(1);
    expect(scheduleSpy).toHaveBeenCalledWith(expect.objectContaining({ id: expect.any(String), triggerAt: remindAt }));
  });

  it('pulls native triggered ids into SQLite and clears the native queue', async () => {
    const remindAt = Date.now() + 3_600_000;
    const memo = await services.memo.create({ title: '已触发测试', scheduledAt: remindAt });
    const reminder = await services.reminder.schedule(memo.id, remindAt);
    const getTriggered = vi.spyOn(reminderBridge, 'getTriggered').mockResolvedValueOnce([reminder.id]);
    const clearTriggered = vi.spyOn(reminderBridge, 'clearTriggered').mockResolvedValueOnce();
    await services.reminder.syncTriggered();
    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('triggered');
    const history = await services.reminder.triggeredHistory();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ reminderId: reminder.id, memoId: memo.id, title: '已触发测试', scheduledAt: remindAt });
    expect(await services.reminder.list()).toHaveLength(0);
    expect(getTriggered).toHaveBeenCalledTimes(1);
    expect(clearTriggered).toHaveBeenCalledTimes(1);
  });

  it('ignores a late native trigger callback after the user manually closed the alarm', async () => {
    const remindAt = Date.now() + 3_600_000;
    const memo = await services.memo.create({ title: '取消后的迟到回传', scheduledAt: remindAt });
    const reminder = await services.reminder.schedule(memo.id, remindAt);
    await services.reminder.cancelByMemoId(memo.id);
    const getTriggered = vi.spyOn(reminderBridge, 'getTriggered').mockResolvedValueOnce([reminder.id]);
    const clearTriggered = vi.spyOn(reminderBridge, 'clearTriggered').mockResolvedValueOnce();

    await services.reminder.syncTriggered();

    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('cancelled');
    expect(await services.reminder.triggeredHistory()).toHaveLength(0);
    expect(getTriggered).toHaveBeenCalledTimes(1);
    expect(clearTriggered).toHaveBeenCalledTimes(1);
  });

  it('keeps a recurring reminder scheduled at its next future occurrence after it fires', async () => {
    const remindAt = Date.now() + 3_600_000;
    const memo = await services.memo.create({ title: '每日吃药', scheduledAt: remindAt });
    const reminder = await services.reminder.schedule(memo.id, remindAt, 'FREQ=DAILY');
    await driver.execute('UPDATE reminder SET remind_at = ? WHERE id = ?', [Date.now() - 86_400_000, reminder.id]);
    vi.spyOn(reminderBridge, 'getTriggered').mockResolvedValueOnce([reminder.id]);
    vi.spyOn(reminderBridge, 'clearTriggered').mockResolvedValueOnce();
    await services.reminder.syncTriggered();
    const updated = await services.reminder.findByMemoId(memo.id);
    expect(updated?.status).toBe('scheduled');
    expect(updated?.remindAt).toBeGreaterThan(Date.now());
    expect(await services.reminder.triggeredHistory()).toHaveLength(1);
    expect((await services.reminder.triggeredHistory())[0]).toMatchObject({ title: '每日吃药', repeatRule: 'FREQ=DAILY' });
    // 模拟数据库已推进但进程在清空原生 triggered 队列前被杀；重复回传不能把下一周期误记为已触发。
    vi.spyOn(reminderBridge, 'getTriggered').mockResolvedValueOnce([reminder.id]);
    vi.spyOn(reminderBridge, 'clearTriggered').mockResolvedValueOnce();
    await services.reminder.syncTriggered();
    expect((await services.reminder.findByMemoId(memo.id))?.remindAt).toBe(updated?.remindAt);
    expect(await services.reminder.triggeredHistory()).toHaveLength(1);
  });

  it('synchronizes native storage from SQLite, prunes closed tasks and expires missed one-time alarms without firing late', async () => {
    const now = Date.now();
    const future = await services.memo.create({ title: '未来有效闹钟', scheduledAt: now + 3_600_000 });
    const futureReminder = await services.reminder.schedule(future.id, now + 3_600_000);
    const closed = await services.memo.create({ title: '已手动关闭', scheduledAt: now + 3_700_000 });
    await services.reminder.schedule(closed.id, now + 3_700_000);
    await services.reminder.cancelByMemoId(closed.id);
    const missed = await services.memo.create({ title: '离线错过的一次性任务', scheduledAt: now + 3_800_000 });
    const missedReminder = await services.reminder.schedule(missed.id, now + 3_800_000);
    await driver.execute('UPDATE reminder SET remind_at = ? WHERE id = ?', [now - 120_000, missedReminder.id]);
    const pruneSpy = vi.spyOn(reminderBridge, 'pruneStored').mockResolvedValue({ pruned: 1, present: [futureReminder.id, missedReminder.id] });
    const rescheduleSpy = vi.spyOn(reminderBridge, 'rescheduleStored').mockResolvedValue();
    vi.spyOn(reminderBridge, 'getTriggered').mockResolvedValueOnce([]);
    vi.spyOn(reminderBridge, 'clearTriggered').mockResolvedValueOnce();

    const result = await services.reminder.synchronizeNativeSchedules(now);

    expect(pruneSpy).toHaveBeenCalledWith(expect.arrayContaining([futureReminder.id, missedReminder.id]));
    expect(pruneSpy.mock.calls[0]?.[0]).not.toContain((await services.reminder.findByMemoId(closed.id))?.id);
    expect(rescheduleSpy).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ retried: 0, missed: 1 });
    expect((await services.reminder.findByMemoId(future.id))?.status).toBe('scheduled');
    expect((await services.reminder.findByMemoId(missed.id))?.status).toBe('cancelled');
    expect(await services.reminder.triggeredHistory()).toHaveLength(0);
  });

  it('advances an offline recurring alarm to its next future occurrence instead of replaying the missed time', async () => {
    const now = Date.now();
    const memo = await services.memo.create({ title: '离线错过的每日任务', scheduledAt: now + 60_000 });
    const reminder = await services.reminder.schedule(memo.id, now + 60_000, 'FREQ=DAILY');
    await driver.execute('UPDATE reminder SET remind_at = ? WHERE id = ?', [now - 3_600_000, reminder.id]);
    vi.spyOn(reminderBridge, 'pruneStored').mockResolvedValue({ pruned: 0, present: [reminder.id] });
    vi.spyOn(reminderBridge, 'rescheduleStored').mockResolvedValue();
    vi.spyOn(reminderBridge, 'getTriggered').mockResolvedValueOnce([]);
    vi.spyOn(reminderBridge, 'clearTriggered').mockResolvedValueOnce();
    const scheduleSpy = vi.spyOn(reminderBridge, 'schedule').mockResolvedValue({ scheduled: true, notificationId: 9090, exact: true });

    const result = await services.reminder.synchronizeNativeSchedules(now);

    expect(result).toEqual({ retried: 1, missed: 0 });
    expect(scheduleSpy).toHaveBeenCalledWith(expect.objectContaining({ id: reminder.id, repeatRule: 'FREQ=DAILY', triggerAt: expect.any(Number) }));
    expect((await services.reminder.findByMemoId(memo.id))?.remindAt).toBeGreaterThan(now);
    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('scheduled');
  });

  it('changes an active reminder between hourly, daily, weekly, monthly and once without losing its schedule', async () => {
    const remindAt = Date.now() + 3_600_000;
    const memo = await services.memo.create({ title: '周期切换', scheduledAt: remindAt });
    await services.reminder.schedule(memo.id, remindAt, 'FREQ=DAILY');
    expect((await services.reminder.setRepeatRule(memo.id, 'FREQ=HOURLY')).repeatRule).toBe('FREQ=HOURLY');
    expect((await services.reminder.setRepeatRule(memo.id, 'FREQ=WEEKLY')).repeatRule).toBe('FREQ=WEEKLY');
    const monthly = await services.reminder.setRepeatRule(memo.id, 'FREQ=MONTHLY');
    expect(normalizeReminderRepeatRule(monthly.repeatRule)).toBe('FREQ=MONTHLY');
    expect(monthly.repeatRule).toMatch(/^FREQ=MONTHLY;BYMONTHDAY=\d{1,2}$/);
    const once = await services.reminder.setRepeatRule(memo.id, null);
    expect(once.repeatRule).toBeNull();
    expect(once.remindAt).toBe(remindAt);
    expect((await services.memo.list()).find((item) => item.id === memo.id)?.reminderRepeatRule).toBeNull();
  });

  it('restores a missing future alarm from SQLite and never resurrects an inactive memo left scheduled after cancellation failure', async () => {
    const now = Date.now();
    const missing = await services.memo.create({ title: '原生清单丢失的未来任务', scheduledAt: now + 3_600_000 });
    const missingReminder = await services.reminder.schedule(missing.id, now + 3_600_000);
    const completed = await services.memo.create({ title: '已完成但取消失败的残留', scheduledAt: now + 3_700_000 });
    const completedReminder = await services.reminder.schedule(completed.id, now + 3_700_000);
    // 模拟原生取消失败后只完成了数据库状态变更，原生层仍留着旧任务。
    await driver.execute("UPDATE memo SET status = 'completed' WHERE id = ?", [completed.id]);
    const pruneSpy = vi.spyOn(reminderBridge, 'pruneStored').mockResolvedValueOnce({ pruned: 1, present: [] });
    vi.spyOn(reminderBridge, 'rescheduleStored').mockResolvedValueOnce();
    vi.spyOn(reminderBridge, 'getTriggered').mockResolvedValueOnce([]);
    vi.spyOn(reminderBridge, 'clearTriggered').mockResolvedValueOnce();
    const scheduleSpy = vi.spyOn(reminderBridge, 'schedule').mockResolvedValue({ scheduled: true, notificationId: 9091, exact: true });

    const result = await services.reminder.synchronizeNativeSchedules(now);

    expect(pruneSpy).toHaveBeenCalledWith([missingReminder.id]);
    expect(pruneSpy.mock.calls[0]?.[0]).not.toContain(completedReminder.id);
    expect(scheduleSpy).toHaveBeenCalledWith(expect.objectContaining({ id: missingReminder.id, triggerAt: now + 3_600_000 }));
    expect(result).toEqual({ retried: 1, missed: 0 });
    expect((await services.reminder.findByMemoId(completed.id))?.status).toBe('cancelled');
  });

  it('passes configured notification mode and three-ring cadence to the native scheduler', async () => {
    await services.alarmSettings.save({ defaultEnabled: false, notificationMode: 'vibrate', ringMode: 'three', followUpMinutes: 3 });
    const remindAt = Date.now() + 3_600_000;
    const memo = await services.memo.create({ title: '三次提醒', scheduledAt: remindAt });
    const scheduleSpy = vi.spyOn(reminderBridge, 'schedule').mockResolvedValueOnce({ scheduled: true, notificationId: 13579, exact: true });
    await services.reminder.schedule(memo.id, remindAt);
    expect(scheduleSpy).toHaveBeenCalledWith(expect.objectContaining({
      id: expect.any(String), title: '三次提醒', triggerAt: remindAt,
      ringCount: 3, intervalMs: 180000, soundEnabled: false, vibrateEnabled: true,
    }));
  });

  it('stores a per-card once/three-times choice and preserves explicit choices during native reconfiguration', async () => {
    await services.alarmSettings.save({ defaultEnabled: true, notificationMode: 'sound_vibrate', ringMode: 'three', followUpMinutes: 5 });
    const future = Date.now() + 3_600_000;
    const firstMemo = await services.memo.create({ title: '跟随全局三次', scheduledAt: future });
    const secondMemo = await services.memo.create({ title: '单独改一次', scheduledAt: future + 60_000 });
    const scheduleSpy = vi.spyOn(reminderBridge, 'schedule').mockResolvedValue({ scheduled: true, notificationId: 4321, exact: true });
    const first = await services.reminder.schedule(firstMemo.id, future);
    const second = await services.reminder.schedule(secondMemo.id, future + 60_000);
    expect(first.ringCount).toBeNull();
    expect(second.ringCount).toBeNull();
    expect(scheduleSpy).toHaveBeenLastCalledWith(expect.objectContaining({ ringCount: 3 }));

    // 主动选择与全局默认相同的次数也应写为显式值，界面据此从白底切换到蓝色锁定态。
    const lockedToDefault = await services.reminder.setRingCount(first.id, 3);
    expect(lockedToDefault?.ringCount).toBe(3);
    expect(scheduleSpy).toHaveBeenLastCalledWith(expect.objectContaining({ id: first.id, ringCount: 3 }));

    const changed = await services.reminder.setRingCount(second.id, 1);
    expect(changed?.ringCount).toBe(1);
    expect(scheduleSpy).toHaveBeenLastCalledWith(expect.objectContaining({ id: second.id, ringCount: 1 }));
    const rescheduled = await services.reminder.schedule(secondMemo.id, future + 120_000, null);
    expect(rescheduled.ringCount).toBe(1);
    expect(scheduleSpy).toHaveBeenLastCalledWith(expect.objectContaining({ id: second.id, ringCount: 1 }));

    scheduleSpy.mockClear();
    await services.reminder.reconfigureScheduled();
    const calls = new Map((scheduleSpy.mock.calls as unknown as Array<[{ id: string; ringCount: number }]>).map(([input]) => [input.id, input.ringCount]));
    expect(calls.get(first.id)).toBe(3);
    expect(calls.get(second.id)).toBe(1);
  });

  it('lists pending, reminded, manually closed and due-but-unconfirmed alarms while excluding completed or deleted memos', async () => {
    const future = Date.now() + 3_600_000;
    const pendingMemo = await services.memo.create({ title: '待提醒卡片', scheduledAt: future });
    const pending = await services.reminder.schedule(pendingMemo.id, future);
    const firedMemo = await services.memo.create({ title: '响过的卡片', scheduledAt: future + 60_000 });
    const fired = await services.reminder.schedule(firedMemo.id, future + 60_000);
    const closedMemo = await services.memo.create({ title: '手动关闭卡片', scheduledAt: future + 120_000 });
    const closed = await services.reminder.schedule(closedMemo.id, future + 120_000);
    await services.reminder.cancelByMemoId(closedMemo.id);
    const dueMemo = await services.memo.create({ title: '到点待确认卡片', scheduledAt: future + 180_000 });
    const due = await services.reminder.schedule(dueMemo.id, future + 180_000);
    await driver.execute('UPDATE reminder SET remind_at = ? WHERE id = ?', [Date.now() - 60_000, due.id]);
    const completedMemo = await services.memo.create({ title: '完成后的卡片', scheduledAt: future + 240_000 });
    await services.reminder.schedule(completedMemo.id, future + 240_000);
    await services.memo.complete(completedMemo.id);
    const deletedMemo = await services.memo.create({ title: '删除后的卡片', scheduledAt: future + 300_000 });
    await services.reminder.schedule(deletedMemo.id, future + 300_000);
    await services.memo.remove(deletedMemo.id);
    vi.spyOn(reminderBridge, 'getTriggered').mockResolvedValueOnce([fired.id]);
    vi.spyOn(reminderBridge, 'clearTriggered').mockResolvedValueOnce();
    await services.reminder.syncTriggered();

    const cards = await services.reminder.listCards();
    expect(Object.fromEntries(cards.map((card) => [card.memoId, card.status]))).toEqual({
      [pendingMemo.id]: 'scheduled',
      [firedMemo.id]: 'triggered',
      [closedMemo.id]: 'cancelled',
      [dueMemo.id]: 'scheduled',
    });
    expect(cards.find((card) => card.id === pending.id)?.ringCount).toBeNull();
    expect(cards.find((card) => card.id === closed.id)?.status).toBe('cancelled');
    expect(cards.find((card) => card.id === due.id)?.remindAt).toBeLessThan(Date.now());
    const closedAfterChange = await services.reminder.setRingCount(closed.id, 3);
    expect(closedAfterChange?.ringCount).toBe(3);
    expect((await services.reminder.listCards()).find((card) => card.id === closed.id)?.ringCount).toBe(3);
  });
});
