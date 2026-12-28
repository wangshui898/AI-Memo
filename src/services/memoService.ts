import type { SqliteDriver } from '@/database';
import type { Memo, MemoPriority, MemoStatus } from '@/types/models';
import { createId } from '@/utils/id';
import { DefaultOperationService, type OperationSnapshot } from './operationService';
import type {
  CreateMemoInput,
  MemoListOptions,
  MemoListItem,
  MemoService,
  MemoStats,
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
  remind_before_minutes: number;
  remind_after_minutes: number;
  priority: MemoPriority;
  status: MemoStatus;
  source: 'manual' | 'ai';
  created_at: number;
  updated_at: number;
  completed_at: number | null;
  pinned_at: number | null;
  deleted_at: number | null;
  assistant_operation_id: string | null;
}

interface MemoListRow extends MemoRow {
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  reminder_status: MemoListItem['reminderStatus'];
  reminder_at: number | null;
  reminder_repeat_rule: string | null;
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
    remindBeforeMinutes: Number(row.remind_before_minutes ?? 0),
    remindAfterMinutes: Number(row.remind_after_minutes ?? 0),
    priority: row.priority,
    status: row.status,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
    pinnedAt: row.pinned_at,
    deletedAt: row.deleted_at,
    assistantOperationId: row.assistant_operation_id ?? null,
  };
}

