import type { SqliteDriver } from '@/database';
import { DefaultSettingsService } from './settingsService';

export const REMOTE_PROMPT_CONFIG_KEY = 'prompt.remote.config.v1';
export const REMOTE_PROMPT_CACHE_KEY = 'prompt.remote.cache.v1';
export const REMOTE_PROMPT_STATUS_KEY = 'prompt.remote.status.v1';
export const MAX_REMOTE_PROMPT_LENGTH = 20_000;
const FETCH_TIMEOUT_MS = 10_000;
const OPEN_THROTTLE_MS = 15_000;

export interface RemotePromptConfig {
  enabled: boolean;
  url: string;
  proxyPrefix: string;
}

export interface RemotePromptCache {
  version: string;
  prompt: string;
  updatedAt: number;
  fetchedAt: number;
  sourceUrl: string;
}

export interface RemotePromptStatus {
  lastAttemptAt: number | null;
  lastAttemptStatus: 'idle' | 'succeeded' | 'failed';
  lastSuccessAt: number | null;
  lastVersion: string | null;
  lastError: string | null;
}

export interface RemotePromptSyncResult {
  ok: boolean;
  skipped?: boolean;
  status: RemotePromptStatus;
}

const DEFAULT_CONFIG: RemotePromptConfig = { enabled: false, url: '', proxyPrefix: '' };
const DEFAULT_STATUS: RemotePromptStatus = {
  lastAttemptAt: null,
  lastAttemptStatus: 'idle',
  lastSuccessAt: null,
  lastVersion: null,
  lastError: null,
};

export function parseRemotePromptConfig(raw: string | null | undefined): RemotePromptConfig {
  if (!raw) return { ...DEFAULT_CONFIG };
  try {
    const value = JSON.parse(raw) as Partial<RemotePromptConfig>;
    return {
      enabled: value.enabled === true,
      url: typeof value.url === 'string' ? value.url.trim() : '',
      proxyPrefix: typeof value.proxyPrefix === 'string' ? value.proxyPrefix.trim() : '',
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function parseRemotePromptCache(raw: string | null | undefined): RemotePromptCache | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<RemotePromptCache>;
    if (typeof value.prompt !== 'string' || !value.prompt.trim() || value.prompt.length > MAX_REMOTE_PROMPT_LENGTH) return null;
    return {
      version: typeof value.version === 'string' && value.version.trim() ? value.version.trim() : 'unknown',
      prompt: value.prompt.trim(),
      updatedAt: Number(value.updatedAt) || 0,
      fetchedAt: Number(value.fetchedAt) || 0,
      sourceUrl: typeof value.sourceUrl === 'string' ? value.sourceUrl : '',
    };
  } catch {
    return null;
  }
}

export function parseRemotePromptStatus(raw: string | null | undefined): RemotePromptStatus {
  if (!raw) return { ...DEFAULT_STATUS };
  try {
    const value = JSON.parse(raw) as Partial<RemotePromptStatus>;
    return {
      lastAttemptAt: typeof value.lastAttemptAt === 'number' && value.lastAttemptAt > 0 ? value.lastAttemptAt : null,
      lastAttemptStatus: value.lastAttemptStatus === 'succeeded' || value.lastAttemptStatus === 'failed' ? value.lastAttemptStatus : 'idle',
      lastSuccessAt: typeof value.lastSuccessAt === 'number' && value.lastSuccessAt > 0 ? value.lastSuccessAt : null,
      lastVersion: typeof value.lastVersion === 'string' ? value.lastVersion : null,
      lastError: typeof value.lastError === 'string' ? value.lastError : null,
    };
  } catch {
    return { ...DEFAULT_STATUS };
  }
}

function isSecureUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') return true;
    return parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

export function validateRemotePromptConfig(config: RemotePromptConfig): RemotePromptConfig {
  const normalized: RemotePromptConfig = {
    enabled: config.enabled === true,
    url: config.url.trim(),
    proxyPrefix: config.proxyPrefix.trim(),
  };
  if (normalized.url && !isSecureUrl(normalized.url)) {
    throw new Error('远程提示词地址必须是 HTTPS URL。');
  }
  if (normalized.proxyPrefix && !isSecureUrl(normalized.proxyPrefix)) {
    throw new Error('代理前缀必须是 HTTPS 地址。');
  }
  if (normalized.enabled && !normalized.url) {
    throw new Error('启用远程提示词前请填写 GitHub Raw 或 HTTPS 文件地址。');
  }
  return normalized;
}

export function resolveRemotePromptRequestUrl(config: Pick<RemotePromptConfig, 'url' | 'proxyPrefix'>): string {
  const url = config.url.trim();
  const proxy = config.proxyPrefix.trim();
  if (!proxy) return url;
  if (proxy.includes('{url}')) return proxy.replaceAll('{url}', url);
  return `${proxy}${url}`;
}

function contentVersion(prompt: string): string {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < prompt.length; index += 1) {
    const code = prompt.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  const part = (value: number) => (value >>> 0).toString(16).padStart(8, '0');
  return `content-${part(first)}${part(second)}`;
}

export function parseRemotePromptPayload(
  raw: string,
  headers?: Pick<Headers, 'get'>,
  fetchedAt = Date.now(),
): Pick<RemotePromptCache, 'version' | 'prompt' | 'updatedAt'> {
  const text = raw.replace(/^\uFEFF/, '').trim();
  if (!text) throw new Error('远程提示词文件为空。');
  if (text.length > MAX_REMOTE_PROMPT_LENGTH * 2) throw new Error('远程提示词文件过大。');
  let prompt = text;
  let version = headers?.get('etag')?.replace(/^W\//, '').replace(/^"|"$/g, '').trim() || '';
  let updatedAt = fetchedAt;

  if (text.startsWith('{')) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error('远程提示词 JSON 格式无效。');
    }
    if (typeof parsed.prompt !== 'string') throw new Error('远程提示词 JSON 缺少 prompt 字段。');
    prompt = parsed.prompt.trim();
    if (typeof parsed.version === 'string' && parsed.version.trim()) version = parsed.version.trim();
    const updatedRaw = typeof parsed.updatedAt === 'string' ? parsed.updatedAt : typeof parsed.updated_at === 'string' ? parsed.updated_at : null;
    if (updatedRaw) {
      const parsedUpdatedAt = Date.parse(updatedRaw);
      if (Number.isFinite(parsedUpdatedAt)) updatedAt = parsedUpdatedAt;
    }
  }

  if (!prompt) throw new Error('远程提示词内容为空。');
  if (prompt.length > MAX_REMOTE_PROMPT_LENGTH) throw new Error(`远程提示词超过 ${MAX_REMOTE_PROMPT_LENGTH} 字符上限。`);
  return { prompt, version: version || contentVersion(prompt), updatedAt };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'AbortError') return '拉取超时（10 秒）';
    return error.message.replace(/\s+/g, ' ').trim().slice(0, 160) || '未知网络错误';
  }
  return '未知网络错误';
}

