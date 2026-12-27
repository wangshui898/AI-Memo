import { Capacitor, registerPlugin } from '@capacitor/core';
import type { SqliteDriver } from '@/database';
import { getSecret, removeSecret, setSecret } from '@/security';
import { parseBackupFileName, type BackupScope } from '@/utils/backupNaming';
import { DefaultSettingsService } from './settingsService';

export interface WebdavConfig {
  baseUrl: string;
  username: string;
  password: string;
  remoteDir: string;
  autoBackupEnabled: boolean;
}

interface NativeWebDavResponse {
  status: number;
  data: string;
  headers: Record<string, string>;
}

interface NativeWebDavPlugin {
  testConnection(options: { config: WebdavConfig; url: string }): Promise<{ ok: boolean; message: string; directoryCreated: boolean }>;
  listFiles(options: { config: WebdavConfig; url: string }): Promise<NativeWebDavResponse>;
  putFile(options: { config: WebdavConfig; url: string; data: string; contentType?: string }): Promise<NativeWebDavResponse>;
  getFile(options: { config: WebdavConfig; url: string }): Promise<NativeWebDavResponse>;
  deleteFile(options: { config: WebdavConfig; url: string }): Promise<NativeWebDavResponse>;
}

export interface WebdavBackupFile {
  name: string;
  encrypted: boolean;
  timestamp: number | null;
}

const native = registerPlugin<NativeWebDavPlugin>('WebDav');
const CONFIG_KEY = 'webdav.config';
export const WEBDAV_PASSWORD_SECRET_KEY = 'webdav.password';

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

