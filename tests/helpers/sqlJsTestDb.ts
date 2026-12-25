import path from 'node:path';
import initSqlJs, { type Database } from 'sql.js';
import { DatabaseManager } from '@/database';
import type { QueryParams, QueryResult, SqliteDriver, TransactionExecutor } from '@/database/driver';

export class SqlJsDriver implements SqliteDriver {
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

export async function createTestDatabase(): Promise<{ manager: DatabaseManager; driver: SqlJsDriver }> {
  const SQL = await initSqlJs({
    locateFile: (file) => path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', file),
  });
  const db = new SQL.Database();
  db.exec('PRAGMA foreign_keys = ON');
  const driver = new SqlJsDriver(db);
  const manager = await DatabaseManager.open(driver);
  return { manager, driver };
}