import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServices, type ServiceRegistry } from '@/services';
import { reminderBridge } from '@/native/reminderBridge';
import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';
import type { DatabaseManager } from '@/database';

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

    scheduleSpy.mockResolvedValueOnce({ scheduled: true, notificationId: 24680 });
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
  });

  it('passes configured notification mode and three-ring cadence to the native scheduler', async () => {
    await services.alarmSettings.save({ defaultEnabled: false, notificationMode: 'vibrate', ringMode: 'three', followUpMinutes: 3 });
    const remindAt = Date.now() + 3_600_000;
    const memo = await services.memo.create({ title: '三次提醒', scheduledAt: remindAt });
    const scheduleSpy = vi.spyOn(reminderBridge, 'schedule').mockResolvedValueOnce({ scheduled: true, notificationId: 13579 });
    await services.reminder.schedule(memo.id, remindAt);
    expect(scheduleSpy).toHaveBeenCalledWith(expect.objectContaining({
      id: expect.any(String), title: '三次提醒', triggerAt: remindAt,
      ringCount: 3, intervalMs: 180000, soundEnabled: false, vibrateEnabled: true,
    }));
  });
});
