import type { SqliteDriver } from '@/database';

export interface BackupDocument {
  format_version: number;
  db_version: number;
  exported_at: number;
  checksum: string;
  tables: Record<string, Record<string, unknown>[]>;
}

const TABLE_ORDER = ['category', 'ai_models', 'memo', 'reminder', 'category_suggestions', 'ai_agents', 'ai_prompts', 'ai_prompt_versions', 'ai_conversations', 'ai_messages', 'operation_logs', 'app_settings'];

export class DefaultBackupService {
  constructor(private readonly driver: SqliteDriver) {}

  async exportJson(): Promise<string> {
    const tables: Record<string, Record<string, unknown>[]> = {};
    for (const table of TABLE_ORDER) {
      tables[table] = await this.driver.query<Record<string, unknown>>(`SELECT * FROM ${table}`);
    }
    const meta = {
      format_version: 1,
      db_version: 2,
      exported_at: Date.now(),
      tables,
    };
    const checksum = await sha256Hex(JSON.stringify(meta));
    const document: BackupDocument = { ...meta, checksum };
    return JSON.stringify(document, null, 2);
  }

  async importJson(json: string): Promise<void> {
    const parsed = JSON.parse(json) as BackupDocument;
    if (parsed.format_version !== 1) {
      throw new Error('备份格式版本不兼容。');
    }
    const { tables, checksum } = parsed;
    const expected = await sha256Hex(JSON.stringify({ format_version: parsed.format_version, db_version: parsed.db_version, exported_at: parsed.exported_at, tables: parsed.tables }));
    if (expected !== checksum) {
      throw new Error('备份完整性校验失败。');
    }
    await this.driver.transaction(async (executor) => {
      for (const table of [...TABLE_ORDER].reverse()) {
        await executor.execute(`DELETE FROM ${table}`);
      }
      for (const table of TABLE_ORDER) {
        const rows = tables?.[table] ?? [];
        for (const row of rows) {
          const columns = Object.keys(row);
          const placeholders = columns.map(() => '?').join(', ');
          const values = columns.map((column) => row[column] as string | number | null);
          await executor.execute(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`, values);
        }
      }
    });
  }
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}