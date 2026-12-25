import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { QueryParams, QueryResult, SqliteDriver, TransactionExecutor } from './driver';

const STORAGE_KEY = 'aimemo.sqlite.v1';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/**
 * 浏览器开发/预览使用的 SQLite WASM 驱动。
 * 数据仍由 SQLite 管理，并序列化到 localStorage 以便刷新后继续验证。
 * Android 真机始终使用 CapacitorDriver 的原生 SQLite 文件。
 */
export class WebSqliteDriver implements SqliteDriver {
  readonly kind = 'wasm' as const;
  private db: Database | null = null;
  private inTransaction = false;

  constructor(private readonly wasmLocator: () => string = () => wasmUrl) {}

  async init(): Promise<void> {
    if (this.db) {
      return;
    }
    const SQL: SqlJsStatic = await initSqlJs({ locateFile: this.wasmLocator });
    const persisted = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    this.db = persisted ? new SQL.Database(base64ToBytes(persisted)) : new SQL.Database();
    this.db.exec('PRAGMA foreign_keys = ON');
  }

  async execute(statement: string, params: QueryParams = []): Promise<QueryResult> {
    const db = this.requireDb();
    db.run(statement, params ?? []);
    const changes = db.getRowsModified();
    if (!this.inTransaction) {
      this.persist();
    }
    return { rows: [], changes };
  }

  async executeMany(statements: string[]): Promise<void> {
    const db = this.requireDb();
    db.exec(statements.join(';\n'));
    if (!this.inTransaction) {
      this.persist();
    }
  }

  async query<T>(statement: string, params: QueryParams = []): Promise<T[]> {
    const prepared = this.requireDb().prepare(statement);
    try {
      if (params && params.length > 0) {
        prepared.bind(params);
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
    const db = this.requireDb();
    db.exec('BEGIN');
    this.inTransaction = true;
    try {
      const result = await operation(this);
      db.exec('COMMIT');
      this.inTransaction = false;
      this.persist();
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      this.inTransaction = false;
      throw error;
    }
  }

  async close(): Promise<void> {
    if (this.db) {
      this.persist();
      this.db.close();
      this.db = null;
    }
  }

  private requireDb(): Database {
    if (!this.db) {
      throw new Error('浏览器 SQLite 数据库尚未初始化。');
    }
    return this.db;
  }

  private persist(): void {
    if (typeof localStorage === 'undefined' || !this.db) {
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, bytesToBase64(this.db.export()));
    } catch {
      console.warn('浏览器 SQLite 数据无法写入 localStorage，当前会话仍可继续使用。');
    }
  }
}