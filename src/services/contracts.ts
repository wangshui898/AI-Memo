import type { Category, Memo, MemoPriority, MemoStatus, ReminderStatus } from '@/types/models';

export interface CreateMemoInput {
  title: string;
  content?: string;
  remarks?: string;
  categoryId?: string | null;
  scheduledAt?: number | null;
  timezone?: string | null;
  remindBeforeMinutes?: number;
  remindAfterMinutes?: number;
  priority?: MemoPriority;
  source?: 'manual' | 'ai';
  assistantOperationId?: string | null;
}

export interface UpdateMemoInput {
  title?: string;
  content?: string;
  remarks?: string;
  categoryId?: string | null;
  scheduledAt?: number | null;
  timezone?: string | null;
  remindBeforeMinutes?: number;
  remindAfterMinutes?: number;
  priority?: MemoPriority;
}

export type MemoSmartView = 'pending' | 'today' | 'upcoming' | 'overdue' | 'completed' | 'deleted';

export interface MemoListOptions {
  smartView?: MemoSmartView;
  referenceTime?: number;
  categoryId?: string | null;
  status?: MemoStatus;
  search?: string;
  limit?: number;
}

export interface MemoStats {
  allPending: number;
  todayPending: number;
  upcomingReminders: number;
  overdue: number;
  completed: number;
  deleted: number;
}
export interface MemoListItem extends Memo {
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  reminderStatus: ReminderStatus | null;
  reminderAt: number | null;
  reminderRepeatRule: string | null;
}

export interface MemoService {
  create(input: CreateMemoInput): Promise<Memo>;
  update(id: string, patch: UpdateMemoInput): Promise<Memo | null>;
  findById(id: string): Promise<Memo | null>;
  list(options?: MemoListOptions): Promise<MemoListItem[]>;
  remove(id: string): Promise<boolean>;
  purge(id: string): Promise<boolean>;
  complete(id: string): Promise<Memo | null>;
  reopen(id: string): Promise<Memo | null>;
  setStatus(id: string, status: MemoStatus): Promise<Memo | null>;
  setPinned(id: string, pinned: boolean, now?: number): Promise<Memo | null>;
  restore(id: string): Promise<Memo | null>;
  reorder(ids: string[], now?: number): Promise<void>;
  getStats(referenceTime?: number, categoryId?: string | null): Promise<MemoStats>;
}

export interface CreateCategoryInput {
  name: string;
  icon?: string;
  color?: string;
  description?: string;
  keywords?: string;
  enabled?: boolean;
}

export interface UpdateCategoryInput {
  name?: string;
  icon?: string;
  color?: string;
  description?: string;
  keywords?: string;
  enabled?: boolean;
}

export interface CategoryDeleteOptions {
  mode: 'uncategorize' | 'transfer';
  transferToCategoryId?: string | null;
}

export interface CategoryService {
  listAll(): Promise<Category[]>;
  listEnabled(): Promise<Category[]>;
  create(input: CreateCategoryInput): Promise<Category>;
  update(id: string, patch: UpdateCategoryInput): Promise<Category | null>;
  remove(id: string, options: CategoryDeleteOptions): Promise<boolean>;
  move(id: string, direction: 'up' | 'down'): Promise<Category[]>;
  countMemos(id: string): Promise<number>;
}

export interface ReminderService {
  schedule(memoId: string, remindAt: number, repeatRule?: string | null): Promise<unknown>;
  cancelByMemoId(memoId: string): Promise<boolean>;
}
