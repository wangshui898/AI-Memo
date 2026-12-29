import { defineStore } from 'pinia';
import { getServiceRegistry } from '@/services/runtime';
import type {
  CreateCategoryInput,
  CreateMemoInput,
  MemoListItem,
  MemoSmartView,
  MemoStats,
  UpdateCategoryInput,
  UpdateMemoInput,
} from '@/services';
import type { Category, Memo } from '@/types/models';
import { useAppStore, type CategoryFilter } from './app';
import { reminderTriggerAt } from '@/utils/reminderTime';
import { firstFutureReminderOccurrence, type ReminderRepeatRule } from '@/utils/reminderRepeat';

const EMPTY_STATS: MemoStats = {
  allPending: 0,
  todayPending: 0,
  upcomingReminders: 0,
  overdue: 0,
  completed: 0,
  deleted: 0,
};

interface RefreshOptions {
  /** 已有缓存时的后台刷新：保留当前列表，不切换加载态。 */
  silent?: boolean;
}

export const useMemoStore = defineStore('memo', {
  state: () => ({
    memos: [] as MemoListItem[],
    categories: [] as Category[],
    enabledCategories: [] as Category[],
    stats: { ...EMPTY_STATS } as MemoStats,
    search: '',
    smartFilter: 'pending' as MemoSmartView,
    loading: false,
    initialized: false,
    error: null as string | null,
    listToken: 0,
    timeWatchlist: [] as number[],
  }),
  actions: {
    async initialize() {
      if (this.initialized) {
        await this.refreshAll({ silent: true });
        return;
      }
      this.loading = true;
      this.error = null;
      try {
        await this.loadCategories();
        await Promise.all([this.loadStats(), this.loadMemos(), this.loadTimeWatchlist()]);
        this.initialized = true;
      } catch (error) {
        this.error = error instanceof Error ? error.message : '加载备忘录失败。';
      } finally {
        this.loading = false;
      }
    },
    async refreshAll(options: RefreshOptions = {}) {
      const showLoading = options.silent !== true;
      if (showLoading) this.loading = true;
      this.error = null;
      try {
        await this.loadCategories();
        await Promise.all([this.loadStats(), this.loadMemos(), this.loadTimeWatchlist()]);
      } catch (error) {
        this.error = error instanceof Error ? error.message : '刷新数据失败。';
      } finally {
        if (showLoading) this.loading = false;
      }
    },
    async loadCategories() {
      const service = getServiceRegistry().category;
      const [all, enabled] = await Promise.all([service.listAll(), service.listEnabled()]);
      this.categories = all;
      this.enabledCategories = enabled;
      useAppStore().reconcileCategoryFilter(enabled);
    },
    async loadStats(referenceTime = Date.now()) {
      const filter = useAppStore().categoryFilter;
      const categoryId = filter === 'all' ? undefined : filter === 'uncategorized' ? null : filter;
      this.stats = await getServiceRegistry().memo.getStats(referenceTime, categoryId);
    },
    async loadTimeWatchlist() {
      const rows = await getServiceRegistry().memo.list({ smartView: 'pending' });
      this.timeWatchlist = rows.map((item) => item.scheduledAt).filter((value): value is number => value !== null);
    },
    async loadMemos(referenceTime = Date.now()) {
      const appStore = useAppStore();
      const token = ++this.listToken;
      let categoryId: string | null | undefined;
      if (appStore.categoryFilter === 'all') {
        categoryId = undefined;
      } else if (appStore.categoryFilter === 'uncategorized') {
        categoryId = null;
      } else {
        categoryId = appStore.categoryFilter;
      }
      const rows = await getServiceRegistry().memo.list({ categoryId, search: this.search, smartView: this.smartFilter, referenceTime });
      if (token === this.listToken) {
        this.memos = rows;
      }
    },
    async refreshTimeState(referenceTime = Date.now()) {
      try {
        await Promise.all([this.loadStats(referenceTime), this.loadMemos(referenceTime), this.loadTimeWatchlist()]);
      } catch (error) {
        this.error = error instanceof Error ? error.message : '刷新时间状态失败。';
      }
    },
    async setFilter(filter: CategoryFilter) {
      useAppStore().setCategoryFilter(filter);
      await Promise.all([this.loadMemos(), this.loadStats()]);
    },
    async setSmartFilter(view: MemoSmartView) {
      this.smartFilter = this.smartFilter === view ? 'pending' : view;
      await this.loadMemos();
    },
    /** 回到备忘录页时恢复默认“全部”，不沿用上次点选的统计筛选。 */
    async resetSmartFilter(reload = true) {
      const changed = this.smartFilter !== 'pending';
      this.smartFilter = 'pending';
      if (reload && changed && this.initialized) {
        await this.loadMemos();
      }
    },
    async togglePin(id: string) {
      const current = this.memos.find((item) => item.id === id);
      if (!current) return;
      await getServiceRegistry().memo.setPinned(id, current.pinnedAt === null);
      await this.refreshAll();
    },
    async reorderMemos(ids: string[]) {
      const previous = this.memos;
      const byId = new Map(previous.map((memo) => [memo.id, memo]));
      const reordered = ids.map((id) => byId.get(id)).filter((memo): memo is MemoListItem => Boolean(memo));
      if (reordered.length === previous.length) this.memos = reordered;
      try {
        await getServiceRegistry().memo.reorder(ids);
        await this.refreshAll();
      } catch (error) {
        this.memos = previous;
        this.error = error instanceof Error ? error.message : '调整备忘录顺序失败。';
      }
    },
    async setSearch(value: string) {
      this.search = value;
      await this.loadMemos();
    },
    async restoreMemo(id: string): Promise<Memo | null> {
      const memo = await getServiceRegistry().memo.restore(id);
      if (memo?.scheduledAt) {
        const reminder = await getServiceRegistry().reminder.findByMemoId(id);
        const triggerAt = reminderTriggerAt(memo.scheduledAt, memo.remindBeforeMinutes, memo.remindAfterMinutes);
        if (reminder?.status === 'cancelled' && triggerAt > Date.now()) {
          try { await getServiceRegistry().reminder.schedule(id, triggerAt, reminder.repeatRule); } catch { /* keep the restored memo even if native registration fails */ }
        }
      }
      await this.refreshAll();
      return memo;
    },
    async createMemo(input: CreateMemoInput): Promise<Memo> {
      const memo = await getServiceRegistry().memo.create(input);
      await this.refreshAll();
      return memo;
    },
    async updateMemo(id: string, patch: UpdateMemoInput): Promise<Memo | null> {
      const memo = await getServiceRegistry().memo.update(id, patch);
      await this.refreshAll();
      return memo;
    },
    async deleteMemo(id: string): Promise<boolean> {
      const removed = await getServiceRegistry().memo.remove(id);
      if (removed) {
        try { await getServiceRegistry().reminder.cancelByMemoId(id); } catch { /* database soft delete stays valid; AlarmView reconcile excludes deleted memos */ }
      }
      await this.refreshAll();
      return removed;
    },
    async softDeleteMemos(ids: string[]): Promise<number> {
      const registry = getServiceRegistry();
      let removedCount = 0;
      try {
        for (const id of [...new Set(ids)]) {
          const removed = await registry.memo.remove(id);
          if (!removed) continue;
          removedCount += 1;
          try { await registry.reminder.cancelByMemoId(id); } catch { /* soft deletion stays valid even if a native alarm cannot be cancelled */ }
        }
      } finally {
        await this.refreshAll();
      }
      return removedCount;
    },
    /** 清空整个“已过期”或“已完成”分类，不受当前搜索词与分类筛选影响。 */
    async clearMemosInView(view: 'overdue' | 'completed'): Promise<number> {
      const filter = useAppStore().categoryFilter;
      const categoryId = filter === 'all' ? undefined : filter === 'uncategorized' ? null : filter;
      const rows = await getServiceRegistry().memo.list({ smartView: view, categoryId });
      return this.softDeleteMemos(rows.map((row) => row.id));
    },
    async purgeDeletedMemos(ids: string[]): Promise<number> {
      const registry = getServiceRegistry();
      let purgedCount = 0;
      try {
        for (const id of [...new Set(ids)]) {
          const memo = await registry.memo.findById(id);
          if (!memo?.deletedAt) continue;
          // 永久删除会级联移除 reminder，先尽力撤销可能残留的原生闹钟。
          try { await registry.reminder.cancelByMemoId(id); } catch { /* 原生任务不可撤销时仍以数据库清理为准 */ }
          if (await registry.memo.purge(id)) purgedCount += 1;
        }
      } finally {
        await this.refreshAll();
      }
      return purgedCount;
    },
    async completeMemo(id: string): Promise<Memo | null> {
      const memo = await getServiceRegistry().memo.complete(id);
      if (memo) {
        try { await getServiceRegistry().reminder.cancelByMemoId(id); } catch { /* completion must not be undone by alarm cancellation failure */ }
      }
      await this.refreshAll();
      return memo;
    },
    async toggleMemoAlarm(id: string) {
      const memo = this.memos.find((item) => item.id === id);
      if (!memo || memo.deletedAt || memo.status !== 'active') throw new Error('当前备忘录无法设置闹钟。');
      const reminder = getServiceRegistry().reminder;
      const alarmOn = memo.reminderStatus === 'scheduled';
      // 关闭优先于过期校验：到点后仍允许撤销已经注册的系统闹钟，不能留下会被冷启动重排的旧任务。
      if (alarmOn) {
        await reminder.cancelByMemoId(id);
        await this.refreshAll();
        return;
      }
      const existing = await reminder.findByMemoId(id);
      const rawTriggerAt = memo.scheduledAt ? reminderTriggerAt(memo.scheduledAt, memo.remindBeforeMinutes, memo.remindAfterMinutes) : 0;
      const triggerAt = existing?.repeatRule
        ? firstFutureReminderOccurrence(rawTriggerAt, existing.repeatRule, Date.now())
        : rawTriggerAt;
      if (!memo.scheduledAt || triggerAt === null || triggerAt <= Date.now()) {
        throw new Error(memo.remindBeforeMinutes > 0
          ? '这个提前提醒时间已经过去，请调整提醒时间。'
          : memo.scheduledAt !== null && memo.scheduledAt <= Date.now()
            ? '这个备忘录已经过期，闹钟不可再开启，请先调整计划时间。'
            : '请先为备忘录设置未来的计划时间。');
      }
      await reminder.schedule(id, triggerAt, existing?.repeatRule ?? null, null, true);
      await this.refreshAll();
    },
    async setMemoRepeatRule(id: string, repeatRule: ReminderRepeatRule) {
      await getServiceRegistry().reminder.setRepeatRule(id, repeatRule);
      await this.refreshAll();
    },
    async reopenMemo(id: string): Promise<Memo | null> {
      const memo = await getServiceRegistry().memo.reopen(id);
      if (memo?.scheduledAt) {
        const reminder = await getServiceRegistry().reminder.findByMemoId(id);
        const triggerAt = reminderTriggerAt(memo.scheduledAt, memo.remindBeforeMinutes, memo.remindAfterMinutes);
        if (reminder?.status === 'cancelled' && triggerAt > Date.now()) {
          try { await getServiceRegistry().reminder.schedule(id, triggerAt, reminder.repeatRule); } catch { /* reopening stays valid even when reminder registration fails */ }
        }
      }
      await this.refreshAll();
      return memo;
    },
    async createCategory(input: CreateCategoryInput): Promise<Category> {
      const category = await getServiceRegistry().category.create(input);
      await this.refreshAll();
      return category;
    },
    async updateCategory(id: string, patch: UpdateCategoryInput): Promise<Category | null> {
      const category = await getServiceRegistry().category.update(id, patch);
      await this.refreshAll();
      return category;
    },
    async deleteCategory(id: string, mode: 'uncategorize' | 'transfer', transferToCategoryId?: string | null): Promise<boolean> {
      const removed = await getServiceRegistry().category.remove(id, { mode, transferToCategoryId });
      useAppStore().resetCategoryFilterIfDeleted(id);
      await this.refreshAll();
      return removed;
    },
    async moveCategory(id: string, direction: 'up' | 'down') {
      await getServiceRegistry().category.move(id, direction);
      await this.refreshAll();
    },
  },
});
