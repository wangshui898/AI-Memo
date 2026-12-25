import { defineStore } from 'pinia';
import { getServiceRegistry } from '@/services/runtime';
import type {
  CreateCategoryInput,
  CreateMemoInput,
  MemoListItem,
  MemoStats,
  UpdateCategoryInput,
  UpdateMemoInput,
} from '@/services';
import type { Category, Memo } from '@/types/models';
import { useAppStore, type CategoryFilter } from './app';

const EMPTY_STATS: MemoStats = {
  allPending: 0,
  todayPending: 0,
  upcomingReminders: 0,
  completed: 0,
};

export const useMemoStore = defineStore('memo', {
  state: () => ({
    memos: [] as MemoListItem[],
    categories: [] as Category[],
    enabledCategories: [] as Category[],
    stats: { ...EMPTY_STATS } as MemoStats,
    search: '',
    loading: false,
    initialized: false,
    error: null as string | null,
    listToken: 0,
  }),
  actions: {
    async initialize() {
      if (this.initialized) {
        await this.refreshAll();
        return;
      }
      this.loading = true;
      this.error = null;
      try {
        await this.loadCategories();
        await this.loadStats();
        await this.loadMemos();
        this.initialized = true;
      } catch (error) {
        this.error = error instanceof Error ? error.message : '加载备忘录失败。';
      } finally {
        this.loading = false;
      }
    },
    async refreshAll() {
      this.loading = true;
      this.error = null;
      try {
        await this.loadCategories();
        await this.loadStats();
        await this.loadMemos();
      } catch (error) {
        this.error = error instanceof Error ? error.message : '刷新数据失败。';
      } finally {
        this.loading = false;
      }
    },
    async loadCategories() {
      const service = getServiceRegistry().category;
      const [all, enabled] = await Promise.all([service.listAll(), service.listEnabled()]);
      this.categories = all;
      this.enabledCategories = enabled;
      useAppStore().reconcileCategoryFilter(enabled);
    },
    async loadStats() {
      this.stats = await getServiceRegistry().memo.getStats();
    },
    async loadMemos() {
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
      const rows = await getServiceRegistry().memo.list({ categoryId, search: this.search });
      if (token === this.listToken) {
        this.memos = rows;
      }
    },
    async setFilter(filter: CategoryFilter) {
      useAppStore().setCategoryFilter(filter);
      await this.loadMemos();
    },
    async setSearch(value: string) {
      this.search = value;
      await this.loadMemos();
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
      await this.refreshAll();
      return removed;
    },
    async completeMemo(id: string): Promise<Memo | null> {
      const memo = await getServiceRegistry().memo.complete(id);
      await this.refreshAll();
      return memo;
    },
    async reopenMemo(id: string): Promise<Memo | null> {
      const memo = await getServiceRegistry().memo.reopen(id);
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