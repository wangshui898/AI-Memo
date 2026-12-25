import type { SqliteDriver } from '@/database';

const DEFAULTS: Record<string, string> = {
  'classification.keyword_weight': '0.4',
  'classification.model_weight': '0.4',
  'classification.rule_weight': '0.2',
  'classification.high_threshold': '0.8',
  'classification.low_threshold': '0.6',
  'classification.countdown_seconds': '5',
  'operation.undo_window_minutes': '5',
};

export class DefaultSettingsService {
  constructor(private readonly driver: SqliteDriver) {}

  async get(key: string): Promise<string | null> {
    const rows = await this.driver.query<{ value: string }>('SELECT value FROM app_settings WHERE key = ? LIMIT 1', [key]);
    if (rows[0]) {
      return rows[0].value;
    }
    return DEFAULTS[key] ?? null;
  }

  async getNumber(key: string, fallback: number): Promise<number> {
    const raw = await this.get(key);
    const parsed = raw === null ? fallback : Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  async set(key: string, value: string | number): Promise<void> {
    await this.driver.execute(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, String(value), Date.now()],
    );
  }
}