/** 兼容不同 WebDAV 服务的 DAV:/d:/lp1: 命名空间与绝对/相对 href。 */
export function parseWebDavFileNames(xml: string): string[] {
  const names: string[] = [];
  const pattern = /<(?:[a-z0-9_-]+:)?href(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-z0-9_-]+:)?href>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml))) {
    let href = decodeXmlEntities((match[1] ?? '').trim()).split(/[?#]/)[0] ?? '';
    try { href = decodeURIComponent(href); } catch { /* keep original href */ }
    if (!href || href.endsWith('/')) continue;
    const name = href.slice(href.lastIndexOf('/') + 1);
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

function utf8ToBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return btoa(binary);
}

function base64ToUtf8(value: string): string {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function basicAuth(config: WebdavConfig): string {
  return `Basic ${utf8ToBase64(`${config.username}:${config.password}`)}`;
}

function encodeDirectory(path: string): string {
  return path.split('/').map((part) => part.trim()).filter(Boolean).map((part) => encodeURIComponent(part)).join('/');
}

export class DefaultWebdavService {
  private readonly settings: DefaultSettingsService;

  constructor(driver: SqliteDriver) {
    this.settings = new DefaultSettingsService(driver);
  }

  async getConfig(): Promise<WebdavConfig> {
    const defaults: WebdavConfig = { baseUrl: '', username: '', password: '', remoteDir: 'ai-memo', autoBackupEnabled: false };
    const raw = await this.settings.get(CONFIG_KEY);
    if (!raw) return { ...defaults, password: (await getSecret(WEBDAV_PASSWORD_SECRET_KEY)) ?? '' };
    try {
      const parsed = JSON.parse(raw) as Partial<WebdavConfig>;
      let password = (await getSecret(WEBDAV_PASSWORD_SECRET_KEY)) ?? '';
      // 旧版把密码明文写在 app_settings；读取时静默迁移到安全存储并覆写脱敏配置。
      if (typeof parsed.password === 'string' && parsed.password) {
        if (!password) password = parsed.password;
        await setSecret(WEBDAV_PASSWORD_SECRET_KEY, password);
        const metadata = {
          baseUrl: parsed.baseUrl ?? '', username: parsed.username ?? '',
          remoteDir: parsed.remoteDir ?? 'ai-memo', autoBackupEnabled: Boolean(parsed.autoBackupEnabled),
        };
        await this.settings.set(CONFIG_KEY, JSON.stringify(metadata));
      }
      return { ...defaults, ...parsed, password };
    } catch {
      return { ...defaults, password: (await getSecret(WEBDAV_PASSWORD_SECRET_KEY)) ?? '' };
    }
  }

  async setConfig(config: WebdavConfig): Promise<void> {
    const metadata = {
      baseUrl: config.baseUrl.trim().replace(/\/+$/, ''),
      username: config.username.trim(),
      remoteDir: config.remoteDir.trim().replace(/^\/+|\/+$/g, ''),
      autoBackupEnabled: Boolean(config.autoBackupEnabled),
    };
    await this.settings.set(CONFIG_KEY, JSON.stringify(metadata));
    if (config.password) await setSecret(WEBDAV_PASSWORD_SECRET_KEY, config.password);
    else await removeSecret(WEBDAV_PASSWORD_SECRET_KEY);
  }

  async clearPassword(): Promise<void> {
    await removeSecret(WEBDAV_PASSWORD_SECRET_KEY);
  }

  async testConnection(override?: WebdavConfig): Promise<{ ok: boolean; message: string }> {
    const config = override ?? await this.getConfig();
    if (!config.baseUrl || !config.username) return { ok: false, message: '请先配置 WebDAV 地址和用户名。' };
    if (!/^https?:\/\//i.test(config.baseUrl)) return { ok: false, message: 'WebDAV 地址必须以 http:// 或 https:// 开头。' };
    try {
      if (Capacitor.isNativePlatform()) {
        const result = await native.testConnection({ config, url: `${this.remoteRoot(config)}/` });
        return { ok: Boolean(result.ok), message: result.message || `HTTP ${result.ok ? 200 : 0}` };
      }
      const url = `${this.remoteRoot(config)}/`;
      const response = await fetch(url, { method: 'PROPFIND', headers: this.browserHeaders(config, { Depth: '0' }) });
      if (response.status === 404) {
        const created = await fetch(url, { method: 'MKCOL', headers: this.browserHeaders(config) });
        return { ok: created.ok || created.status === 405, message: created.ok || created.status === 405 ? '连接成功，已创建远程备份目录' : `目录创建失败：HTTP ${created.status}` };
      }
      return { ok: response.ok || response.status === 207, message: response.status === 401 || response.status === 403 ? '认证失败，请检查用户名或密码。' : `HTTP ${response.status}` };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : '连接失败。' };
    }
  }

  async upload(fileName: string, content: string | Blob): Promise<boolean> {
    const config = configRequired(await this.getConfig());
    const text = typeof content === 'string' ? content : await content.text();
    const response = await this.put(config, this.fileUrl(config, fileName), text);
    return response.status >= 200 && response.status < 300;
  }

  async uploadBackup(fileName: string, content: string): Promise<{ fileName: string; remotePath: string }> {
    const config = configRequired(await this.getConfig());
    await this.ensureRemoteDirectory(config);
    const response = await this.put(config, this.fileUrl(config, fileName), content);
    if (response.status < 200 || response.status >= 300) throw new Error(this.httpMessage('备份上传失败', response.status));
    return { fileName, remotePath: this.remotePath(config, fileName) };
  }

  async download(fileName: string): Promise<string> {
    const config = configRequired(await this.getConfig());
    const response = await this.get(config, this.fileUrl(config, fileName));
    if (response.status < 200 || response.status >= 300) throw new Error(this.httpMessage('下载失败', response.status));
    return response.text;
  }

  async list(): Promise<string[]> {
    const config = configRequired(await this.getConfig());
    const response = await this.listXml(config, `${this.remoteRoot(config)}/`);
    if (!(response.status === 207 || (response.status >= 200 && response.status < 300))) throw new Error(this.httpMessage('读取远程目录失败', response.status));
    return parseWebDavFileNames(response.text);
  }

  async listBackupFiles(scope: BackupScope): Promise<WebdavBackupFile[]> {
    const names = await this.list();
    return names
      .map((name) => ({ name, info: parseBackupFileName(name) }))
      .filter((item): item is { name: string; info: NonNullable<typeof item.info> } => item.info?.scope === scope)
      .map(({ name, info }) => ({ name, encrypted: info.encrypted, timestamp: info.timestamp }))
      .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));
  }

  async remove(fileName: string): Promise<boolean> {
    const config = configRequired(await this.getConfig());
    const response = await this.delete(config, this.fileUrl(config, fileName));
    return response.status >= 200 && response.status < 300;
  }

  resolveConflict(localJson: string, remoteJson: string): 'local' | 'remote' {
    try {
      const local = JSON.parse(localJson) as { exported_at?: number };
      const remote = JSON.parse(remoteJson) as { exported_at?: number };
      return (local.exported_at ?? 0) >= (remote.exported_at ?? 0) ? 'local' : 'remote';
    } catch { return 'local'; }
  }

  private remoteRoot(config: WebdavConfig): string {
    const base = config.baseUrl.trim().replace(/\/+$/, '');
    const dir = encodeDirectory(config.remoteDir);
    return dir ? `${base}/${dir}` : base;
  }

  private async ensureRemoteDirectory(config: WebdavConfig): Promise<void> {
    const url = `${this.remoteRoot(config)}/`;
    if (Capacitor.isNativePlatform()) {
      const checked = await native.testConnection({ config, url });
      if (!checked.ok) throw new Error(checked.message || 'WebDAV 远程目录不可用。');
      return;
    }
    const response = await fetch(url, { method: 'PROPFIND', headers: this.browserHeaders(config, { Depth: '0' }) });
    if (response.status === 404) {
      const created = await fetch(url, { method: 'MKCOL', headers: this.browserHeaders(config) });
      if (!created.ok && created.status !== 405) throw new Error(this.httpMessage('创建远程备份目录失败', created.status));
      return;
    }
    if (!(response.ok || response.status === 207)) throw new Error(this.httpMessage('读取远程备份目录失败', response.status));
  }

  private fileUrl(config: WebdavConfig, fileName: string): string {
    return `${this.remoteRoot(config)}/${encodeURIComponent(fileName)}`;
  }

  private remotePath(config: WebdavConfig, fileName: string): string {
    const dir = encodeDirectory(config.remoteDir);
    return `${config.baseUrl.replace(/\/+$/, '')}${dir ? `/${dir}` : ''}/${fileName}`;
  }

  private browserHeaders(config: WebdavConfig, extra: Record<string, string> = {}): Record<string, string> {
    return { Authorization: basicAuth(config), ...extra };
  }

  private async put(config: WebdavConfig, url: string, content: string): Promise<{ status: number; text: string }> {
    if (Capacitor.isNativePlatform()) {
      const response = await native.putFile({ config, url, data: utf8ToBase64(content), contentType: 'application/json; charset=utf-8' });
      return { status: response.status, text: base64ToUtf8(response.data || '') };
    }
    const response = await fetch(url, { method: 'PUT', headers: this.browserHeaders(config, { 'Content-Type': 'application/json; charset=utf-8' }), body: content });
    return { status: response.status, text: await response.text() };
  }

  private async get(config: WebdavConfig, url: string): Promise<{ status: number; text: string }> {
    if (Capacitor.isNativePlatform()) {
      const response = await native.getFile({ config, url });
      return { status: response.status, text: base64ToUtf8(response.data || '') };
    }
    const response = await fetch(url, { headers: this.browserHeaders(config) });
    return { status: response.status, text: await response.text() };
  }

  private async listXml(config: WebdavConfig, url: string): Promise<{ status: number; text: string }> {
    if (Capacitor.isNativePlatform()) {
      const response = await native.listFiles({ config, url });
      return { status: response.status, text: base64ToUtf8(response.data || '') };
    }
    const response = await fetch(url, { method: 'PROPFIND', headers: this.browserHeaders(config, { Depth: '1' }) });
    return { status: response.status, text: await response.text() };
  }

  private async delete(config: WebdavConfig, url: string): Promise<{ status: number; text: string }> {
    if (Capacitor.isNativePlatform()) {
      const response = await native.deleteFile({ config, url });
      return { status: response.status, text: '' };
    }
    const response = await fetch(url, { method: 'DELETE', headers: this.browserHeaders(config) });
    return { status: response.status, text: await response.text() };
  }

  private httpMessage(action: string, status: number): string {
    if (status === 401 || status === 403) return `${action}：认证失败，请检查用户名或应用密码（HTTP ${status}）`;
    if (status === 404) return `${action}：远程目录或文件不存在（HTTP 404）`;
    if (status === 507) return `${action}：WebDAV 空间不足（HTTP 507）`;
    return `${action}（HTTP ${status}）`;
  }
}

function configRequired(config: WebdavConfig): WebdavConfig {
  if (!config.baseUrl || !config.username) throw new Error('请先在设置中完成 WebDAV 配置。');
  return config;
}
