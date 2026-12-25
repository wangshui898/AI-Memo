import type { Memo, MemoPriority, MemoStatus } from '@/types/models';

export interface CreateMemoInput {
  title: string;
  content?: string;
  remarks?: string;
  categoryId?: string | null;
  scheduledAt?: number | null;
  timezone?: string | null;
  priority?: MemoPriority;
  source?: 'manual' | 'ai';
}

export interface UpdateMemoInput {
  title?: string;
  content?: string;
  remarks?: string;
  categoryId?: string | null;
  scheduledAt?: number | null;
  timezone?: string | null;
  priority?: MemoPriority;
}

export interface MemoService {
  create(input: CreateMemoInput): Promise<Memo>;
  update(id: string, patch: UpdateMemoInput): Promise<Memo | null>;
  findById(id: string): Promise<Memo | null>;
  list(options?: MemoListOptions): Promise<Memo[]>;
  remove(id: string): Promise<boolean>;
  complete(id: string): Promise<Memo | null>;
  reopen(id: string): Promise<Memo | null>;
  setStatus(id: string, status: MemoStatus): Promise<Memo | null>;
}

export interface MemoListOptions {
  categoryId?: string | null;
  status?: MemoStatus;
  search?: string;
  limit?: number;
}

export interface CategoryService {
  listEnabled(): Promise<unknown[]>;
  remove(id: string, reassignCategoryId?: string | null): Promise<boolean>;
}

export interface ReminderService {
  schedule(memoId: string, remindAt: number, repeatRule?: string | null): Promise<unknown>;
  cancelByMemoId(memoId: string): Promise<boolean>;
}
