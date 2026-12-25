import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
import type { QueryParams, QueryResult, SqliteDriver, TransactionExecutor } from './driver';

export class CapacitorDriver implements SqliteDriver {
  readonly kind = 'native' as const;
  private readonly connection: SQLiteConnection;
  private db: SQLiteDBConnection | null = null;

  constructor(private readonly databaseName = 'ai_memo') {
    this.connection = new SQLiteConnection(CapacitorSQLite);
  }

  async init(): Promise<void> {
    const platform = Capacitor.getPlatform();
    if (platform === 'web') {
      throw new Error('CapacitorDriver 只能在 Android 原生环境使用，Web 开发请使用 MemoryDriver。');
    }
    const existing = await this.connection.isConnection(this.databaseName, false);
    const db = existing.result
      ? await this.connection.retrieveConnection(this.databaseName, false)
      : await this.connection.createConnection(this.databaseName, false, 'no-encryption', 1, false);
    await db.open();
    await db.execute('PRAGMA foreign_keys = ON', false);
    this.db = db;
  }

  async execute(statement: string, params: QueryParams = []): Promise<QueryResult> {
    const db = this.requireDb();
    const result = await db.run(statement, params ?? []);
    return { rows: [], changes: result.changes?.changes ?? 0 };
  }

  async executeMany(statements: string[]): Promise<void> {
    const db = this.requireDb();
    for (const statement of statements) {
      await db.execute(statement);
    }
  }

  async query<T>(statement: string, params: QueryParams = []): Promise<T[]> {
    const db = this.requireDb();
    const result = await db.query(statement, params ?? []);
    return (result.values ?? []) as T[];
  }

  async transaction<T>(operation: (executor: TransactionExecutor) => Promise<T>): Promise<T> {
    const db = this.requireDb();
    await db.beginTransaction();
    try {
      const result = await operation({
        execute: async (statement, params) => {
          // 已在显式事务内，禁止插件再自动包一层事务
          const run = await db.run(statement, params ?? [], false);
          return { rows: [], changes: run.changes?.changes ?? 0 };
        },
        query: async <T>(statement: string, params?: QueryParams): Promise<T[]> => {
          const rows = await db.query(statement, params ?? []);
          return (rows.values ?? []) as T[];
        },
      });
      await db.commitTransaction();
      return result;
    } catch (error) {
      try {
        await db.rollbackTransaction();
      } catch {
        // 保留原始异常
      }
      throw error;
    }
  }

  async close(): Promise<void> {
    if (!this.db) {
      return;
    }
    await this.connection.closeConnection(this.databaseName, false);
    this.db = null;
  }

  private requireDb(): SQLiteDBConnection {
    if (!this.db) {
      throw new Error('数据库尚未初始化。');
    }
    return this.db;
  }
}