function mapListRow(row: MemoListRow): MemoListItem {
  return {
    ...mapRow(row),
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryColor: row.category_color,
    reminderStatus: row.reminder_status,
    reminderAt: row.reminder_at,
    reminderRepeatRule: row.reminder_repeat_rule,
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export class DefaultMemoService implements MemoService {
  constructor(
    private readonly driver: SqliteDriver,
    private readonly operations?: DefaultOperationService,
  ) {}

  async create(input: CreateMemoInput): Promise<Memo> {
    const title = input.title.trim();
    if (!title) {
      throw new Error('备忘录标题不能为空。');
    }
    if (input.categoryId) {
      await this.assertCategoryAssignable(input.categoryId);
    }
    if (input.scheduledAt !== undefined && input.scheduledAt !== null && !Number.isFinite(input.scheduledAt)) {
      throw new Error('计划时间无效。');
    }
    const remindBeforeMinutes = input.remindBeforeMinutes ?? 0;
    const remindAfterMinutes = input.remindAfterMinutes ?? 0;
    this.validateReminderOffsets(remindBeforeMinutes, remindAfterMinutes);
    const now = Date.now();
    const memo: Memo = {
      id: createId(),
      title,
      content: input.content ?? '',
      remarks: input.remarks ?? '',
      categoryId: input.categoryId ?? null,
      scheduledAt: input.scheduledAt ?? null,
      timezone: input.timezone ?? null,
      remindBeforeMinutes,
      remindAfterMinutes,
      priority: input.priority ?? 'normal',
      status: 'active',
      source: input.source ?? 'manual',
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      pinnedAt: null,
      deletedAt: null,
      assistantOperationId: input.assistantOperationId ?? null,
    };
    await this.driver.execute(
      `INSERT INTO memo (
        id, title, content, remarks, category_id, scheduled_at, timezone, remind_before_minutes, remind_after_minutes,
        priority, status, source, created_at, updated_at, completed_at, assistant_operation_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        memo.id,
        memo.title,
        memo.content,
        memo.remarks,
        memo.categoryId,
        memo.scheduledAt,
        memo.timezone,
        memo.remindBeforeMinutes,
        memo.remindAfterMinutes,
        memo.priority,
        memo.status,
        memo.source,
        memo.createdAt,
        memo.updatedAt,
        memo.completedAt,
        memo.assistantOperationId,
      ],
    );
    await this.operations?.record({ actionType: 'create', targetId: memo.id, afterData: this.snapshot(memo), canUndo: true });
    return memo;
  }

  async update(id: string, patch: UpdateMemoInput): Promise<Memo | null> {
    const current = await this.findById(id);
    if (!current) {
      return null;
    }
    let title = current.title;
    if (patch.title !== undefined) {
      title = patch.title.trim();
      if (!title) {
        throw new Error('备忘录标题不能为空。');
      }
    }
    if (patch.categoryId !== undefined && patch.categoryId !== null && patch.categoryId !== current.categoryId) {
      await this.assertCategoryAssignable(patch.categoryId);
    }
    if (patch.scheduledAt !== undefined && patch.scheduledAt !== null && !Number.isFinite(patch.scheduledAt)) {
      throw new Error('计划时间无效。');
    }
    const remindBeforeMinutes = patch.remindBeforeMinutes !== undefined ? patch.remindBeforeMinutes : current.remindBeforeMinutes;
    const remindAfterMinutes = patch.remindAfterMinutes !== undefined ? patch.remindAfterMinutes : current.remindAfterMinutes;
    this.validateReminderOffsets(remindBeforeMinutes, remindAfterMinutes);
    const updated: Memo = {
      ...current,
      title,
      content: patch.content ?? current.content,
      remarks: patch.remarks ?? current.remarks,
      categoryId: patch.categoryId !== undefined ? patch.categoryId : current.categoryId,
      scheduledAt: patch.scheduledAt !== undefined ? patch.scheduledAt : current.scheduledAt,
      timezone: patch.timezone !== undefined ? patch.timezone : current.timezone,
      remindBeforeMinutes,
      remindAfterMinutes,
      priority: patch.priority ?? current.priority,
      updatedAt: Date.now(),
    };
    await this.driver.execute(
      `UPDATE memo SET title = ?, content = ?, remarks = ?, category_id = ?,
        scheduled_at = ?, timezone = ?, remind_before_minutes = ?, remind_after_minutes = ?, priority = ?, updated_at = ? WHERE id = ?`,
      [
        updated.title,
        updated.content,
        updated.remarks,
        updated.categoryId,
        updated.scheduledAt,
        updated.timezone,
        updated.remindBeforeMinutes,
        updated.remindAfterMinutes,
        updated.priority,
        updated.updatedAt,
        id,
      ],
    );
    await this.operations?.record({ actionType: 'update', targetId: id, beforeData: this.snapshot(current), afterData: this.snapshot(updated), canUndo: true });
    return updated;
  }

  async findById(id: string): Promise<Memo | null> {
    const rows = await this.driver.query<MemoRow>('SELECT * FROM memo WHERE id = ? LIMIT 1', [id]);
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async list(options: MemoListOptions = {}): Promise<MemoListItem[]> {
    const where: string[] = [];
    const params: (string | number | null)[] = [];
    const now = options.referenceTime ?? Date.now();
    const overdueCutoff = now - 60_000;
    const smartView = options.smartView ?? 'pending';
    if (options.categoryId !== undefined) {
      if (options.categoryId === null) {
        where.push('m.category_id IS NULL');
      } else {
        where.push('m.category_id = ?');
        params.push(options.categoryId);
      }
    }
    if (smartView === 'deleted') {
      where.push('m.deleted_at IS NOT NULL');
    } else {
      where.push('m.deleted_at IS NULL');
      if (options.status) {
        where.push('m.status = ?');
        params.push(options.status);
      } else if (smartView === 'completed') {
        where.push("m.status = 'completed'");
      } else {
        where.push("m.status = 'active'");
      }
    }
    if (smartView === 'today') {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      where.push('m.scheduled_at >= ? AND m.scheduled_at < ?');
      params.push(start.getTime(), end.getTime());
    } else if (smartView === 'upcoming') {
      where.push('m.scheduled_at > ? AND m.scheduled_at <= ?');
      params.push(overdueCutoff, now + 2 * 60 * 60 * 1000);
    } else if (smartView === 'overdue') {
      where.push('m.scheduled_at IS NOT NULL AND m.scheduled_at <= ?');
      params.push(overdueCutoff);
    }
    if (options.search?.trim()) {
      where.push("(m.title LIKE ? ESCAPE '\\' OR m.content LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\')");
      const keyword = `%${escapeLike(options.search.trim())}%`;
      params.push(keyword, keyword, keyword);
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;
    let limitSql = '';
    if (options.limit && options.limit > 0) {
      limitSql = ' LIMIT ?';
      params.push(options.limit);
    }
    const manualRows = await this.driver.query<{ value: string }>("SELECT value FROM app_settings WHERE key = 'memo.manual_order_enabled' LIMIT 1");
    const manualOrder = manualRows[0]?.value === '1' || manualRows[0]?.value === 'true';
    const secondaryOrder = manualOrder
      ? 'COALESCE(m.sort_order, 2147483647) ASC, m.created_at ASC, m.rowid ASC'
      : "CASE m.priority WHEN 'urgent' THEN 0 WHEN 'important' THEN 1 ELSE 2 END ASC, m.created_at ASC, m.rowid ASC";
    const rows = await this.driver.query<MemoListRow>(
      `SELECT m.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
        r.status AS reminder_status, r.remind_at AS reminder_at, r.repeat_rule AS reminder_repeat_rule
       FROM memo m
       LEFT JOIN category c ON c.id = m.category_id
       LEFT JOIN reminder r ON r.memo_id = m.id
       ${whereSql}
       ORDER BY
         CASE WHEN m.pinned_at IS NULL THEN 1 ELSE 0 END ASC,
         m.pinned_at DESC,
         ${secondaryOrder}${limitSql}`,
      params,
    );
    return rows.map(mapListRow);
  }
  async remove(id: string): Promise<boolean> {
    const current = await this.findById(id);
    if (!current) return false;
    await this.operations?.record({ actionType: 'delete', targetId: id, beforeData: this.snapshot(current), canUndo: true });
    const now = Date.now();
    const result = await this.driver.execute('UPDATE memo SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
    return (result.changes ?? 0) > 0;
  }

  async restore(id: string): Promise<Memo | null> {
    const current = await this.findById(id);
    if (!current) return null;
    await this.driver.execute('UPDATE memo SET deleted_at = NULL, updated_at = ? WHERE id = ?', [Date.now(), id]);
    return this.findById(id);
  }

  /** 仅永久删除已在回收站的备忘录；正常/已完成事项必须先软删除。 */
  async purge(id: string): Promise<boolean> {
    const result = await this.driver.execute('DELETE FROM memo WHERE id = ? AND deleted_at IS NOT NULL', [id]);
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
    const now = Date.now();
    await this.operations?.record({ actionType: status === 'completed' ? 'complete' : 'reopen', targetId: id, beforeData: this.snapshot(current), canUndo: true });
    await this.driver.execute(
      'UPDATE memo SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?',
      [status, status === 'completed' ? now : null, now, id],
    );
    return this.findById(id);
  }

  async reorder(ids: string[], now = Date.now()): Promise<void> {
    if (ids.length < 2) return;
    await this.driver.transaction(async (executor) => {
      const nulls = await executor.query<{ count: number }>('SELECT COUNT(*) AS count FROM memo WHERE sort_order IS NULL');
      if (Number(nulls[0]?.count ?? 0) > 0) {
        const all = await executor.query<{ id: string }>("SELECT id FROM memo ORDER BY CASE priority WHEN 'urgent' THEN 0 WHEN 'important' THEN 1 ELSE 2 END ASC, created_at ASC, rowid ASC");
        for (let index = 0; index < all.length; index += 1) {
          await executor.execute('UPDATE memo SET sort_order = ? WHERE id = ?', [index, (all[index] as { id: string }).id]);
        }
      }
      const rows = await executor.query<{ id: string; pinned_at: number | null; sort_order: number | null }>(
        `SELECT id, pinned_at, sort_order FROM memo WHERE id IN (${ids.map(() => '?').join(', ')})`,
        ids,
      );
      const byId = new Map(rows.map((row) => [row.id, row]));
      const orderedRows = ids.map((id) => byId.get(id)).filter((row): row is { id: string; pinned_at: number | null; sort_order: number | null } => Boolean(row));
      const unpinnedSlots = orderedRows.filter((row) => row.pinned_at === null).map((row) => Number(row.sort_order ?? 0)).sort((a, b) => a - b);
      let pinnedIndex = 0;
      let slotIndex = 0;
      for (const id of ids) {
        const row = byId.get(id);
        if (!row) continue;
        if (row.pinned_at !== null) {
          await executor.execute('UPDATE memo SET pinned_at = ?, updated_at = ? WHERE id = ?', [now - pinnedIndex, now, id]);
          pinnedIndex += 1;
        } else {
          await executor.execute('UPDATE memo SET sort_order = ?, updated_at = ? WHERE id = ?', [unpinnedSlots[slotIndex] ?? slotIndex, now, id]);
          slotIndex += 1;
        }
      }
      await executor.execute("INSERT INTO app_settings (key, value, updated_at) VALUES ('memo.manual_order_enabled', '1', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [now]);
    });
  }
  async setPinned(id: string, pinned: boolean, now = Date.now()): Promise<Memo | null> {
    const current = await this.findById(id);
    if (!current) return null;
    await this.driver.execute('UPDATE memo SET pinned_at = ?, updated_at = ? WHERE id = ?', [pinned ? now : null, now, id]);
    return this.findById(id);
  }

  async getStats(referenceTime = Date.now(), categoryId?: string | null): Promise<MemoStats> {
    const start = new Date(referenceTime);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const upcomingEnd = referenceTime + 2 * 60 * 60 * 1000;
    const overdueCutoff = referenceTime - 60_000;
    const scope = categoryId === undefined ? '' : categoryId === null ? ' AND category_id IS NULL' : ' AND category_id = ?';
    const scopeParams = typeof categoryId === 'string' ? [categoryId] : [];
    const [allPending, todayPending, upcomingReminders, overdue, completed, deleted] = await Promise.all([
      this.driver.query<{ count: number }>(`SELECT COUNT(*) AS count FROM memo WHERE deleted_at IS NULL AND status = 'active'${scope}`, scopeParams),
      this.driver.query<{ count: number }>(
        `SELECT COUNT(*) AS count FROM memo WHERE deleted_at IS NULL AND status = 'active' AND scheduled_at >= ? AND scheduled_at < ?${scope}`,
        [start.getTime(), end.getTime(), ...scopeParams],
      ),
      this.driver.query<{ count: number }>(
        `SELECT COUNT(*) AS count FROM memo WHERE deleted_at IS NULL AND status = 'active' AND scheduled_at IS NOT NULL AND scheduled_at > ? AND scheduled_at <= ?${scope}`,
        [overdueCutoff, upcomingEnd, ...scopeParams],
      ),
      this.driver.query<{ count: number }>(
        `SELECT COUNT(*) AS count FROM memo WHERE deleted_at IS NULL AND status = 'active' AND scheduled_at IS NOT NULL AND scheduled_at <= ?${scope}`,
        [overdueCutoff, ...scopeParams],
      ),
      this.driver.query<{ count: number }>(`SELECT COUNT(*) AS count FROM memo WHERE deleted_at IS NULL AND status = 'completed'${scope}`, scopeParams),
      this.driver.query<{ count: number }>(`SELECT COUNT(*) AS count FROM memo WHERE deleted_at IS NOT NULL${scope}`, scopeParams),
    ]);
    return {
      allPending: Number(allPending[0]?.count ?? 0),
      todayPending: Number(todayPending[0]?.count ?? 0),
      upcomingReminders: Number(upcomingReminders[0]?.count ?? 0),
      overdue: Number(overdue[0]?.count ?? 0),
      completed: Number(completed[0]?.count ?? 0),
      deleted: Number(deleted[0]?.count ?? 0),
    };
  }
  private snapshot(memo: Memo): OperationSnapshot {
    return {
      id: memo.id,
      title: memo.title,
      content: memo.content,
      remarks: memo.remarks,
      category_id: memo.categoryId,
      scheduled_at: memo.scheduledAt,
      timezone: memo.timezone,
      remind_before_minutes: memo.remindBeforeMinutes,
      remind_after_minutes: memo.remindAfterMinutes,
      priority: memo.priority,
      status: memo.status,
      source: memo.source,
      created_at: memo.createdAt,
      updated_at: memo.updatedAt,
      completed_at: memo.completedAt,
      pinned_at: memo.pinnedAt,
      deleted_at: memo.deletedAt,
    };
  }

  private async assertCategoryAssignable(categoryId: string): Promise<void> {
    const rows = await this.driver.query<{ enabled: number }>('SELECT enabled FROM category WHERE id = ? LIMIT 1', [categoryId]);
    if (!rows[0]) {
      throw new Error('所选分类不存在。');
    }
    if (Number(rows[0].enabled) !== 1) {
      throw new Error('所选分类已停用。');
    }
  }

  private validateReminderOffsets(before: number, after: number): void {
    for (const value of [before, after]) {
      if (!Number.isInteger(value) || value < 0 || value > 10080) {
        throw new Error('提前或延后提醒时间必须是 0 到 10080 之间的整数分钟。');
      }
    }
    if (before > 0 && after > 0) throw new Error('提前提醒和延后提醒不能同时设置。');
  }
}
