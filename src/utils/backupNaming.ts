export type BackupScope = 'config' | 'data';

function pad(value: number): string { return String(value).padStart(2, '0'); }

export function backupTimestamp(date = new Date()): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function createBackupFileName(scope: BackupScope, encrypted = false, date = new Date()): string {
  return `ai-memo-${scope}-${backupTimestamp(date)}${encrypted ? '-encrypted' : ''}.json`;
}

export function backupFileNameFormat(scope: BackupScope, encrypted = false): string {
  return `ai-memo-${scope}-YYYYMMDD-HHmmss${encrypted ? '-encrypted' : ''}.json`;
}

export interface BackupFileInfo {
  scope: BackupScope;
  encrypted: boolean;
  timestamp: number | null;
}

export function parseBackupFileName(fileName: string): BackupFileInfo | null {
  const match = fileName.match(/^ai-memo-(config|data)-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(-encrypted)?\.json$/);
  if (!match) return null;
  const [, scope, year, month, day, hour, minute, second, encrypted] = match;
  const timestamp = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)).getTime();
  return { scope: scope as BackupScope, encrypted: Boolean(encrypted), timestamp: Number.isFinite(timestamp) ? timestamp : null };
}
