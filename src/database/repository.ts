import type { QueryParams, SqliteDriver, TransactionExecutor } from './driver';

export interface Repository<T extends { id: string }> {
  findById(id: string): Promise<T | null>;
  find(where?: string, params?: QueryParams): Promise<T[]>;
  create(record: T): Promise<T>;
  update(id: string, patch: Partial<T>): Promise<T | null>;
  remove(id: string): Promise<boolean>;
}

export class BaseRepository<T extends { id: string }> implements Repository<T> {
  constructor(
    protected readonly driver: SqliteDriver,
    protected readonly tableName: string,
  ) {}

  async findById(id: string): Promise<T | null> {
    const rows = await this.driver.query<T>(
      `SELECT * FROM ${this.tableName} WHERE id = ? LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  async find(where = '1 = 1', params: QueryParams = []): Promise<T[]> {
    return this.driver.query<T>(`SELECT * FROM ${this.tableName} WHERE ${where}`, params);
  }

  async create(record: T): Promise<T> {
    const keys = Object.keys(record);
    const columns = keys.join(', ');
    const placeholders = keys.map(() => '?').join(', ');
    const values = keys.map((key) => record[key as keyof T] as string | number | null);
    await this.driver.execute(
      `INSERT INTO ${this.tableName} (${columns}) VALUES (${placeholders})`,
      values,
    );
    return record;
  }

  async update(id: string, patch: Partial<T>): Promise<T | null> {
    const current = await this.findById(id);
    if (!current) {
      return null;
    }
    const entries = Object.entries(patch).filter(([key]) => key !== 'id');
    if (entries.length === 0) {
      return current;
    }
    const assignments = entries.map(([key]) => `${key} = ?`).join(', ');
    const values = entries.map(([, value]) => value as string | number | null);
    await this.driver.execute(
      `UPDATE ${this.tableName} SET ${assignments} WHERE id = ?`,
      [...values, id],
    );
    return this.findById(id);
  }

  async remove(id: string): Promise<boolean> {
    const result = await this.driver.execute(`DELETE FROM ${this.tableName} WHERE id = ?`, [id]);
    return (result.changes ?? 0) > 0;
  }
}

export async function runInTransaction<T>(
  driver: SqliteDriver,
  operation: (executor: TransactionExecutor) => Promise<T>,
): Promise<T> {
  return driver.transaction(operation);
}