export class DefaultPromptRemoteService {
  private readonly settings: DefaultSettingsService;
  private inFlight: Promise<RemotePromptSyncResult> | null = null;
  private lastInvocationAt = 0;

  constructor(driver: SqliteDriver) {
    this.settings = new DefaultSettingsService(driver);
  }

  async getConfig(): Promise<RemotePromptConfig> {
    return parseRemotePromptConfig(await this.settings.get(REMOTE_PROMPT_CONFIG_KEY));
  }

  async saveConfig(input: RemotePromptConfig): Promise<RemotePromptConfig> {
    const config = validateRemotePromptConfig(input);
    await this.settings.set(REMOTE_PROMPT_CONFIG_KEY, JSON.stringify(config));
    this.lastInvocationAt = 0;
    return config;
  }

  async getStatus(): Promise<RemotePromptStatus> {
    return parseRemotePromptStatus(await this.settings.get(REMOTE_PROMPT_STATUS_KEY));
  }

  async getCache(): Promise<RemotePromptCache | null> {
    return parseRemotePromptCache(await this.settings.get(REMOTE_PROMPT_CACHE_KEY));
  }

  /** 应用启动/回到前台时调用；默认节流且永不向 UI 抛错。 */
  async syncOnOpen(): Promise<RemotePromptSyncResult> {
    try {
      const config = await this.getConfig();
      if (!config.enabled || !config.url) return { ok: true, skipped: true, status: await this.getStatus() };
      if (this.inFlight) return await this.inFlight;
      if (Date.now() - this.lastInvocationAt < OPEN_THROTTLE_MS) {
        return { ok: true, skipped: true, status: await this.getStatus() };
      }
      this.lastInvocationAt = Date.now();
      return await this.runSync(config);
    } catch {
      return { ok: false, status: { ...DEFAULT_STATUS } };
    }
  }

  /** 设置页“立即同步”使用，忽略前台节流但不并发拉取。 */
  async syncNow(): Promise<RemotePromptSyncResult> {
    const config = await this.getConfig();
    if (!config.enabled || !config.url) {
      return { ok: false, status: await this.getStatus() };
    }
    if (this.inFlight) return await this.inFlight;
    this.lastInvocationAt = Date.now();
    return await this.runSync(config);
  }

  private async runSync(config: RemotePromptConfig): Promise<RemotePromptSyncResult> {
    const task = this.performSync(config).finally(() => {
      if (this.inFlight === task) this.inFlight = null;
    });
    this.inFlight = task;
    return await task;
  }

  private async performSync(config: RemotePromptConfig): Promise<RemotePromptSyncResult> {
    const attemptedAt = Date.now();
    const previous = await this.getStatus();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const requestUrl = resolveRemotePromptRequestUrl(config);
      const response = await fetch(requestUrl, {
        method: 'GET',
        headers: { Accept: 'application/json, text/plain, text/markdown, */*' },
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const declaredLength = Number(response.headers.get('content-length') ?? 0);
      if (declaredLength > MAX_REMOTE_PROMPT_LENGTH * 4) throw new Error('远程提示词文件过大。');
      const raw = await response.text();
      const parsed = parseRemotePromptPayload(raw, response.headers, attemptedAt);
      const cache: RemotePromptCache = {
        ...parsed,
        fetchedAt: attemptedAt,
        sourceUrl: config.url,
      };
      const status: RemotePromptStatus = {
        lastAttemptAt: attemptedAt,
        lastAttemptStatus: 'succeeded',
        lastSuccessAt: attemptedAt,
        lastVersion: cache.version,
        lastError: null,
      };
      await this.settings.set(REMOTE_PROMPT_CACHE_KEY, JSON.stringify(cache));
      await this.settings.set(REMOTE_PROMPT_STATUS_KEY, JSON.stringify(status));
      return { ok: true, status };
    } catch (error) {
      const status: RemotePromptStatus = {
        ...previous,
        lastAttemptAt: attemptedAt,
        lastAttemptStatus: 'failed',
        lastError: errorMessage(error),
      };
      try { await this.settings.set(REMOTE_PROMPT_STATUS_KEY, JSON.stringify(status)); } catch { /* 后台拉取状态写入失败不影响本地提示词 */ }
      return { ok: false, status };
    } finally {
      clearTimeout(timeout);
    }
  }
}
