import type { SqliteDriver } from '@/database';
import { DefaultCategoryService } from './categoryService';
import { DefaultMemoService } from './memoService';
import type { CategoryService, MemoService, ReminderService } from './contracts';

export interface ServiceRegistry {
  memo: MemoService;
  category: CategoryService;
  reminder: ReminderService;
}

export function createServices(driver: SqliteDriver): ServiceRegistry {
  return {
    memo: new DefaultMemoService(driver),
    category: new DefaultCategoryService(driver),
    reminder: {
      schedule: async () => null,
      cancelByMemoId: async () => false,
    },
  };
}

export { DefaultCategoryService } from './categoryService';
export { DefaultMemoService } from './memoService';
export type {
  CategoryDeleteOptions,
  CategoryService,
  CreateCategoryInput,
  CreateMemoInput,
  MemoListOptions,
  MemoListItem,
  MemoService,
  MemoStats,
  ReminderService,
  UpdateCategoryInput,
  UpdateMemoInput,
} from './contracts';