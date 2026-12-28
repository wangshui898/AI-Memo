import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { DatabaseManager } from '@/database';
import { createServices } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { useUpdateStore } from '@/stores/update';
import type {
  AppUpdaterTransport,
  DownloadedUpdate,
  InstalledAppInfo,
  UpdateDownloadProgress,
  UpdateInstallResult,
} from '@/native/appUpdaterBridge';
import {
  DefaultUpdateService,
  DEFAULT_UPDATE_ACCELERATOR,
  UPDATE_STATE_SETTING_KEY,
  UPDATE_MAJOR_SNOOZE_SETTING_KEY,
  UPDATE_OFFICIAL_MANIFEST_URL,
  acceleratedUpdateUrl,
  normalizeUpdateAccelerator,
  parseUpdateManifest,
  updateAssetUrl,
  type UpdateManifest,
} from '@/services/updateService';
import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';

const GOOD_MANIFEST: UpdateManifest = {
  versionCode: 142001,
  versionName: '1.0.142',
  apkFile: 'AI-Memo_v1.0.142.apk',
  sha256: 'a'.repeat(64),
  size: 12345,
  publishedAt: 1_790_000_000_000,
  notes: '更新说明',
  majorUpdate: false,
};

class FakeUpdateTransport implements AppUpdaterTransport {
  readonly isNative = true;
  fetchCalls: string[] = [];
  downloadCalls: Array<{ url: string; fileName: string; expectedSha256: string; expectedSize: number }> = [];
  fetchFailures = new Set<string>();
  downloadFailures = new Set<string>();
  fetchGates = new Map<string, Promise<void>>();
  installed: InstalledAppInfo = { versionName: '1.0.100', versionCode: 100001 };
  manifest: UpdateManifest = { ...GOOD_MANIFEST };
  installResult: UpdateInstallResult = { launched: true, requiresPermission: false };
  progressListener: ((progress: UpdateDownloadProgress) => void) | null = null;
  progressRemoved = false;

  async getInstalledInfo(): Promise<InstalledAppInfo> { return this.installed; }
  async fetchText(url: string) {
    this.fetchCalls.push(url);
    const gate = this.fetchGates.get(url);
    if (gate) await gate;
    if (this.fetchFailures.has(url)) throw new Error('network down');
    return { body: JSON.stringify(this.manifest), finalUrl: url };
  }
  async download(input: { url: string; fileName: string; expectedSha256: string; expectedSize: number }): Promise<DownloadedUpdate> {
    this.downloadCalls.push(input);
    if (this.downloadFailures.has(input.url)) throw new Error('mirror failed');
    this.progressListener?.({ downloaded: input.expectedSize, total: input.expectedSize, percent: 100 });
    return { path: `/cache/updates/${input.fileName}`, fileName: input.fileName, size: input.expectedSize, sha256: input.expectedSha256 };
  }
  async install(path: string) { return { ...this.installResult, path } as UpdateInstallResult; }
  async cancelDownload(): Promise<void> {}
  async onDownloadProgress(listener: (progress: UpdateDownloadProgress) => void) {
    this.progressListener = listener;
    return { remove: async () => { this.progressRemoved = true; this.progressListener = null; } };
  }
}

