import { Capacitor } from '@capacitor/core';
import type { SqliteDriver } from './driver';
import { migrations } from './migrations';

const SCHEMA_MIGRATIONS_TABLE = 'schema_migrations';

export class DatabaseManager {
  private constructor(private readonly driver: SqliteDriver) {}

  static async open(driver: SqliteDriver): Promise<DatabaseManager> {
    await driver.init();
    const manager = new DatabaseManager(driver);
    await manager.migrate();
    return manager;
  }

  static async createDriver(): Promise<SqliteDriver> {
    if (Capacitor.isNativePlatform()) {
      const { CapacitorDriver } = await import('./capacitorDriver');
      return new CapacitorDriver();
    }
    const { WebSqliteDriver } = await import('./webSqliteDriver');
    const driver = new WebSqliteDriver();
    await driver.init();
    return driver;
  }

  async migrate(): Promise<void> {
    await this.driver.execute(
      `CREATE TABLE IF NOT EXISTS ${SCHEMA_MIGRATIONS_TABLE} (
        version INTEGER PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at INTEGER NOT NULL
      )`,
    );
    const applied = await this.driver.query<{ version: number }>(
      `SELECT version FROM ${SCHEMA_MIGRATIONS_TABLE} ORDER BY version`,
    );
    const appliedVersions = new Set(applied.map((row) => Number(row.version)));
    for (const migration of migrations) {
      if (appliedVersions.has(migration.version)) {
        continue;
      }
      await this.driver.transaction(async (executor) => {
        for (const statement of migration.statements) {
          await executor.execute(statement);
        }
        await executor.execute(
          `INSERT INTO ${SCHEMA_MIGRATIONS_TABLE} (version, checksum, applied_at) VALUES (?, ?, ?)`,
          [migration.version, 'migration', Date.now()],
        );
      });
    }
  }

  getDriver(): SqliteDriver {
    return this.driver;
  }

  async close(): Promise<void> {
    await this.driver.close();
  }
}
