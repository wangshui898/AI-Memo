import { defineStore } from 'pinia';
import type { Category } from '@/types/models';

export type CategoryFilter = 'all' | 'uncategorized' | string;

export const CATEGORY_FILTER_STORAGE_KEY = 'aimemo.memo.categoryFilter';

function readPersistedFilter(): CategoryFilter {
  if (typeof localStorage === 'undefined') {
    return 'all';
  }
  try {
    return localStorage.getItem(CATEGORY_FILTER_STORAGE_KEY) || 'all';
  } catch {
    return 'all';
  }
}

export const useAppStore = defineStore('app', {
  state: () => ({
    databaseReady: false,
    databaseError: null as string | null,
    categoryFilter: readPersistedFilter(),
  }),
  actions: {
    setDatabaseReady(value: boolean) {
      this.databaseReady = value;
    },
    setDatabaseError(message: string | null) {
      this.databaseError = message;
    },
    setCategoryFilter(filter: CategoryFilter) {
      this.categoryFilter = filter || 'all';
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(CATEGORY_FILTER_STORAGE_KEY, this.categoryFilter);
        } catch {
          // 选中状态持久化失败不影响当前会话使用。
        }
      }
    },
    reconcileCategoryFilter(enabledCategories: Category[]) {
      if (enabledCategories.length === 0) {
        if (this.categoryFilter !== 'all') {
          this.setCategoryFilter('all');
        }
        return;
      }
      if (this.categoryFilter === 'all' || this.categoryFilter === 'uncategorized') {
        return;
      }
      if (!enabledCategories.some((category) => category.id === this.categoryFilter)) {
        this.setCategoryFilter('all');
      }
    },
    resetCategoryFilterIfDeleted(categoryId: string) {
      if (this.categoryFilter === categoryId) {
        this.setCategoryFilter('all');
      }
    },
  },
});
