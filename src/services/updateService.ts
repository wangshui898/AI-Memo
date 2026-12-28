import type { SqliteDriver } from '@/database';
import {
  appUpdaterBridge,
  type AppUpdaterTransport,
  type DownloadedUpdate,
  type InstalledAppInfo,
  type UpdateDownloadProgress,
  type UpdateInstallResult,
} from '@/native/appUpdaterBridge';
import { DefaultSettingsService } from './settingsService';

export const UPDATE_ACCELERATOR_SETTING_KEY = 'update.accelerator_prefix';
export const UPDATE_STATE_SETTING_KEY = 'update.state.v1';
export const UPDATE_MAJOR_SNOOZE_SETTING_KEY = 'update.major_snooze_until';
export const UPDATE_MAJOR_SNOOZE_DAYS = 7;
export const UPDATE_REPOSITORY = 'wangshui898/AI-Memo';
export const UPDATE_OFFICIAL_MANIFEST_URL = `https://github.com/${UPDATE_REPOSITORY}/releases/latest/download/update.json`;
export const DEFAULT_UPDATE_ACCELERATOR = 'https://ghproxy.com/';
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:\.\d+)?$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;
const MAX_UPDATE_NOTES_LENGTH = 10_000;

export interface UpdateManifest {
  versionCode: number;
  versionName: string;
  apkFile: string;
  sha256: string;
  size: number;
  publishedAt: number;
  notes: string;
  majorUpdate: boolean;
}

export interface UpdateCheckResult {
  current: InstalledAppInfo;
  available: boolean;
  manifest: UpdateManifest;
  source: 'official' | 'accelerated';
  manifestUrl: string;
  acceleratorPrefix: string;
}

export interface UpdateDownloadResult extends DownloadedUpdate {
  source: 'official' | 'accelerated';
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function normalizeUpdateAccelerator(value: string): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (raw.length > 500) throw new Error('更新加速地址不能超过 500 个字符。');
  let parsed: URL;
  try { parsed = new URL(raw); } catch { throw new Error('更新加速地址格式不正确。'); }
  if (parsed.protocol !== 'https:') throw new Error('更新加速地址必须以 https:// 开头。');
  if (parsed.username || parsed.password) throw new Error('更新加速地址不能包含用户名或密码。');
  if (parsed.search || parsed.hash) throw new Error('更新加速地址不能包含查询参数或锚点，请填写用于拼接官方地址的前缀。');
  return `${raw.replace(/\/+$/, '')}/`;
}

export function acceleratedUpdateUrl(prefix: string, targetUrl: string): string {
  const normalized = normalizeUpdateAccelerator(prefix);
  return normalized ? `${normalized}${targetUrl}` : targetUrl;
}

