import type { SqliteDriver } from '@/database';

export interface EncryptedBackupEnvelope {
  format: 'aimemo-encrypted';
  version: 1;
  algorithm: 'PBKDF2-AES-256-GCM';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

export interface BackupDocument {
  format_version: number;
  db_version: number;
  exported_at: number;
  checksum: string;
  tables: Record<string, Record<string, unknown>[]>;
}

const TABLE_ORDER = ['category', 'ai_models', 'memo', 'reminder', 'reminder_fires', 'category_suggestions', 'ai_agents', 'ai_prompts', 'ai_prompt_versions', 'ai_conversations', 'ai_messages', 'operation_logs', 'app_settings', 'quick_notes', 'usage_events', 'assistant_operations'];

export class DefaultBackupService {
  constructor(private readonly driver: SqliteDriver) {}

  async exportJson(): Promise<string> {
    const tables: Record<string, Record<string, unknown>[]> = {};
    for (const table of TABLE_ORDER) {
      tables[table] = await this.driver.query<Record<string, unknown>>(`SELECT * FROM ${table}`);
    }
    const meta = {
      format_version: 1,
      db_version: 2,
      exported_at: Date.now(),
      tables,
    };
    const checksum = await sha256Hex(JSON.stringify(meta));
    const document: BackupDocument = { ...meta, checksum };
    return JSON.stringify(document, null, 2);
  }

  async exportEncrypted(password: string): Promise<string> {
    if (password.length < 6) {
      throw new Error('备份密码至少需要 6 位。');
    }
    const plain = await this.exportJson();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const iterations = 210_000;
    const key = await deriveKey(password, salt, iterations);
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(plain) as BufferSource);
    const envelope: EncryptedBackupEnvelope = {
      format: 'aimemo-encrypted',
      version: 1,
      algorithm: 'PBKDF2-AES-256-GCM',
      iterations,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    };
    return JSON.stringify(envelope, null, 2);
  }

  async importEncrypted(envelopeJson: string, password: string): Promise<void> {
    const envelope = JSON.parse(envelopeJson) as EncryptedBackupEnvelope;
    if (envelope.format !== 'aimemo-encrypted' || envelope.algorithm !== 'PBKDF2-AES-256-GCM') {
      throw new Error('不支持的加密备份格式。');
    }
    try {
      const key = await deriveKey(password, base64ToBytes(envelope.salt), envelope.iterations);
      const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(envelope.iv) as BufferSource }, key, base64ToBytes(envelope.ciphertext) as BufferSource);
      await this.importJson(new TextDecoder().decode(decrypted));
    } catch {
      throw new Error('解密失败：密码错误或备份已损坏。');
    }
  }
  async importJson(json: string): Promise<void> {
    const parsed = JSON.parse(json) as BackupDocument;
    if (parsed.format_version !== 1) {
      throw new Error('备份格式版本不兼容。');
    }
    const { tables, checksum } = parsed;
    const expected = await sha256Hex(JSON.stringify({ format_version: parsed.format_version, db_version: parsed.db_version, exported_at: parsed.exported_at, tables: parsed.tables }));
    if (expected !== checksum) {
      throw new Error('备份完整性校验失败。');
    }
    await this.driver.transaction(async (executor) => {
      for (const table of [...TABLE_ORDER].reverse()) {
        await executor.execute(`DELETE FROM ${table}`);
      }
      for (const table of TABLE_ORDER) {
        const rows = tables?.[table] ?? [];
        for (const row of rows) {
          const columns = Object.keys(row);
          const placeholders = columns.map(() => '?').join(', ');
          const values = columns.map((column) => row[column] as string | number | null);
          await executor.execute(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`, values);
        }
      }
    });
  }
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
