import type { SqliteDriver } from '@/database';
import { createId } from '@/utils/id';
import { DefaultSettingsService } from './settingsService';

export interface OperationSnapshot {
  [column: string]: string | number | null;
}

export interface OperationRecordInput {
  actionType: string;
  targetId?: string | null;
  beforeData?: OperationSnapshot | null;
  afterData?: OperationSnapshot | null;
  canUndo?: boolean;
  batchId?: string | null;
}

interface OperationRow {
  id: string;
  batch_id: string;
  action_type: string;
  target_id: string | null;
  before_data: string | null;
  after_data: string | null;
  can_undo: number;
  is_undone: number;
  created_at: number;
  undone_at: number | null;
}

export class DefaultOperationService {
  private readonly settings: DefaultSettingsService;

  constructor(private readonly driver: SqliteDriver) {
    this.settings = new DefaultSettingsService(driver);
  }

  async record(input: OperationRecordInput, now = Date.now()): Promise<string> {
    const id = createId();
    await this.driver.execute(
      `INSERT INTO operation_logs (id, batch_id, action_type, target_id, before_data, after_data, can_undo, is_undone, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        id,
        input.batchId ?? id,
        input.actionType,
        input.targetId ?? null,
        input.beforeData ? JSON.stringify(input.beforeData) : null,
        input.afterData ? JSON.stringify(input.afterData) : null,
        input.canUndo === false ? 0 : 1,
        now,
      ],
    );
    return id;
  }

  async findUndoable(now = Date.now()): Promise<OperationRow | null> {
    const minutes = await this.settings.getNumber('operation.undo_window_minutes', 5);
    const windowStart = now - minutes * 60_000;
    const rows = await this.driver.query<OperationRow>(
      'SELECT * FROM operation_logs WHERE can_undo = 1 AND is_undone = 0 AND created_at >= ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
      [windowStart],
    );
    return rows[0] ?? null;
  }

  async undo(operationId: string, now = Date.now()): Promise<boolean> {
    const rows = await this.driver.query<OperationRow>('SELECT * FROM operation_logs WHERE id = ? AND can_undo = 1 AND is_undone = 0 LIMIT 1', [operationId]);
    const operation = rows[0];
    if (!operation) {
      return false;
    }
    const minutes = await this.settings.getNumber('operation.undo_window_minutes', 5);
    if (operation.created_at < now - minutes * 60_000) {
      return false;
    }
    await this.driver.transaction(async (executor) => {
      if (operation.action_type === 'create') {
        await executor.execute('DELETE FROM memo WHERE id = ?', [operation.target_id]);
      } else {
        const snapshot = operation.before_data ? (JSON.parse(operation.before_data) as OperationSnapshot) : null;
        if (snapshot?.id) {
          await this.upsertMemoSnapshot(executor, snapshot);
        }
      }
      await executor.execute('UPDATE operation_logs SET is_undone = 1, undone_at = ? WHERE id = ?', [now, operationId]);
    });
    return true;
  }

  private async upsertMemoSnapshot(executor: { execute(statement: string, params?: (string | number | null)[]): Promise<unknown> }, snapshot: OperationSnapshot): Promise<void> {
    const columns = Object.keys(snapshot);
    const values = columns.map((column) => snapshot[column]);
    const placeholders = columns.map(() => '?').join(', ');
    const updates = columns.map((column) => `${column} = excluded.${column}`).join(', ');
    await executor.execute(
      `INSERT INTO memo (${columns.join(', ')}) VALUES (${placeholders})
       ON CONFLICT(id) DO UPDATE SET ${updates}`,
      values as (string | number | null)[],
    );
  }
}
