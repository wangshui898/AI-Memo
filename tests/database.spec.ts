import path from 'node:path';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseManager } from '@/database';
import type { QueryParams, QueryResult, SqliteDriver, TransactionExecutor } from '@/database/driver';
import { DefaultMemoService } from '@/services';

class SqlJsDriver implements SqliteDriver {
  readonly kind = 'memory' as const;
  constructor(private readonly db: Database) {}

  async init(): Promise<void> {}

  async execute(statement: string, params: QueryParams = []): Promise<QueryResult> {
    this.db.run(statement, params as (string | number | null)[]);
    return { rows: [], changes: this.db.getRowsModified() };
  }

  async executeMany(statements: string[]): Promise<void> {
    for (const statement of statements) {
      await this.execute(statement);
    }
  }

  async query<T>(statement: string, params: QueryParams = []): Promise<T[]> {
    const prepared = this.db.prepare(statement);
    try {
      if (params && params.length > 0) {
        prepared.bind(params as (string | number | null)[]);
      }
      const rows: T[] = [];
      while (prepared.step()) {
        rows.push(prepared.getAsObject() as T);
      }
      return rows;
    } finally {
      prepared.free();
    }
  }

  async transaction<T>(operation: (executor: TransactionExecutor) => Promise<T>): Promise<T> {
    this.db.exec('BEGIN');
    try {
      const result = await operation(this);
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

describe('database migrations', () => {
  let SQL: SqlJsStatic;
  let manager: DatabaseManager;
  let driver: SqlJsDriver;

  beforeAll(async () => {
    SQL = await initSqlJs({
      locateFile: (file) => path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', file),
    });
    const db = new SQL.Database();
    db.exec('PRAGMA foreign_keys = ON');
    driver = new SqlJsDriver(db);
    manager = await DatabaseManager.open(driver);
  });

  afterAll(async () => {
    await manager.close();
  });

  it('creates the 12 core tables', async () => {
    const rows = await driver.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    const names = rows.map((row) => row.name);
    const expected = [
      'ai_agents',
      'ai_conversations',
      'ai_messages',
      'ai_models',
      'ai_prompts',
      'ai_prompt_versions',
      'app_settings',
      'category',
      'category_suggestions',
      'memo',
      'operation_logs',
      'reminder',
      'reminder_fires',
    ];
    for (const table of expected) {
      expect(names).toContain(table);
    }
    expect(names).toContain('schema_migrations');
  });

  it('enforces the reminder memo_id unique constraint', async () => {
    const now = Date.now();
    await driver.execute(
      `INSERT INTO memo (id, title, created_at, updated_at) VALUES ('memo-1', '测试事项', ?, ?)`,
      [now, now],
    );
    await driver.execute(
      `INSERT INTO reminder (id, memo_id, remind_at, timezone, created_at, updated_at)
       VALUES ('reminder-1', 'memo-1', ?, 'Asia/Shanghai', ?, ?)`,
      [now + 1000, now, now],
    );
    await expect(
      driver.execute(
        `INSERT INTO reminder (id, memo_id, remind_at, timezone, created_at, updated_at)
         VALUES ('reminder-2', 'memo-1', ?, 'Asia/Shanghai', ?, ?)`,
        [now + 2000, now, now],
      ),
    ).rejects.toThrow();
  });

  it('adds verified assistant operations and soft-delete fields in migration v9', async () => {
    const memoColumns = (await driver.query<{ name: string }>('PRAGMA table_info(memo)')).map((row) => row.name);
    const noteColumns = (await driver.query<{ name: string }>('PRAGMA table_info(quick_notes)')).map((row) => row.name);
    const tables = (await driver.query<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")).map((row) => row.name);
    expect(memoColumns).toContain('assistant_operation_id');
    expect(noteColumns).toEqual(expect.arrayContaining(['deleted_at', 'assistant_operation_id']));
    expect(tables).toContain('assistant_operations');
  });

  it('adds the real alarm fire history table in migration v10', async () => {
    const columns = (await driver.query<{ name: string }>('PRAGMA table_info(reminder_fires)')).map((row) => row.name);
    expect(columns).toEqual(expect.arrayContaining(['reminder_id', 'memo_id', 'title', 'scheduled_at', 'fired_at', 'repeat_rule']));
  });

  it('adds model purpose in migration v11 and treats existing rows as chat models', async () => {
    const columns = await driver.query<{ name: string; dflt_value: string | null }>('PRAGMA table_info(ai_models)');
    const purpose = columns.find((column) => column.name === 'purpose');
    expect(purpose?.dflt_value).toBe("'chat'");
    const now = Date.now();
    await driver.execute(
      `INSERT INTO ai_models (id, name, base_url, model_name, created_at, updated_at)
       VALUES ('legacy-purpose-check', '旧模型', 'https://legacy.example.test/v1', 'legacy', ?, ?)`,
      [now, now],
    );
    const rows = await driver.query<{ purpose: string }>("SELECT purpose FROM ai_models WHERE id = 'legacy-purpose-check'");
    expect(rows[0]?.purpose).toBe('chat');
  });

  it('adds advance and delayed reminder offsets in migration v12 with zero defaults', async () => {
    const columns = await driver.query<{ name: string; dflt_value: string | null }>('PRAGMA table_info(memo)');
    const before = columns.find((column) => column.name === 'remind_before_minutes');
    const after = columns.find((column) => column.name === 'remind_after_minutes');
    expect(before?.dflt_value).toBe('0');
    expect(after?.dflt_value).toBe('0');
    const now = Date.now();
    await driver.execute(
      `INSERT INTO memo (id, title, created_at, updated_at) VALUES ('legacy-offset-check', '旧事项', ?, ?)`,
      [now, now],
    );
    const rows = await driver.query<{ remind_before_minutes: number; remind_after_minutes: number }>("SELECT remind_before_minutes, remind_after_minutes FROM memo WHERE id = 'legacy-offset-check'");
    expect(rows[0]).toEqual({ remind_before_minutes: 0, remind_after_minutes: 0 });
  });

  it('adds nullable per-reminder ring count in migration v13', async () => {
    const columns = await driver.query<{ name: string; dflt_value: string | null }>('PRAGMA table_info(reminder)');
    const ringCount = columns.find((column) => column.name === 'ring_count');
    expect(ringCount).toBeTruthy();
    expect(ringCount?.dflt_value).toBeNull();
  });

  it('adds nullable quick-note categories in migration v14 and clears them when a category is deleted', async () => {
    const columns = await driver.query<{ name: string; dflt_value: string | null }>('PRAGMA table_info(quick_notes)');
    const categoryId = columns.find((column) => column.name === 'category_id');
    expect(categoryId?.dflt_value).toBeNull();
    const now = Date.now();
    await driver.execute("INSERT INTO category (id, name, created_at) VALUES ('note-category-v14', '工作', ?)", [now]);
    await driver.execute(
      'INSERT INTO quick_notes (id, title, content, created_at, updated_at, category_id) VALUES (?, ?, ?, ?, ?, ?)',
      ['note-category-check', '便签归类', '', now, now, 'note-category-v14'],
    );
    await driver.execute("DELETE FROM category WHERE id = 'note-category-v14'");
    const rows = await driver.query<{ category_id: string | null }>("SELECT category_id FROM quick_notes WHERE id = 'note-category-check'");
    expect(rows[0]?.category_id).toBeNull();
  });

  it('adds nullable assistant message metadata in migration v15', async () => {
    const columns = await driver.query<{ name: string; dflt_value: string | null }>('PRAGMA table_info(ai_messages)');
    const metadata = columns.find((column) => column.name === 'metadata');
    expect(metadata).toBeTruthy();
    expect(metadata?.dflt_value).toBeNull();
  });
});

describe('memo service', () => {
  let SQL: SqlJsStatic;
  let manager: DatabaseManager;
  let service: DefaultMemoService;

  beforeAll(async () => {
    SQL = await initSqlJs({
      locateFile: (file) => path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', file),
    });
    const db = new SQL.Database();
    db.exec('PRAGMA foreign_keys = ON');
    manager = await DatabaseManager.open(new SqlJsDriver(db));
    service = new DefaultMemoService(manager.getDriver());
  });

  afterAll(async () => {
    await manager.close();
  });

  it('creates, updates, lists and completes a memo', async () => {
    const created = await service.create({
      title: '下午 3 点去超市',
      remarks: '牛奶和鸡蛋',
      priority: 'important',
    });
    expect(created.title).toBe('下午 3 点去超市');
    expect(created.status).toBe('active');

    const updated = await service.update(created.id, { content: '采购清单' });
    expect(updated?.content).toBe('采购清单');

    const listed = await service.list({ search: '超市' });
    expect(listed).toHaveLength(1);

    const completed = await service.complete(created.id);
    expect(completed?.status).toBe('completed');
    expect(completed?.completedAt).not.toBeNull();
  });
});
