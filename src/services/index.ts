import type { SqliteDriver } from '@/database';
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
    category: {
      listEnabled: async () => [],
      remove: async () => false,
    },
    reminder: {
      schedule: async () => null,
      cancelByMemoId: async () => false,
    },
  };
}

export { DefaultMemoService } from './memoService';
export type {
  CategoryService,
  CreateMemoInput,
  MemoListOptions,
  MemoService,
  ReminderService,
  UpdateMemoInput,
} from './contracts';
