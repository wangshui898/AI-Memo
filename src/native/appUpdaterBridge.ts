import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface InstalledAppInfo {
  versionName: string;
  versionCode: number;
}

export interface DownloadedUpdate {
  path: string;
  fileName: string;
  size: number;
  sha256: string;
}

export interface UpdateInstallResult {
  launched: boolean;
  requiresPermission: boolean;
}

export interface UpdateDownloadProgress {
  downloaded: number;
  total: number;
  percent: number;
}

export interface UpdateProgressSubscription {
  remove(): Promise<void>;
}

export interface AppUpdaterTransport {
  readonly isNative: boolean;
  getInstalledInfo(): Promise<InstalledAppInfo>;
  fetchText(url: string): Promise<{ body: string; finalUrl: string }>;
  download(input: { url: string; fileName: string; expectedSha256: string; expectedSize: number }): Promise<DownloadedUpdate>;
  install(path: string): Promise<UpdateInstallResult>;
  cancelDownload(): Promise<void>;
  onDownloadProgress(listener: (progress: UpdateDownloadProgress) => void): Promise<UpdateProgressSubscription>;
}

interface AppUpdaterNative {
  getInstalledInfo(): Promise<InstalledAppInfo>;
  fetchText(options: { url: string }): Promise<{ body: string; finalUrl: string }>;
  download(options: { url: string; fileName: string; expectedSha256: string; expectedSize: number }): Promise<DownloadedUpdate>;
  install(options: { path: string }): Promise<UpdateInstallResult>;
  cancelDownload(): Promise<void>;
  addListener(eventName: 'downloadProgress', listener: (progress: UpdateDownloadProgress) => void): Promise<PluginListenerHandle>;
}

const native = registerPlugin<AppUpdaterNative>('AppUpdater');

export const appUpdaterBridge: AppUpdaterTransport = {
  isNative: Capacitor.isNativePlatform(),
  async getInstalledInfo(): Promise<InstalledAppInfo> {
    if (!this.isNative) return { versionName: '1.0.0', versionCode: 0 };
    const info = await native.getInstalledInfo();
    return { versionName: String(info.versionName || '1.0.0'), versionCode: Number(info.versionCode) || 0 };
  },
  async fetchText(url: string) {
    if (!this.isNative) throw new Error('检查更新仅在 Android 应用中可用。');
    const result = await native.fetchText({ url });
    return { body: String(result.body ?? ''), finalUrl: String(result.finalUrl ?? url) };
  },
  async download(input) {
    if (!this.isNative) throw new Error('APK 下载安装仅在 Android 应用中可用。');
    const result = await native.download(input);
    return {
      path: String(result.path ?? ''),
      fileName: String(result.fileName ?? input.fileName),
      size: Number(result.size) || 0,
      sha256: String(result.sha256 ?? '').toLowerCase(),
    };
  },
  async install(path: string) {
    if (!this.isNative) throw new Error('APK 安装仅在 Android 应用中可用。');
    const result = await native.install({ path });
    return { launched: result.launched === true, requiresPermission: result.requiresPermission === true };
  },
  async cancelDownload(): Promise<void> {
    if (this.isNative) await native.cancelDownload();
  },
  async onDownloadProgress(listener) {
    return native.addListener('downloadProgress', (progress) => {
      listener({ downloaded: Number(progress.downloaded) || 0, total: Number(progress.total) || 0, percent: Math.max(0, Math.min(100, Number(progress.percent) || 0)) });
    });
  },
};
