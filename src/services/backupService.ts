import type { SqliteDriver } from '@/database';
import { iconBridge, type IconStyle } from '@/native/iconBridge';
import { reminderBridge } from '@/native/reminderBridge';
import { PREFERENCES_STORAGE_KEY } from '@/stores/preferences';
import { createBackupFileName, type BackupScope } from '@/utils/backupNaming';
import { DefaultReminderService } from './reminderService';
import { DefaultSettingsService } from './settingsService';

export interface EncryptedBackupEnvelope {
  format: 'aimemo-encrypted';
  version: 1;
  algorithm: 'PBKDF2-AES-256-GCM';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

/** 旧版全量备份格式，继续支持导入，兼容旧文件。 */
export interface BackupDocument {
  format_version: number;
  db_version: number;
  exported_at: number;
  checksum: string;
  tables: Record<string, Record<string, unknown>[]>;
}

export interface ConfigBackupPayload {
  preferences: Record<string, unknown> | null;
  appIcon: IconStyle;
  appSettings: Record<string, string>;
}

export interface ConfigBackupDocument {
  format: 'aimemo-config';
  format_version: 1;
  exported_at: number;
  checksum: string;
  config: ConfigBackupPayload;
}

export interface DataBackupDocument {
  format: 'aimemo-data';
  format_version: 1;
  db_version: number;
  exported_at: number;
  checksum: string;
  tables: Record<string, Record<string, unknown>[]>;
}

export interface ScopedBackupExport {
  scope: BackupScope;
  fileName: string;
  encrypted: boolean;
  json: string;
}

export interface ScopedBackupImport {
  scope: BackupScope | 'legacy';
}

const TABLE_ORDER = ['category', 'ai_models', 'memo', 'reminder', 'reminder_fires', 'category_suggestions', 'ai_agents', 'ai_prompts', 'ai_prompt_versions', 'ai_conversations', 'ai_messages', 'operation_logs', 'app_settings', 'quick_notes', 'usage_events', 'assistant_operations'];
export const DATA_TABLES = ['category', 'memo', 'reminder', 'reminder_fires', 'category_suggestions', 'ai_conversations', 'ai_messages', 'operation_logs', 'quick_notes', 'usage_events', 'assistant_operations'];
export const CONFIG_SETTING_KEYS = [
  'backup.local_directory',
  'backup.automation.v1',
  'alarm.settings.v1',
  'category.custom_icons.v1',
  'speech.input.settings.v1',
  'webdav.config',
  'prompt.remote.config.v1',
  'classification.keyword_weight',
  'classification.model_weight',
  'classification.rule_weight',
  'classification.high_threshold',
  'classification.low_threshold',
  'classification.countdown_seconds',
  'operation.undo_window_minutes',
  'memo.manual_order_enabled',
  'update.accelerator_prefix',
];
export const DEFAULT_LOCAL_BACKUP_DIRECTORY = 'AI-Memo';

export function normalizeLocalBackupDirectory(value: string): string {
  const parts = value.replace(/\\/g, '/').split('/').map((part) => part.trim()).filter(Boolean);
  if (!parts.length) throw new Error('本地备份目录不能为空。');
  if (parts.length > 6 || parts.some((part) => part === '.' || part === '..' || /[:*?"<>|\u0000-\u001f]/.test(part))) {
    throw new Error('本地备份目录格式不正确，请使用 Downloads 下的普通子目录名称。');
  }
  const normalized = parts.join('/');
  if (normalized.length > 80) throw new Error('本地备份目录不能超过 80 个字符。');
  return normalized;
}

interface StoredWebdavMetadata { password?: unknown; [key: string]: unknown }

function sanitizeWebdavMetadata(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as StoredWebdavMetadata;
    if (!parsed || typeof parsed !== 'object') return raw;
    return JSON.stringify({
      baseUrl: parsed.baseUrl ?? '', username: parsed.username ?? '',
      remoteDir: parsed.remoteDir ?? 'ai-memo', autoBackupEnabled: Boolean(parsed.autoBackupEnabled),
    });
  } catch { return raw; }
}

function validIconStyle(value: unknown): IconStyle {
  return value === 'default' || value === 'brain' || value === 'glow' ? value : iconBridge.getStyle();
}

export class DefaultBackupService {
  private readonly settings: DefaultSettingsService;

  constructor(private readonly driver: SqliteDriver) {
    this.settings = new DefaultSettingsService(driver);
  }

  async getLocalBackupDirectory(): Promise<string> {
    const saved = await this.settings.get('backup.local_directory');
    try { return normalizeLocalBackupDirectory(saved || DEFAULT_LOCAL_BACKUP_DIRECTORY); }
    catch { return DEFAULT_LOCAL_BACKUP_DIRECTORY; }
  }

  async setLocalBackupDirectory(value: string): Promise<string> {
    const normalized = normalizeLocalBackupDirectory(value);
    await this.settings.set('backup.local_directory', normalized);
    return normalized;
  }

  /** 旧版全量导出：仍然保留以兼容历史测试/工具，界面使用配置/数据分区备份。 */
  async exportJson(): Promise<string> {
    const tables: Record<string, Record<string, unknown>[]> = {};
    for (const table of TABLE_ORDER) {
      const rows = await this.driver.query<Record<string, unknown>>(`SELECT * FROM ${table}`);
      tables[table] = table === 'app_settings'
        ? rows.map((row) => row.key === 'webdav.config' && typeof row.value === 'string' ? { ...row, value: sanitizeWebdavMetadata(row.value) } : row)
        : rows;
    }
    const meta = { format_version: 1, db_version: 2, exported_at: Date.now(), tables };
    const checksum = await sha256Hex(JSON.stringify(meta));
    const document: BackupDocument = { ...meta, checksum };
    return JSON.stringify(document, null, 2);
  }

  async exportEncrypted(password: string): Promise<string> {
    return encryptString(await this.exportJson(), password);
  }

  async importEncrypted(envelopeJson: string, password: string): Promise<void> {
    let plain: string;
    try { plain = await decryptString(envelopeJson, password); }
    catch { throw new Error('解密失败：密码错误或备份已损坏。'); }
    await this.importJson(plain);
  }

  async importJson(json: string): Promise<void> {
    const parsed = JSON.parse(json) as BackupDocument;
    if (parsed.format_version !== 1 || !parsed.tables) throw new Error('备份格式版本不兼容。');
    const expected = await sha256Hex(JSON.stringify({ format_version: parsed.format_version, db_version: parsed.db_version, exported_at: parsed.exported_at, tables: parsed.tables }));
    if (expected !== parsed.checksum) throw new Error('备份完整性校验失败。');
    const oldReminderIds = await this.reminderIds();
    await this.driver.transaction(async (executor) => {
      for (const table of [...TABLE_ORDER].reverse()) await executor.execute(`DELETE FROM ${table}`);
      for (const table of TABLE_ORDER) {
        for (const row of parsed.tables?.[table] ?? []) await insertRow(executor, table, row);
      }
    });
    await this.rescheduleAfterRestore(oldReminderIds);
  }

  async exportScopedBackup(scope: BackupScope, password = ''): Promise<ScopedBackupExport> {
    const encrypted = password.length > 0;
    if (encrypted && password.length < 6) throw new Error('备份密码至少需要 6 位。');
    const fileName = createBackupFileName(scope, encrypted);
    const plain = scope === 'config' ? await this.exportConfigJson() : await this.exportDataJson();
    return { scope, fileName, encrypted, json: encrypted ? await encryptString(plain, password) : plain };
  }

  async exportConfigJson(): Promise<string> {
    const placeholders = CONFIG_SETTING_KEYS.map(() => '?').join(', ');
    const rows = await this.driver.query<{ key: string; value: string }>(`SELECT key, value FROM app_settings WHERE key IN (${placeholders})`, CONFIG_SETTING_KEYS);
    const appSettings = Object.fromEntries(rows.map((row) => [row.key, row.key === 'webdav.config' ? sanitizeWebdavMetadata(row.value) : row.value]));
    let preferences: Record<string, unknown> | null = null;
    if (typeof localStorage !== 'undefined') {
      try {
        const parsed = JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) || 'null') as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) preferences = parsed as Record<string, unknown>;
      } catch { preferences = null; }
    }
    const meta = {
      format: 'aimemo-config' as const, format_version: 1 as const, exported_at: Date.now(),
      config: { preferences, appIcon: iconBridge.getStyle(), appSettings },
    };
    const document: ConfigBackupDocument = { ...meta, checksum: await sha256Hex(JSON.stringify(meta)) };
    return JSON.stringify(document, null, 2);
  }

  async exportDataJson(): Promise<string> {
    const tables: Record<string, Record<string, unknown>[]> = {};
    for (const table of DATA_TABLES) tables[table] = await this.driver.query<Record<string, unknown>>(`SELECT * FROM ${table}`);
    const meta = { format: 'aimemo-data' as const, format_version: 1 as const, db_version: 15, exported_at: Date.now(), tables };
    const document: DataBackupDocument = { ...meta, checksum: await sha256Hex(JSON.stringify(meta)) };
    return JSON.stringify(document, null, 2);
  }

  /** 恢复自动识别配置/数据及加密格式；expectedScope 用于阻止在错误面板导入。 */
  async importBackup(json: string, password = '', expectedScope?: BackupScope): Promise<ScopedBackupImport> {
    let plain = json;
    let outer: { format?: string };
    try { outer = JSON.parse(json) as { format?: string }; }
    catch { throw new Error('备份文件不是合法 JSON。'); }
    if (outer.format === 'aimemo-encrypted') {
      if (!password) throw new Error('这是加密备份，请输入导出时设置的备份密码。');
      try { plain = await decryptString(json, password); }
      catch { throw new Error('解密失败：密码错误或备份已损坏。'); }
    }
    let parsed: ConfigBackupDocument | DataBackupDocument | BackupDocument;
    try { parsed = JSON.parse(plain) as ConfigBackupDocument | DataBackupDocument | BackupDocument; }
    catch { throw new Error('解密后的备份内容已损坏。'); }
    if ('format' in parsed && parsed.format === 'aimemo-config') {
      if (expectedScope === 'data') throw new Error('这是配置备份，请到“配置备份与恢复”中导入。');
      await this.importConfig(parsed);
      return { scope: 'config' };
    }
    if ('format' in parsed && parsed.format === 'aimemo-data') {
      if (expectedScope === 'config') throw new Error('这是数据备份，请到“数据备份与恢复”中导入。');
      await this.importData(parsed);
      return { scope: 'data' };
    }
    if (parsed.format_version === 1 && 'tables' in parsed && parsed.tables) {
      if (expectedScope === 'config') throw new Error('这是旧版全量备份，请到“数据备份与恢复”中导入。');
      await this.importJson(plain);
      return { scope: 'legacy' };
    }
    throw new Error('不支持的备份文件格式。');
  }

  private async importConfig(parsed: ConfigBackupDocument): Promise<void> {
    const expected = await sha256Hex(JSON.stringify({ format: parsed.format, format_version: parsed.format_version, exported_at: parsed.exported_at, config: parsed.config }));
    if (expected !== parsed.checksum) throw new Error('配置备份完整性校验失败。');
    const entries = Object.entries(parsed.config?.appSettings ?? {}).filter(([key, value]) => CONFIG_SETTING_KEYS.includes(key) && typeof value === 'string');
    const placeholders = CONFIG_SETTING_KEYS.map(() => '?').join(', ');
    await this.driver.transaction(async (executor) => {
      await executor.execute(`DELETE FROM app_settings WHERE key IN (${placeholders})`, CONFIG_SETTING_KEYS);
      const now = Date.now();
      for (const [key, raw] of entries) {
        const value = key === 'webdav.config' ? sanitizeWebdavMetadata(raw) : raw;
        await executor.execute('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)', [key, value, now]);
      }
    });
    if (typeof localStorage !== 'undefined') {
      if (parsed.config?.preferences && typeof parsed.config.preferences === 'object' && !Array.isArray(parsed.config.preferences)) {
        localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(parsed.config.preferences));
      } else {
        localStorage.removeItem(PREFERENCES_STORAGE_KEY);
      }
    }
    await iconBridge.setIcon(validIconStyle(parsed.config?.appIcon));
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('aimemo:config-changed'));
  }

  private async importData(parsed: DataBackupDocument): Promise<void> {
    const expected = await sha256Hex(JSON.stringify({ format: parsed.format, format_version: parsed.format_version, db_version: parsed.db_version, exported_at: parsed.exported_at, tables: parsed.tables }));
    if (expected !== parsed.checksum) throw new Error('数据备份完整性校验失败。');
    const oldReminderIds = await this.reminderIds();
    await this.driver.transaction(async (executor) => {
      for (const table of [...DATA_TABLES].reverse()) await executor.execute(`DELETE FROM ${table}`);
      for (const table of DATA_TABLES) {
        for (const row of parsed.tables?.[table] ?? []) await insertRow(executor, table, row);
      }
    });
    await this.rescheduleAfterRestore(oldReminderIds);
  }

  private async reminderIds(): Promise<string[]> {
    return (await this.driver.query<{ id: string }>('SELECT id FROM reminder')).map((row) => row.id);
  }

  private async rescheduleAfterRestore(oldReminderIds: string[]): Promise<void> {
    for (const id of oldReminderIds) { try { await reminderBridge.cancel(id); } catch { /* 旧原生任务取消失败不撤销已恢复的数据 */ } }
    try { await new DefaultReminderService(this.driver).reconcile(Date.now(), { includeScheduled: true }); } catch { /* 提醒补偿失败时保留已恢复数据，可在闹钟页重试 */ }
  }
}

