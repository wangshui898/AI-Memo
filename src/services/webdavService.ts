import type { SqliteDriver } from '@/database';
import { DefaultSettingsService } from './settingsService';

export interface WebdavConfig {
  baseUrl: string;
  username: string;
  password: string;
  remoteDir: string;
  autoBackupEnabled: boolean;
}

export class DefaultWebdavService {
  private readonly settings: DefaultSettingsService;

  constructor(_driver: SqliteDriver) {
    this.settings = new DefaultSettingsService(_driver);
  }

  async getConfig(): Promise<WebdavConfig> {
    const raw = await this.settings.get('webdav.config');
    const defaults: WebdavConfig = { baseUrl: '', username: '', password: '', remoteDir: 'ai-memo', autoBackupEnabled: false };
    if (!raw) {
      return defaults;
    }
    try {
      return { ...defaults, ...(JSON.parse(raw) as Partial<WebdavConfig>) };
    } catch {
      return defaults;
    }
  }

  async setConfig(config: WebdavConfig): Promise<void> {
    await this.settings.set('webdav.config', JSON.stringify(config));
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    const config = await this.getConfig();
    if (!config.baseUrl || !config.username) {
      return { ok: false, message: '请先配置 WebDAV 地址和用户名。' };
    }
    try {
      const response = await fetch(this.remoteUrl(config), {
        method: 'PROPFIND',
        headers: { Authorization: this.authHeader(config), Depth: '0' },
      });
      return { ok: response.ok || response.status === 207, message: `HTTP ${response.status}` };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : '连接失败。' };
    }
  }

  async upload(fileName: string, content: string | Blob): Promise<boolean> {
    const config = await this.getConfig();
    const response = await fetch(`${this.remoteUrl(config)}/${fileName}`, {
      method: 'PUT',
      headers: { Authorization: this.authHeader(config), 'Content-Type': 'application/octet-stream' },
      body: content,
    });
    return response.ok || response.status === 201;
  }

  async download(fileName: string): Promise<string> {
    const config = await this.getConfig();
    const response = await fetch(`${this.remoteUrl(config)}/${fileName}`, {
      headers: { Authorization: this.authHeader(config) },
    });
    if (!response.ok) {
      throw new Error(`下载失败：HTTP ${response.status}`);
    }
    return response.text();
  }

  async list(): Promise<string[]> {
    const config = await this.getConfig();
    const response = await fetch(this.remoteUrl(config), {
      method: 'PROPFIND',
      headers: { Authorization: this.authHeader(config), Depth: '1' },
    });
    const text = await response.text();
    const names = [...text.matchAll(/<D:href>([^<]+)<\/D:href>/g)].map((match) => decodeURIComponent(match[1] ?? ''));
    return names.filter(Boolean);
  }

  async remove(fileName: string): Promise<boolean> {
    const config = await this.getConfig();
    const response = await fetch(`${this.remoteUrl(config)}/${fileName}`, {
      method: 'DELETE',
      headers: { Authorization: this.authHeader(config) },
    });
    return response.ok;
  }

  resolveConflict(localJson: string, remoteJson: string): 'local' | 'remote' {
    try {
      const local = JSON.parse(localJson) as { exported_at?: number };
      const remote = JSON.parse(remoteJson) as { exported_at?: number };
      return (local.exported_at ?? 0) >= (remote.exported_at ?? 0) ? 'local' : 'remote';
    } catch {
      return 'local';
    }
  }

  private remoteUrl(config: WebdavConfig): string {
    const base = config.baseUrl.replace(/\/+$/, '');
    return `${base}/${config.remoteDir.replace(/^\/+|\/+$/g, '')}`;
  }

  private authHeader(config: WebdavConfig): string {
    return `Basic ${btoa(`${config.username}:${config.password}`)}`;
  }
}