describe('app update manifest and transport', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let transport: FakeUpdateTransport;
  let service: DefaultUpdateService;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    transport = new FakeUpdateTransport();
    service = new DefaultUpdateService(driver, transport);
  });

  afterEach(async () => {
    await manager.close();
  });

  it('validates manifests, versioned asset URLs and accelerator prefixes', () => {
    expect(parseUpdateManifest(JSON.stringify(GOOD_MANIFEST))).toEqual(GOOD_MANIFEST);
    expect(updateAssetUrl(GOOD_MANIFEST)).toBe('https://github.com/wangshui898/AI-Memo/releases/download/v1.0.142/AI-Memo_v1.0.142.apk');
    expect(normalizeUpdateAccelerator(' https://mirror.example/ ')).toBe('https://mirror.example/');
    expect(acceleratedUpdateUrl('https://mirror.example', UPDATE_OFFICIAL_MANIFEST_URL)).toBe(`https://mirror.example/${UPDATE_OFFICIAL_MANIFEST_URL}`);
    expect(() => normalizeUpdateAccelerator('https://user:pass@mirror.example/')).toThrow('用户名或密码');
    expect(() => normalizeUpdateAccelerator('http://mirror.example/')).toThrow('https://');
    expect(() => parseUpdateManifest(JSON.stringify({ ...GOOD_MANIFEST, apkFile: 'app-release.apk' }))).toThrow('APK 文件名');
    expect(() => parseUpdateManifest(JSON.stringify({ ...GOOD_MANIFEST, sha256: 'bad' }))).toThrow('SHA-256');
    expect(() => parseUpdateManifest(JSON.stringify({ ...GOOD_MANIFEST, majorUpdate: 'yes' }))).toThrow('majorUpdate');
    expect(parseUpdateManifest(JSON.stringify({ ...GOOD_MANIFEST, majorUpdate: true })).majorUpdate).toBe(true);
    const { majorUpdate: _omitted, ...legacyManifest } = GOOD_MANIFEST;
    expect(parseUpdateManifest(JSON.stringify(legacyManifest)).majorUpdate).toBe(false);
  });

  it('uses the official manifest when the accelerator request fails', async () => {
    const prefix = await service.saveAccelerator('https://mirror.example');
    expect(prefix).toBe('https://mirror.example/');
    transport.fetchFailures.add(`https://mirror.example/${UPDATE_OFFICIAL_MANIFEST_URL}`);

    const result = await service.checkForUpdate({ versionName: '1.0.100', versionCode: 100001 });

    expect(result.available).toBe(true);
    expect(result.source).toBe('official');
    expect(result.manifest.versionCode).toBeGreaterThan(result.current.versionCode);
    expect(transport.fetchCalls).toEqual([
      `https://mirror.example/${UPDATE_OFFICIAL_MANIFEST_URL}`,
      UPDATE_OFFICIAL_MANIFEST_URL,
    ]);
    expect(await service.getAccelerator()).toBe('https://mirror.example/');
  });

  it('races accelerator and official manifests so a slow mirror cannot delay an official success', async () => {
    await service.saveAccelerator('https://slow.example');
    const slowUrl = `https://slow.example/${UPDATE_OFFICIAL_MANIFEST_URL}`;
    let releaseSlow!: () => void;
    transport.fetchGates.set(slowUrl, new Promise<void>((resolve) => { releaseSlow = resolve; }));
    transport.fetchFailures.add(slowUrl);
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<never>((_resolve, reject) => {
      timeoutId = setTimeout(() => reject(new Error('并行检查等待超时')), 80);
    });

    const pending = service.checkForUpdate({ versionName: '1.0.100', versionCode: 100001 });
    const result = await Promise.race([pending, timeout]);
    if (timeoutId !== null) clearTimeout(timeoutId);

    expect(result.source).toBe('official');
    expect(result.acceleratorPrefix).toBe('');
    expect(transport.fetchCalls).toEqual([slowUrl, UPDATE_OFFICIAL_MANIFEST_URL]);
    releaseSlow();
    await pending;
  });

  it('downloads through the accelerator, falls back on failure and reports progress', async () => {
    const accelerated = `https://mirror.example/${updateAssetUrl(GOOD_MANIFEST)}`;
    transport.downloadFailures.add(accelerated);
    const events: UpdateDownloadProgress[] = [];

    const downloaded = await service.downloadUpdate(GOOD_MANIFEST, 'https://mirror.example/', (progress) => events.push(progress));

    expect(downloaded).toMatchObject({ fileName: GOOD_MANIFEST.apkFile, size: GOOD_MANIFEST.size, sha256: GOOD_MANIFEST.sha256, source: 'official' });
    expect(transport.downloadCalls.map((call) => call.url)).toEqual([accelerated, updateAssetUrl(GOOD_MANIFEST)]);
    expect(transport.downloadCalls[0]).toMatchObject({ expectedSize: GOOD_MANIFEST.size, expectedSha256: GOOD_MANIFEST.sha256 });
    expect(events).toEqual([{ downloaded: GOOD_MANIFEST.size, total: GOOD_MANIFEST.size, percent: 100 }]);
    expect(transport.progressRemoved).toBe(true);
  });

  it('reports no update when the installed versionCode is equal or newer', async () => {
    const result = await service.checkForUpdate({ versionName: GOOD_MANIFEST.versionName, versionCode: GOOD_MANIFEST.versionCode });
    expect(result.available).toBe(false);
    expect(result.source).toBe('accelerated');
    expect(transport.fetchCalls[0]).toBe(`${DEFAULT_UPDATE_ACCELERATOR}${UPDATE_OFFICIAL_MANIFEST_URL}`);
  });

  it('persists background check feedback and restores it when the page is opened again', async () => {
    const registry = createServices(driver);
    registry.updates = service;
    setServiceRegistry(registry);
    setActivePinia(createPinia());
    const store = useUpdateStore();
    await store.checkForUpdate({ versionName: '1.0.100', versionCode: 100001 });

    expect(store.phase).toBe('available');
    expect(store.dialogOpen).toBe(true);
    expect(store.dialogKind).toBe('manual');
    expect(store.checkResult?.manifest.versionCode).toBe(GOOD_MANIFEST.versionCode);
    const persisted = JSON.parse(String(await registry.settings.get(UPDATE_STATE_SETTING_KEY)));
    expect(persisted).toMatchObject({ phase: 'available', checkResult: { manifest: GOOD_MANIFEST } });

    setActivePinia(createPinia());
    const restored = useUpdateStore();
    await restored.hydrate();
    expect(restored.phase).toBe('available');
    expect(restored.checkResult?.manifest).toEqual(GOOD_MANIFEST);
    expect(restored.dialogOpen).toBe(false);
  });

  it('keeps regular updates manual and only auto-opens a manifest explicitly marked majorUpdate', async () => {
    const registry = createServices(driver);
    registry.updates = service;
    setServiceRegistry(registry);
    setActivePinia(createPinia());
    const regularStore = useUpdateStore();
    await regularStore.checkMajorUpdateOnLaunch();
    expect(regularStore.lastMajorCheckAt).toBeGreaterThan(0);
    expect(regularStore.dialogOpen).toBe(false);
    expect(regularStore.checkResult).toBeNull();

    transport.manifest = { ...GOOD_MANIFEST, majorUpdate: true };
    setActivePinia(createPinia());
    const majorStore = useUpdateStore();
    await majorStore.checkMajorUpdateOnLaunch();
    expect(majorStore.phase).toBe('available');
    expect(majorStore.dialogOpen).toBe(true);
    expect(majorStore.dialogKind).toBe('major');
    expect(majorStore.checkResult?.manifest.majorUpdate).toBe(true);

    majorStore.closeUpdateDialog();
    expect(majorStore.dialogOpen).toBe(false);
  });

  it('suppresses major prompts for seven days after snooze and allows them again after expiry', async () => {
    const registry = createServices(driver);
    registry.updates = service;
    setServiceRegistry(registry);
    transport.manifest = { ...GOOD_MANIFEST, majorUpdate: true };
    setActivePinia(createPinia());
    const first = useUpdateStore();
    await first.checkMajorUpdateOnLaunch();
    expect(first.dialogOpen).toBe(true);

    await first.snoozeMajorUpdate();
    expect(first.dialogOpen).toBe(false);
    const until = Number(await registry.settings.get(UPDATE_MAJOR_SNOOZE_SETTING_KEY));
    expect(until).toBeGreaterThan(Date.now() + 6 * 86_400_000);

    setActivePinia(createPinia());
    const suppressed = useUpdateStore();
    await suppressed.checkMajorUpdateOnLaunch();
    expect(suppressed.lastMajorCheckAt).toBeGreaterThan(0);
    expect(suppressed.dialogOpen).toBe(false);
    expect(suppressed.checkResult).toBeNull();

    await registry.settings.set(UPDATE_MAJOR_SNOOZE_SETTING_KEY, '1');
    setActivePinia(createPinia());
    const afterExpiry = useUpdateStore();
    await afterExpiry.checkMajorUpdateOnLaunch();
    expect(afterExpiry.dialogOpen).toBe(true);
    expect(afterExpiry.dialogKind).toBe('major');
  });

  it('clears a persisted available-update card after the installed version catches up', async () => {
    const registry = createServices(driver);
    registry.updates = service;
    setServiceRegistry(registry);
    setActivePinia(createPinia());
    const store = useUpdateStore();
    await store.checkForUpdate({ versionName: '1.0.100', versionCode: 100001 });
    expect(store.phase).toBe('available');

    expect(await store.reconcileInstalled({ versionName: GOOD_MANIFEST.versionName, versionCode: GOOD_MANIFEST.versionCode })).toBe(true);
    expect(store.phase).toBe('idle');
    expect(store.checkResult).toBeNull();
    expect(store.error).toBe('');
    setActivePinia(createPinia());
    const restored = useUpdateStore();
    await restored.hydrate();
    expect(restored.phase).toBe('idle');
    expect(restored.checkResult).toBeNull();
  });

  it('keeps the release card and allows retrying after both download sources fail', async () => {
    const registry = createServices(driver);
    registry.updates = service;
    setServiceRegistry(registry);
    setActivePinia(createPinia());
    const store = useUpdateStore();
    await store.checkForUpdate({ versionName: '1.0.100', versionCode: 100001 });
    const officialAsset = updateAssetUrl(GOOD_MANIFEST);
    transport.downloadFailures.add(`${DEFAULT_UPDATE_ACCELERATOR}${officialAsset}`);
    transport.downloadFailures.add(officialAsset);

    await store.downloadAndInstall();
    expect(store.phase).toBe('error');
    expect(store.checkResult?.available).toBe(true);
    expect(store.error).toContain('官方源');

    transport.downloadFailures.clear();
    await store.downloadAndInstall();
    expect(store.phase).toBe('installer');
    expect(store.downloadedPath).toContain(GOOD_MANIFEST.apkFile);
    expect(store.error).toBe('');
  });
});