async function insertRow(executor: { execute(statement: string, params?: (string | number | null)[]): Promise<unknown> }, table: string, row: Record<string, unknown>): Promise<void> {
  const columns = Object.keys(row);
  if (!columns.length || columns.some((column) => !/^[a-z_][a-z0-9_]*$/i.test(column))) return;
  const placeholders = columns.map(() => '?').join(', ');
  const values = columns.map((column) => {
    const value = row[column];
    return typeof value === 'boolean' ? (value ? 1 : 0) : value as string | number | null;
  });
  await executor.execute(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`, values);
}

async function encryptString(plain: string, password: string): Promise<string> {
  if (password.length < 6) throw new Error('备份密码至少需要 6 位。');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iterations = 210_000;
  const key = await deriveKey(password, salt, iterations);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(plain) as BufferSource);
  const envelope: EncryptedBackupEnvelope = {
    format: 'aimemo-encrypted', version: 1, algorithm: 'PBKDF2-AES-256-GCM', iterations,
    salt: bytesToBase64(salt), iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
  return JSON.stringify(envelope, null, 2);
}

async function decryptString(envelopeJson: string, password: string): Promise<string> {
  const envelope = JSON.parse(envelopeJson) as EncryptedBackupEnvelope;
  if (envelope.format !== 'aimemo-encrypted' || envelope.algorithm !== 'PBKDF2-AES-256-GCM') throw new Error('不支持的加密备份格式。');
  const key = await deriveKey(password, base64ToBytes(envelope.salt), envelope.iterations);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(envelope.iv) as BufferSource }, key, base64ToBytes(envelope.ciphertext) as BufferSource);
  return new TextDecoder().decode(decrypted);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}
