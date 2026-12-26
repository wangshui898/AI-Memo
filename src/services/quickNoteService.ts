import type { SqliteDriver } from '@/database';
import { createId } from '@/utils/id';

export interface QuickNote {
  id: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
  archivedAt: number | null;
  pinnedAt: number | null;
  deletedAt: number | null;
  assistantOperationId: string | null;
}

interface QuickNoteRow {
  id: string;
  title: string;
  content: string;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  pinned_at: number | null;
  sort_order: number | null;
  deleted_at: number | null;
  assistant_operation_id: string | null;
}

function mapRow(row: QuickNoteRow): QuickNote {
  return {
    id: row.id, title: row.title, content: row.content, createdAt: Number(row.created_at), updatedAt: Number(row.updated_at),
    archivedAt: row.archived_at ? Number(row.archived_at) : null, pinnedAt: row.pinned_at ? Number(row.pinned_at) : null,
    deletedAt: row.deleted_at ? Number(row.deleted_at) : null, assistantOperationId: row.assistant_operation_id ?? null,
  };
}

const ORDER_BY = "ORDER BY CASE WHEN pinned_at IS NULL THEN 1 ELSE 0 END ASC, pinned_at DESC, COALESCE(sort_order, 2147483647) ASC, created_at DESC";

export class DefaultQuickNoteService {
  constructor(private readonly driver: SqliteDriver) {}

  async list(archived = false): Promise<QuickNote[]> {
    const rows = await this.driver.query<QuickNoteRow>(
      archived
        ? `SELECT * FROM quick_notes WHERE deleted_at IS NULL AND archived_at IS NOT NULL ${ORDER_BY}`
        : `SELECT * FROM quick_notes WHERE deleted_at IS NULL AND archived_at IS NULL ${ORDER_BY}`,
    );
    return rows.map(mapRow);
  }

  async findById(id: string): Promise<QuickNote | null> {
    const rows = await this.driver.query<QuickNoteRow>('SELECT * FROM quick_notes WHERE id = ? LIMIT 1', [id]);
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async create(title: string, content: string, assistantOperationId: string | null = null): Promise<QuickNote> {
    const trimmed = title.trim();
    if (!trimmed) throw new Error('便签主题不能为空。');
    const now = Date.now();
    const minRows = await this.driver.query<{ min_order: number | null }>('SELECT MIN(sort_order) AS min_order FROM quick_notes WHERE deleted_at IS NULL AND archived_at IS NULL');
    const sortOrder = Number(minRows[0]?.min_order ?? 0) - 1;
    const note: QuickNote = { id: createId(), title: trimmed, content: content.trim(), createdAt: now, updatedAt: now, archivedAt: null, pinnedAt: null, deletedAt: null, assistantOperationId };
    await this.driver.execute(
      'INSERT INTO quick_notes (id, title, content, created_at, updated_at, archived_at, pinned_at, sort_order, deleted_at, assistant_operation_id) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, NULL, ?)',
      [note.id, note.title, note.content, now, now, sortOrder, assistantOperationId],
    );
    return note;
  }

  async update(id: string, title: string, content: string): Promise<QuickNote | null> {
    const trimmed = title.trim();
    if (!trimmed) throw new Error('便签主题不能为空。');
    const current = await this.findById(id);
    if (!current) return null;
    await this.driver.execute('UPDATE quick_notes SET title = ?, content = ?, updated_at = ? WHERE id = ?', [trimmed, content.trim(), Date.now(), id]);
    return this.findById(id);
  }

  async archive(id: string, archived = true, now = Date.now()): Promise<QuickNote | null> {
    const current = await this.findById(id);
    if (!current) return null;
    await this.driver.execute('UPDATE quick_notes SET archived_at = ?, updated_at = ? WHERE id = ?', [archived ? now : null, now, id]);
    return this.findById(id);
  }

  async setPinned(id: string, pinned: boolean, now = Date.now()): Promise<QuickNote | null> {
    const current = await this.findById(id);
    if (!current) return null;
    if (pinned) {
      const minRows = await this.driver.query<{ min_order: number | null }>('SELECT MIN(sort_order) AS min_order FROM quick_notes WHERE deleted_at IS NULL AND archived_at IS NULL');
      await this.driver.execute('UPDATE quick_notes SET pinned_at = ?, sort_order = ?, updated_at = ? WHERE id = ?', [now, Number(minRows[0]?.min_order ?? 0) - 1, now, id]);
    } else {
      await this.driver.execute('UPDATE quick_notes SET pinned_at = NULL, updated_at = ? WHERE id = ?', [now, id]);
    }
    return this.findById(id);
  }

  async reorder(ids: string[], now = Date.now()): Promise<void> {
    if (ids.length < 2) return;
    await this.driver.transaction(async (executor) => {
      const rows = await executor.query<QuickNoteRow>(`SELECT * FROM quick_notes WHERE id IN (${ids.map(() => '?').join(', ')})`, ids);
      const byId = new Map(rows.map((row) => [row.id, row]));
      const orderedRows = ids.map((id) => byId.get(id)).filter((row): row is QuickNoteRow => Boolean(row));
      const unpinnedSlots = orderedRows.filter((row) => row.pinned_at === null).map((row) => Number(row.sort_order ?? 0)).sort((a, b) => a - b);
      let pinnedIndex = 0;
      let slotIndex = 0;
      for (const id of ids) {
        const row = byId.get(id);
        if (!row) continue;
        if (row.pinned_at !== null) {
          await executor.execute('UPDATE quick_notes SET pinned_at = ?, updated_at = ? WHERE id = ?', [now - pinnedIndex, now, id]);
          pinnedIndex += 1;
        } else {
          await executor.execute('UPDATE quick_notes SET sort_order = ?, updated_at = ? WHERE id = ?', [unpinnedSlots[slotIndex] ?? slotIndex, now, id]);
          slotIndex += 1;
        }
      }
    });
  }

  async remove(id: string): Promise<boolean> {
    const now = Date.now();
    const result = await this.driver.execute('UPDATE quick_notes SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', [now, now, id]);
    return (result.changes ?? 0) > 0;
  }

  /** 清空全部已完成便签；与单条删除一致走软删除，普通便签不受影响。 */
  async removeArchived(now = Date.now()): Promise<number> {
    const result = await this.driver.execute(
      'UPDATE quick_notes SET deleted_at = ?, updated_at = ? WHERE deleted_at IS NULL AND archived_at IS NOT NULL',
      [now, now],
    );
    return result.changes ?? 0;
  }
}
