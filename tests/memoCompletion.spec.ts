import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { DatabaseManager } from '@/database';
import { createServices, type ServiceRegistry } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { useMemoStore } from '@/stores/memo';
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
});