export function parseUpdateManifest(raw: string): UpdateManifest {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('更新清单不是合法 JSON。'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('更新清单格式不正确。');
  const record = value as Record<string, unknown>;
  const versionCode = Number(record.versionCode);
  const versionName = String(record.versionName ?? '').trim();
  const apkFile = String(record.apkFile ?? '').trim();
  const sha256 = String(record.sha256 ?? '').trim().toLowerCase();
  const size = Number(record.size);
  const publishedAt = Number(record.publishedAt);
  const notes = typeof record.notes === 'string' ? record.notes.trim().slice(0, MAX_UPDATE_NOTES_LENGTH) : '';
  if (record.majorUpdate !== undefined && typeof record.majorUpdate !== 'boolean') throw new Error('更新清单的 majorUpdate 无效。');
  const majorUpdate = record.majorUpdate === true;
  if (!Number.isSafeInteger(versionCode) || versionCode <= 0) throw new Error('更新清单的 versionCode 无效。');
  if (!VERSION_PATTERN.test(versionName)) throw new Error('更新清单的 versionName 无效。');
  if (apkFile !== `AI-Memo_v${versionName}.apk`) throw new Error('更新清单的 APK 文件名与版本不一致。');
  if (!SHA256_PATTERN.test(sha256)) throw new Error('更新清单的 SHA-256 无效。');
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error('更新清单的 APK 大小无效。');
  if (!Number.isFinite(publishedAt) || publishedAt <= 0) throw new Error('更新清单的发布时间无效。');
  return { versionCode, versionName, apkFile, sha256: sha256.toLowerCase(), size, publishedAt: Math.round(publishedAt), notes, majorUpdate };
}

export function updateAssetUrl(manifest: UpdateManifest): string {
  const tag = encodeURIComponent(`v${manifest.versionName}`);
  const file = encodeURIComponent(manifest.apkFile);
  return `https://github.com/${UPDATE_REPOSITORY}/releases/download/${tag}/${file}`;
}

export class DefaultUpdateService {
  private readonly settings: DefaultSettingsService;
  private readonly transport: AppUpdaterTransport;

  constructor(driver: SqliteDriver, transport: AppUpdaterTransport = appUpdaterBridge) {
    this.settings = new DefaultSettingsService(driver);
    this.transport = transport;
  }

  get available(): boolean {
    return this.transport.isNative;
  }

  async getAccelerator(): Promise<string> {
    const raw = await this.settings.get(UPDATE_ACCELERATOR_SETTING_KEY);
    try { return normalizeUpdateAccelerator(raw ?? ''); }
    catch { return ''; }
  }

  async saveAccelerator(value: string): Promise<string> {
    const normalized = normalizeUpdateAccelerator(value);
    await this.settings.set(UPDATE_ACCELERATOR_SETTING_KEY, normalized);
    return normalized;
  }

  async getEffectiveAccelerator(): Promise<string> {
    return (await this.getAccelerator()) || DEFAULT_UPDATE_ACCELERATOR;
  }

  async getInstalledInfo(): Promise<InstalledAppInfo> {
    return this.transport.getInstalledInfo();
  }

  async checkForUpdate(currentOverride?: InstalledAppInfo): Promise<UpdateCheckResult> {
    const current = currentOverride ?? await this.transport.getInstalledInfo();
    const acceleratorPrefix = await this.getEffectiveAccelerator();
    const candidates: Array<{ source: 'accelerated' | 'official'; url: string }> = [];
    candidates.push({ source: 'accelerated', url: acceleratedUpdateUrl(acceleratorPrefix, UPDATE_OFFICIAL_MANIFEST_URL) });
    candidates.push({ source: 'official', url: UPDATE_OFFICIAL_MANIFEST_URL });
    return new Promise<UpdateCheckResult>((resolve, reject) => {
      let settled = false;
      let pending = candidates.length;
      const failures = candidates.map(() => '');
      candidates.forEach((candidate, index) => {
        void this.transport.fetchText(candidate.url).then((fetched) => {
          const manifest = parseUpdateManifest(fetched.body);
          if (settled) return;
          settled = true;
          resolve({
            current,
            available: manifest.versionCode > current.versionCode,
            manifest,
            source: candidate.source,
            manifestUrl: candidate.url,
            acceleratorPrefix: candidate.source === 'accelerated' ? acceleratorPrefix : '',
          });
        }).catch((error) => {
          failures[index] = `${candidate.source === 'accelerated' ? '加速源' : '官方源'}：${errorMessage(error, '请求失败')}`;
          pending -= 1;
          if (!settled && pending === 0) {
            settled = true;
            reject(new Error(`检查更新失败。${failures.filter(Boolean).join('；')}`));
          }
        });
      });
    });
  }

  async downloadUpdate(
    manifest: UpdateManifest,
    acceleratorPrefix = '',
    onProgress?: (progress: UpdateDownloadProgress) => void,
  ): Promise<UpdateDownloadResult> {
    const safeManifest = parseUpdateManifest(JSON.stringify(manifest));
    const officialUrl = updateAssetUrl(safeManifest);
    const candidates: Array<{ source: 'accelerated' | 'official'; url: string }> = [];
    let normalizedPrefix = '';
    if (acceleratorPrefix) {
      try {
        normalizedPrefix = normalizeUpdateAccelerator(acceleratorPrefix);
        candidates.push({ source: 'accelerated', url: acceleratedUpdateUrl(normalizedPrefix, officialUrl) });
      } catch { normalizedPrefix = ''; }
    }
    candidates.push({ source: 'official', url: officialUrl });
    const subscription = onProgress ? await this.transport.onDownloadProgress(onProgress) : null;
    const failures: string[] = [];
    try {
      for (const candidate of candidates) {
        try {
          const downloaded = await this.transport.download({
            url: candidate.url,
            fileName: safeManifest.apkFile,
            expectedSha256: safeManifest.sha256,
            expectedSize: safeManifest.size,
          });
          if (downloaded.size !== safeManifest.size) throw new Error('下载文件大小与清单不一致。');
          if (downloaded.sha256.toLowerCase() !== safeManifest.sha256) throw new Error('下载文件 SHA-256 与清单不一致。');
          return { ...downloaded, source: candidate.source };
        } catch (error) {
          const message = errorMessage(error, '下载失败');
          if (message.includes('取消')) throw error;
          failures.push(`${candidate.source === 'accelerated' ? '加速源' : '官方源'}：${message}`);
        }
      }
      throw new Error(failures.join('；'));
    } finally {
      await subscription?.remove().catch(() => undefined);
    }
  }

  async installDownloaded(path: string): Promise<UpdateInstallResult> {
    return this.transport.install(path);
  }

  async cancelDownload(): Promise<void> {
    await this.transport.cancelDownload();
  }
}
