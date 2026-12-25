import type { QueryParams, QueryResult, SqliteDriver, TransactionExecutor } from './driver';

type Row = Record<string, string | number | null>;

interface MemoryTable {
  columns: string[];
  rows: Row[];
}

/**
 * 浏览器开发与单元测试使用的进程内驱动。
 *
 * 它只用于开发和自动化测试，不参与 Android 应用运行时的数据持久化。
 * 真机与发布构建始终通过 CapacitorDriver 使用原生 SQLite。
 */
export class MemoryDriver implements SqliteDriver {
  readonly kind = 'memory' as const;
  private tables = new Map<string, MemoryTable>();

  async init(): Promise<void> {}

  async execute(statement: string, params: QueryParams = []): Promise<QueryResult> {
    const normalized = statement.trim().replace(/\s+/g, ' ');
    if (/^insert\s+into/i.test(normalized)) {
      return this.insert(normalized, params);
    }
    if (/^create\s+table/i.test(normalized)) {
      return this.createTable(normalized);
    }
    if (/^create\s+(unique\s+)?index/i.test(normalized)) {
      return { rows: [] };
    }
    if (/^pragma/i.test(normalized)) {
      return { rows: [] };
    }
    if (/^select/i.test(normalized)) {
      return { rows: await this.query<Row>(statement, params) };
    }
    if (/^update/i.test(normalized)) {
      const rows = await this.query<Row>(statement, params);
      return { rows, changes: rows.length };
    }
    if (/^delete/i.test(normalized)) {
      const rows = await this.query<Row>(statement, params);
      return { rows, changes: rows.length };
    }
    return { rows: [] };
  }

  async executeMany(statements: string[]): Promise<void> {
    for (const statement of statements) {
      await this.execute(statement);
    }
  }

  async query<T>(_statement: string, _params: QueryParams = []): Promise<T[]> {
    return [] as T[];
  }

  async transaction<T>(operation: (executor: TransactionExecutor) => Promise<T>): Promise<T> {
    return operation({
      execute: (statement, params) => this.execute(statement, params),
      query: (statement, params) => this.query(statement, params),
    });
  }

  async close(): Promise<void> {
    this.tables.clear();
  }

  private createTable(statement: string): QueryResult {
    const match = statement.match(/^create\s+table\s+(?:if\s+not\s+exists\s+)?([a-z_]+)\s*\(/i);
    const name = match?.[1];
    if (!name) {
      return { rows: [] };
    }
    const body = statement.slice(statement.indexOf('(') + 1);
    const columns = body
      .split(',')
      .map((part) => part.trim().split(/\s+/)[0] ?? '')
      .filter(Boolean);
    this.tables.set(name, { columns, rows: [] });
    return { rows: [] };
  }

  private insert(statement: string, params: QueryParams): QueryResult {
    const match = statement.match(/^insert\s+into\s+([a-z_]+)/i);
    const name = match?.[1];
    const table = name ? this.tables.get(name) : undefined;
    if (!table) {
      throw new Error(`MemoryDriver: unknown table ${name ?? ''}`);
    }
    const columns = table.columns;
    const row: Row = {};
    columns.forEach((column, index) => {
      row[column] = params?.[index] ?? null;
    });
    table.rows.push(row);
    return { rows: [], changes: 1 };
  }
}
