import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseManager, WebSqliteDriver } from '@/database';
import { DefaultMemoService } from '@/services';

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe('browser WebSqliteDriver', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('runs migrations and persists SQLite bytes across reopen', async () => {
    const wasmPath = () => path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
    const first = new WebSqliteDriver(wasmPath);
    await first.init();
    const manager = await DatabaseManager.open(first);
    const service = new DefaultMemoService(manager.getDriver());
    await service.create({ title: '浏览器持久化测试' });
    await manager.close();

    const second = new WebSqliteDriver(wasmPath);
    await second.init();
    const reopened = await DatabaseManager.open(second);
    const rows = await new DefaultMemoService(reopened.getDriver()).list();
    expect(rows.map((item) => item.title)).toEqual(['浏览器持久化测试']);
    await reopened.close();
  });
});