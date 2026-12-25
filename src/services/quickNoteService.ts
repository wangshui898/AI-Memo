import type { SqliteDriver } from '@/database';
import { createId } from '@/utils/id';

export interface QuickNote {
  id: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

interface QuickNoteRow {
  id: string;
  title: string;
  content: string;
  created_at: number;
  updated_at: number;
}

function mapRow(row: QuickNoteRow): QuickNote {
  return { id: row.id, title: row.title, content: row.content, createdAt: Number(row.created_at), updatedAt: Number(row.updated_at) };
}

export class DefaultQuickNoteService {
  constructor(private readonly driver: SqliteDriver) {}

  async list(): Promise<QuickNote[]> {
    const rows = await this.driver.query<QuickNoteRow>('SELECT * FROM quick_notes ORDER BY created_at DESC');
    return rows.map(mapRow);
  }

  async create(title: string, content: string): Promise<QuickNote> {
    const trimmed = title.trim();
    if (!trimmed) throw new Error('便签主题不能为空。');
    const now = Date.now();
    const note: QuickNote = { id: createId(), title: trimmed, content: content.trim(), createdAt: now, updatedAt: now };
    await this.driver.execute('INSERT INTO quick_notes (id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [note.id, note.title, note.content, now, now]);
    return note;
  }

  async remove(id: string): Promise<boolean> {
    const result = await this.driver.execute('DELETE FROM quick_notes WHERE id = ?', [id]);
    return (result.changes ?? 0) > 0;
  }
}