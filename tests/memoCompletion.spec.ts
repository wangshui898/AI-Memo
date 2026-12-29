import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { DatabaseManager } from '@/database';
import { createServices, type ServiceRegistry } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { useMemoStore } from '@/stores/memo';
import { reminderBridge } from '@/native/reminderBridge';
import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe('memo card completion state', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let services: ServiceRegistry;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    services = createServices(driver);
    setServiceRegistry(services);
    vi.stubGlobal('localStorage', new MemoryStorage());
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await manager.close();
  });

  it('moves a completed memo out of pending into completed stats/list and can reopen it', async () => {
    const pending = await services.memo.create({ title: '待完成事项' });
    const alreadyDone = await services.memo.create({ title: '已完成事项' });
    await services.memo.complete(alreadyDone.id);
    setActivePinia(createPinia());
    const store = useMemoStore();
    await store.initialize();
    expect(store.memos.map((item) => item.id)).toEqual([pending.id]);
    expect(store.stats).toMatchObject({ allPending: 1, completed: 1 });

    await store.completeMemo(pending.id);
    expect(store.memos).toHaveLength(0);
    expect(store.stats).toMatchObject({ allPending: 0, completed: 2 });
    await store.setSmartFilter('completed');
    expect(store.smartFilter).toBe('completed');
    expect(new Set(store.memos.map((item) => item.id))).toEqual(new Set([pending.id, alreadyDone.id]));

    await store.reopenMemo(pending.id);
    expect(store.stats).toMatchObject({ allPending: 1, completed: 1 });
    expect(store.memos.map((item) => item.id)).toEqual([alreadyDone.id]);

    // 从“已完成”等统计筛选返回备忘录默认入口时，恢复全部待办而不是停在旧筛选。
    await store.resetSmartFilter();
    expect(store.smartFilter).toBe('pending');
    expect(store.memos.map((item) => item.id)).toEqual([pending.id]);
  });

  it('keeps cached memos visible and silent-refreshes when returning to an initialized store', async () => {
    const cached = await services.memo.create({ title: '缓存中已有的备忘录' });
    setActivePinia(createPinia());
    const store = useMemoStore();
    await store.initialize();
    expect(store.memos.map((item) => item.id)).toEqual([cached.id]);

    const external = await services.memo.create({ title: '其它页面刚写入的备忘录' });
    const refreshing = store.initialize();
    expect(store.loading).toBe(false);
    expect(store.memos.map((item) => item.id)).toEqual([cached.id]);

    await refreshing;
    expect(store.loading).toBe(false);
    expect(new Set(store.memos.map((item) => item.id))).toEqual(new Set([cached.id, external.id]));
  });

  it('updates a memo category from the detail path and supports clearing it back to uncategorized', async () => {
    const category = await services.category.create({ name: '工作', icon: '💼' });
    const memo = await services.memo.create({ title: '详情分类下拉', categoryId: category.id });
    setActivePinia(createPinia());
    const store = useMemoStore();
    await store.initialize();

    const cleared = await store.updateMemo(memo.id, { categoryId: null });
    expect(cleared?.categoryId).toBeNull();
    expect((await services.memo.findById(memo.id))?.categoryId).toBeNull();

    const reassigned = await store.updateMemo(memo.id, { categoryId: category.id });
    expect(reassigned?.categoryId).toBe(category.id);
    expect(store.memos.find((item) => item.id === memo.id)?.categoryId).toBe(category.id);
  });

  it('toggles a memo alarm from the card action and removes it from the active alarm list when off', async () => {
    const memo = await services.memo.create({ title: '卡片闹钟', scheduledAt: Date.now() + 3_600_000 });
    setActivePinia(createPinia());
    const store = useMemoStore();
    await store.initialize();
    expect(store.memos.find((item) => item.id === memo.id)?.reminderStatus).toBeNull();

    await store.toggleMemoAlarm(memo.id);
    expect(store.memos.find((item) => item.id === memo.id)?.reminderStatus).toBe('scheduled');
    expect((await services.reminder.list()).map((item) => item.memoId)).toContain(memo.id);

    await store.toggleMemoAlarm(memo.id);
    expect(store.memos.find((item) => item.id === memo.id)?.reminderStatus).toBe('cancelled');
    expect((await services.reminder.list()).map((item) => item.memoId)).not.toContain(memo.id);
  });

  it('cancels an armed alarm even after its scheduled time has passed so a cold start cannot revive it', async () => {
    const future = Date.now() + 3_600_000;
    const memo = await services.memo.create({ title: '到点后手动关闭', scheduledAt: future });
    const scheduled = await services.reminder.schedule(memo.id, future);
    await services.memo.update(memo.id, { scheduledAt: Date.now() - 60_000 });
    const cancelSpy = vi.spyOn(reminderBridge, 'cancel').mockResolvedValue();
    setActivePinia(createPinia());
    const store = useMemoStore();
    await store.initialize();

    expect(store.memos.find((item) => item.id === memo.id)?.reminderStatus).toBe('scheduled');
    await store.toggleMemoAlarm(memo.id);

    expect(cancelSpy).toHaveBeenCalledWith(scheduled.id);
    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('cancelled');
    expect(store.memos.find((item) => item.id === memo.id)?.reminderStatus).toBe('cancelled');
  });

  it('restores a closed recurring alarm at its next future occurrence', async () => {
    const future = Date.now() + 60_000;
    const memo = await services.memo.create({ title: '每天吃药', scheduledAt: future });
    await services.reminder.schedule(memo.id, future, 'FREQ=DAILY');
    await services.reminder.cancelByMemoId(memo.id);
    await services.memo.update(memo.id, { scheduledAt: Date.now() - 86_400_000 });
    const scheduleSpy = vi.spyOn(reminderBridge, 'schedule').mockResolvedValue({ scheduled: true, notificationId: 7788, exact: true });
    setActivePinia(createPinia());
    const store = useMemoStore();
    await store.initialize();

    await store.toggleMemoAlarm(memo.id);

    const restored = await services.reminder.findByMemoId(memo.id);
    expect(restored).toMatchObject({ status: 'scheduled', repeatRule: 'FREQ=DAILY' });
    expect(restored?.remindAt).toBeGreaterThan(Date.now());
    expect(scheduleSpy).toHaveBeenCalledWith(expect.objectContaining({ triggerAt: restored?.remindAt, repeatRule: 'FREQ=DAILY' }));
  });

  it('moves all visible overdue and completed memos into deleted and cancels their alarms', async () => {
    const now = Date.now();
    const overdueAlarm = await services.memo.create({ title: '过期带闹钟', scheduledAt: now - 120_000 });
    const overduePlain = await services.memo.create({ title: '过期无闹钟', scheduledAt: now - 180_000 });
    const completed = await services.memo.create({ title: '已经完成' });
    await services.reminder.schedule(overdueAlarm.id, now + 3_600_000);
    await services.memo.complete(completed.id);
    setActivePinia(createPinia());
    const store = useMemoStore();
    await store.initialize();

    await store.setSmartFilter('overdue');
    expect(new Set(store.memos.map((item) => item.id))).toEqual(new Set([overdueAlarm.id, overduePlain.id]));
    // 一键清空针对整个视图，不因搜索只命中一条而留下一部分过期事项。
    await store.setSearch('带闹钟');
    expect(store.memos.map((item) => item.id)).toEqual([overdueAlarm.id]);
    expect(await store.clearMemosInView('overdue')).toBe(2);
    expect(store.memos).toHaveLength(0);
    expect(store.stats).toMatchObject({ overdue: 0, completed: 1, deleted: 2 });
    expect((await services.memo.findById(overdueAlarm.id))?.deletedAt).not.toBeNull();
    expect((await services.reminder.findByMemoId(overdueAlarm.id))?.status).toBe('cancelled');

    await store.setSearch('');
    await store.setSmartFilter('completed');
    expect(store.memos.map((item) => item.id)).toEqual([completed.id]);
    await store.setSearch('没有匹配');
    expect(store.memos).toHaveLength(0);
    expect(await store.clearMemosInView('completed')).toBe(1);
    expect(store.stats).toMatchObject({ completed: 0, deleted: 3 });

    await store.setSearch('');
    await store.setSmartFilter('deleted');
    expect(new Set(store.memos.map((item) => item.id))).toEqual(new Set([overdueAlarm.id, overduePlain.id, completed.id]));
    const restored = await store.restoreMemo(completed.id);
    expect(restored).toMatchObject({ id: completed.id, status: 'completed', deletedAt: null });
  });

  it('permanently purges only deleted memos during batch processing and leaves active memos and alarms intact', async () => {
    const future = Date.now() + 3_600_000;
    const trashed = await services.memo.create({ title: '回收站待清理', scheduledAt: future });
    const active = await services.memo.create({ title: '正常备忘录', scheduledAt: future });
    await services.reminder.schedule(trashed.id, future);
    await services.reminder.schedule(active.id, future);
    await services.memo.remove(trashed.id);
    setActivePinia(createPinia());
    const store = useMemoStore();
    await store.initialize();
    await store.setSmartFilter('deleted');
    expect(store.memos.map((item) => item.id)).toEqual([trashed.id]);

    expect(await store.purgeDeletedMemos([trashed.id, active.id, 'missing-id'])).toBe(1);
    expect(await services.memo.findById(trashed.id)).toBeNull();
    expect(await services.reminder.findByMemoId(trashed.id)).toBeNull();
    expect(await services.memo.findById(active.id)).toMatchObject({ id: active.id, deletedAt: null });
    expect((await services.reminder.findByMemoId(active.id))?.status).toBe('scheduled');
    expect(store.memos).toHaveLength(0);
    expect(store.stats).toMatchObject({ allPending: 1, deleted: 0 });
  });

  it('scopes statistics and one-click clearing to the selected category', async () => {
    const now = Date.now();
    const work = await services.category.create({ name: '工作', icon: '💼' });
    const life = await services.category.create({ name: '生活', icon: '🏠' });
    const workOverdue = await services.memo.create({ title: '工作过期', categoryId: work.id, scheduledAt: now - 120_000 });
    const workUpcoming = await services.memo.create({ title: '工作即将提醒', categoryId: work.id, scheduledAt: now + 3_600_000 });
    const workCompleted = await services.memo.create({ title: '工作已完成', categoryId: work.id });
    await services.memo.complete(workCompleted.id);
    const workDeleted = await services.memo.create({ title: '工作已删除', categoryId: work.id });
    await services.memo.remove(workDeleted.id);
    const lifeOverdue = await services.memo.create({ title: '生活过期', categoryId: life.id, scheduledAt: now - 120_000 });

    expect(await services.memo.getStats(now)).toMatchObject({ allPending: 3, upcomingReminders: 1, overdue: 2, completed: 1, deleted: 1 });
    expect(await services.memo.getStats(now, work.id)).toMatchObject({ allPending: 2, upcomingReminders: 1, overdue: 1, completed: 1, deleted: 1 });
    expect(await services.memo.getStats(now, life.id)).toMatchObject({ allPending: 1, upcomingReminders: 0, overdue: 1, completed: 0, deleted: 0 });

    setActivePinia(createPinia());
    const store = useMemoStore();
    await store.initialize();
    await store.setFilter(work.id);
    expect(store.stats).toMatchObject({ allPending: 2, upcomingReminders: 1, overdue: 1, completed: 1, deleted: 1 });
    await store.setSmartFilter('overdue');
    expect(store.memos.map((item) => item.id)).toEqual([workOverdue.id]);
    expect(await store.clearMemosInView('overdue')).toBe(1);
    expect((await services.memo.findById(workOverdue.id))?.deletedAt).not.toBeNull();
    expect((await services.memo.findById(lifeOverdue.id))?.deletedAt).toBeNull();
    expect(store.stats).toMatchObject({ overdue: 0, deleted: 2 });

    await store.setFilter(life.id);
    expect(store.stats).toMatchObject({ allPending: 1, overdue: 1, deleted: 0 });
    expect((await services.memo.findById(workUpcoming.id))?.deletedAt).toBeNull();
  });
});
