import type { SqliteDriver } from '@/database';
import type { Memo, MemoPriority, MemoStatus } from '@/types/models';
import { createId } from '@/utils/id';
import type {
  CreateMemoInput,
  MemoListOptions,
  MemoService,
  UpdateMemoInput,
} from './contracts';

interface MemoRow {
  id: string;
  title: string;
  content: string;
  remarks: string;
  category_id: string | null;
  scheduled_at: number | null;
  timezone: string | null;
  priority: MemoPriority;
  status: MemoStatus;
  source: 'manual' | 'ai';
  created_at: number;
  updated_at: number;
  completed_at: number | null;
}

function mapRow(row: MemoRow): Memo {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    remarks: row.remarks,
    categoryId: row.category_id,
    scheduledAt: row.scheduled_at,
    timezone: row.timezone,
    priority: row.priority,
    status: row.status,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

export class DefaultMemoService implements MemoService {
  constructor(private readonly driver: SqliteDriver) {}

  async create(input: CreateMemoInput): Promise<Memo> {
    const title = input.title.trim();
    if (!title) {
      throw new Error('备忘录标题不能为空。');
    }
    const now = Date.now();
    const memo: Memo = {
      id: createId(),
      title,
      content: input.content ?? '',
      remarks: input.remarks ?? '',
      categoryId: input.categoryId ?? null,
      scheduledAt: input.scheduledAt ?? null,
      timezone: input.timezone ?? null,
      priority: input.priority ?? 'normal',
      status: 'active',
      source: input.source ?? 'manual',
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };
    await this.driver.execute(
      `INSERT INTO memo (
        id, title, content, remarks, category_id, scheduled_at, timezone,
        priority, status, source, created_at, updated_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        memo.id,
        memo.title,
        memo.content,
        memo.remarks,
        memo.categoryId,
        memo.scheduledAt,
        memo.timezone,
        memo.priority,
        memo.status,
        memo.source,
        memo.createdAt,
        memo.updatedAt,
        memo.completedAt,
      ],
    );
    return memo;
  }

  async update(id: string, patch: UpdateMemoInput): Promise<Memo | null> {
    const current = await this.findById(id);
    if (!current) {
      return null;
    }
    const updated: Memo = {
      ...current,
      title: patch.title?.trim() || current.title,
      content: patch.content ?? current.content,
      remarks: patch.remarks ?? current.remarks,
      categoryId: patch.categoryId !== undefined ? patch.categoryId : current.categoryId,
      scheduledAt: patch.scheduledAt !== undefined ? patch.scheduledAt : current.scheduledAt,
      timezone: patch.timezone !== undefined ? patch.timezone : current.timezone,
      priority: patch.priority ?? current.priority,
      updatedAt: Date.now(),
    };
    await this.driver.execute(
      `UPDATE memo SET title = ?, content = ?, remarks = ?, category_id = ?,
        scheduled_at = ?, timezone = ?, priority = ?, updated_at = ? WHERE id = ?`,
      [
        updated.title,
        updated.content,
        updated.remarks,
        updated.categoryId,
        updated.scheduledAt,
        updated.timezone,
        updated.priority,
        updated.updatedAt,
        id,
      ],
    );
    return updated;
  }

  async findById(id: string): Promise<Memo | null> {
    const rows = await this.driver.query<MemoRow>(
      'SELECT * FROM memo WHERE id = ? LIMIT 1',
      [id],
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async list(options: MemoListOptions = {}): Promise<Memo[]> {
    const where: string[] = [];
    const params: (string | number | null)[] = [];
    if (options.categoryId !== undefined) {
      if (options.categoryId === null) {
        where.push('category_id IS NULL');
      } else {
        where.push('category_id = ?');
        params.push(options.categoryId);
      }
    }
    if (options.status) {
      where.push('status = ?');
      params.push(options.status);
    }
    if (options.search?.trim()) {
      where.push('(title LIKE ? OR content LIKE ? OR remarks LIKE ?)');
      const keyword = `%${options.search.trim()}%`;
      params.push(keyword, keyword, keyword);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limit = options.limit && options.limit > 0 ? ' LIMIT ?' : '';
    if (limit) {
      params.push(options.limit ?? 100);
    }
    const rows = await this.driver.query<MemoRow>(
      `SELECT * FROM memo ${whereSql} ORDER BY COALESCE(scheduled_at, 9223372036854775807) ASC, created_at DESC${limit}`,
      params,
    );
    return rows.map(mapRow);
  }

  async remove(id: string): Promise<boolean> {
    const result = await this.driver.execute('DELETE FROM memo WHERE id = ?', [id]);
    return (result.changes ?? 0) > 0;
  }

  async complete(id: string): Promise<Memo | null> {
    return this.setStatus(id, 'completed');
  }

  async reopen(id: string): Promise<Memo | null> {
    return this.setStatus(id, 'active');
  }

  async setStatus(id: string, status: MemoStatus): Promise<Memo | null> {
    const current = await this.findById(id);
    if (!current) {
      return null;
    }
    await this.driver.execute(
      'UPDATE memo SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?',
      [status, status === 'completed' ? Date.now() : null, Date.now(), id],
    );
    return this.findById(id);
  }
}
