import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseManager } from '@/database';
import { createServices, parseWebDavFileNames, type ServiceRegistry } from '@/services';
import { iconBridge } from '@/native/iconBridge';
import { getSecret } from '@/security';
import { PREFERENCES_STORAGE_KEY } from '@/stores/preferences';
import { backupFileNameFormat, createBackupFileName, parseBackupFileName } from '@/utils/backupNaming';
import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe('config and data backup scopes', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let services: ServiceRegistry;
  let storage: MemoryStorage;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    services = createServices(driver);
    storage = new MemoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await manager.close();
  });

  it('backs up and restores appearance, avatar, icon and non-secret settings without touching business data', async () => {
    const originalPreferences = {
      theme: 'dark', accent: '#123456', avatar: 'data:image/png;base64,avatar-demo',
      navOrder: ['notes', 'memo', 'alarm', 'assistant'], hiddenNav: ['assistant'], onboardingDone: true,
    };
    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(originalPreferences));
    await iconBridge.setIcon('glow');
    await services.settings.set('alarm.settings.v1', JSON.stringify({ defaultEnabled: true, notificationMode: 'sound_vibrate', ringMode: 'three', followUpMinutes: 5 }));
    await services.settings.set('category.custom_icons.v1', JSON.stringify(['🧠', '🍀']));
    await services.backup.setLocalBackupDirectory('MyBackups/AI-Memo');
    await services.webdav.setConfig({ baseUrl: 'https://dav.example.test/dav', username: 'tester', password: 'dav-secret-password', remoteDir: 'ai-memo', autoBackupEnabled: false });
    const memo = await services.memo.create({ title: '配置恢复不能覆盖的业务备忘录' });
    const exported = await services.backup.exportScopedBackup('config');

    expect(exported.fileName).toMatch(/^ai-memo-config-\d{8}-\d{6}\.json$/);
    expect(parseBackupFileName(exported.fileName)).toMatchObject({ scope: 'config', encrypted: false });
    expect(exported.json).toContain('avatar-demo');
    expect(exported.json).not.toContain('dav-secret-password');
    expect(exported.json).not.toContain('配置恢复不能覆盖的业务备忘录');
    const parsed = JSON.parse(exported.json) as { config: { appSettings: Record<string, string> } };
    expect(parsed.config.appSettings['webdav.config']).not.toContain('password');

    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ theme: 'light', avatar: 'preset:default' }));
    await iconBridge.setIcon('brain');
    await services.settings.set('alarm.settings.v1', '{"changed":true}');
    await services.settings.set('category.custom_icons.v1', '[]');
    await services.backup.setLocalBackupDirectory('OtherFolder');
    await services.memo.create({ title: '配置恢复前新增的备忘录' });
    const imported = await services.backup.importBackup(exported.json, '', 'config');
    expect(imported.scope).toBe('config');
    expect(JSON.parse(storage.getItem(PREFERENCES_STORAGE_KEY) || '{}')).toMatchObject(originalPreferences);
    expect(iconBridge.getStyle()).toBe('glow');
    expect(await services.settings.get('alarm.settings.v1')).toContain('"ringMode":"three"');
    expect(await services.settings.get('category.custom_icons.v1')).toContain('🍀');
    expect(await services.backup.getLocalBackupDirectory()).toBe('MyBackups/AI-Memo');
    expect((await services.memo.list()).map((item) => item.title)).toEqual(['配置恢复不能覆盖的业务备忘录', '配置恢复前新增的备忘录']);
    expect((await services.memo.findById(memo.id))?.deletedAt).toBeNull();
  });

  it('backs up and restores memos, notes, categories and reminders without overwriting configuration', async () => {
    const category = await services.category.create({ name: '备份工作', icon: '💼' });
    const memo = await services.memo.create({ title: '备份内的备忘录', categoryId: category.id, scheduledAt: Date.now() + 3_600_000 });
    const note = await services.quickNotes.create('备份内的便签', '正文', null, category.id);
    await services.settings.set('alarm.settings.v1', '{"source":"before"}');
    const exported = await services.backup.exportScopedBackup('data');
    expect(parseBackupFileName(exported.fileName)).toMatchObject({ scope: 'data', encrypted: false });
    const document = JSON.parse(exported.json) as { format: string; tables: Record<string, unknown[]> };
    expect(document.format).toBe('aimemo-data');
    expect(document.tables.memo).toHaveLength(1);
    expect(document.tables.quick_notes).toHaveLength(1);
    expect((document.tables.quick_notes as Array<{ category_id: string }> | undefined)?.[0]).toMatchObject({ category_id: category.id });
    expect(document.tables).not.toHaveProperty('app_settings');
    expect(exported.json).not.toContain('aimemo.preferences');

    await services.memo.create({ title: '恢复时需要被覆盖的新备忘录' });
    await services.quickNotes.create('恢复时需要被覆盖的新便签', '新正文');
    await services.settings.set('alarm.settings.v1', '{"source":"after"}');
    const imported = await services.backup.importBackup(exported.json, '', 'data');
    expect(imported.scope).toBe('data');
    expect((await services.memo.list()).map((item) => item.id)).toEqual([memo.id]);
    expect((await services.quickNotes.list()).map((item) => item.id)).toEqual([note.id]);
    expect((await services.quickNotes.findById(note.id))?.categoryId).toBe(category.id);
    expect((await services.category.listEnabled()).map((item) => item.name)).toContain('备份工作');
    expect(await services.settings.get('alarm.settings.v1')).toBe('{"source":"after"}');
  });

  it('rejects wrong scopes and wrong passwords for encrypted scoped backups', async () => {
    await services.memo.create({ title: '加密配置不应包含我' });
    const exported = await services.backup.exportScopedBackup('config', 'secret123');
    expect(exported.encrypted).toBe(true);
    expect(exported.fileName).toContain('-encrypted.json');
    expect(exported.json).not.toContain('aimemo-config');
    await expect(services.backup.importBackup(exported.json, 'wrong-password', 'config')).rejects.toThrow('解密失败');
    await expect(services.backup.importBackup(exported.json, '', 'config')).rejects.toThrow('请输入');
    expect((await services.backup.importBackup(exported.json, 'secret123', 'config')).scope).toBe('config');
    const plainConfig = await services.backup.exportScopedBackup('config');
    await expect(services.backup.importBackup(plainConfig.json, '', 'data')).rejects.toThrow('配置备份');
    const plainData = await services.backup.exportScopedBackup('data');
    await expect(services.backup.importBackup(plainData.json, '', 'config')).rejects.toThrow('数据备份');
  });

  it('migrates a legacy plaintext WebDAV password into secure storage', async () => {
    await services.settings.set('webdav.config', JSON.stringify({ baseUrl: 'https://dav.example.test', username: 'legacy', password: 'legacy-secret', remoteDir: 'ai-memo', autoBackupEnabled: false }));
    const config = await services.webdav.getConfig();
    expect(config).toMatchObject({ username: 'legacy', password: 'legacy-secret' });
    expect(await getSecret('webdav.password')).toBe('legacy-secret');
    expect(await services.settings.get('webdav.config')).not.toContain('legacy-secret');
    await services.webdav.setConfig({ ...config, password: 'new-secret' });
    expect(await services.settings.get('webdav.config')).not.toContain('new-secret');
    expect((await services.webdav.getConfig()).password).toBe('new-secret');
  });

  it('defaults and normalizes the configurable local backup directory', async () => {
    expect(await services.backup.getLocalBackupDirectory()).toBe('AI-Memo');
    expect(await services.backup.setLocalBackupDirectory('  My\\Backups//Memo  ')).toBe('My/Backups/Memo');
    expect(await services.backup.getLocalBackupDirectory()).toBe('My/Backups/Memo');
    await expect(services.backup.setLocalBackupDirectory('')).rejects.toThrow('不能为空');
    await expect(services.backup.setLocalBackupDirectory('../outside')).rejects.toThrow('格式不正确');
  });

  it('runs config and data interval backups independently, increments to the next interval, and mirrors to configured WebDAV', async () => {
    const now = new Date(2026, 11, 27, 8, 0, 0, 0).getTime();
    const writes: Array<{ fileName: string; directory: string; path: string }> = [];
    const uploads: string[] = [];
    const tracked = createServices(driver, {
      trackBackupChanges: true,
      now: () => now,
      saveLocalBackupFile: async (fileName, _json, directory) => {
        const resolvedDirectory = directory ?? 'AI-Memo';
        const path = `/Download/${resolvedDirectory}/${fileName}`;
        writes.push({ fileName, directory: resolvedDirectory, path });
        return { fileName, path, uri: null };
      },
    });
    vi.spyOn(tracked.webdav, 'getConfig').mockResolvedValue({ baseUrl: 'https://dav.example.test', username: 'tester', password: 'secret', remoteDir: 'ai-memo', autoBackupEnabled: false });
    vi.spyOn(tracked.webdav, 'uploadBackup').mockImplementation(async (fileName) => {
      uploads.push(fileName);
      return { fileName, remotePath: `https://dav.example.test/ai-memo/${fileName}` };
    });
    const automation = tracked.backupAutomation;
    expect((await automation.getSnapshot()).plans).toEqual({
      config: { mode: 'manual', interval: 'daily', targets: { local: true, webdav: false } },
      data: { mode: 'manual', interval: 'daily', targets: { local: true, webdav: false } },
    });

    await automation.setPlan('config', { mode: 'interval', interval: 'hourly', targets: { local: true, webdav: true } });
    await automation.tick(now + 3_599_999);
    expect(writes).toHaveLength(0);
    let snapshot = await automation.tick(now + 3_600_000);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ directory: 'AI-Memo', path: expect.stringContaining('/Download/AI-Memo/ai-memo-config-') });
    expect(uploads).toEqual([writes[0]!.fileName]);
    expect(snapshot.state.config).toMatchObject({ lastTrigger: 'interval', lastSuccessAt: now + 3_600_000, lastLocalFile: writes[0]!.fileName, lastRemoteFile: writes[0]!.fileName, lastError: null });
    await automation.tick(now + 7_199_999);
    expect(writes).toHaveLength(1);

    await automation.setPlan('data', { mode: 'interval', interval: 'weekly' });
    await automation.tick(now + 7 * 24 * 60 * 60 * 1000 - 1);
    expect(writes).toHaveLength(2);
    snapshot = await automation.tick(now + 7 * 24 * 60 * 60 * 1000);
    expect(writes).toHaveLength(3);
    expect(writes[2]).toMatchObject({ directory: 'AI-Memo', path: expect.stringContaining('/Download/AI-Memo/ai-memo-data-') });
    expect(uploads).toHaveLength(2);
    expect(snapshot.plans.data).toEqual({ mode: 'interval', interval: 'weekly', targets: { local: true, webdav: false } });
    expect(snapshot.state.data.lastTrigger).toBe('interval');
  });

  it('marks real config and data writes dirty only in change mode, runs both scopes after debounce semantics, and leaves manual mode untouched', async () => {
    const now = new Date(2026, 11, 27, 9, 0, 0, 0).getTime();
    const writes: string[] = [];
    const tracked = createServices(driver, {
      trackBackupChanges: true,
      now: () => now,
      saveLocalBackupFile: async (fileName) => {
        writes.push(fileName);
        return { fileName, path: `/Download/AI-Memo/${fileName}`, uri: null };
      },
    });
    vi.spyOn(tracked.webdav, 'getConfig').mockResolvedValue({ baseUrl: '', username: '', password: '', remoteDir: 'ai-memo', autoBackupEnabled: false });
    const automation = tracked.backupAutomation;
    await automation.setPlan('config', { mode: 'on_change' });
    await automation.setPlan('data', { mode: 'on_change' });
    await tracked.settings.set('alarm.settings.v1', JSON.stringify({ defaultEnabled: false }));
    await tracked.quickNotes.create('触发改动备份', '正文');
    let snapshot = await automation.getSnapshot();
    expect(snapshot.state.config.dirty).toBe(true);
    expect(snapshot.state.data.dirty).toBe(true);
    expect(writes).toHaveLength(0);

    snapshot = await automation.tick(now);
    expect(writes).toHaveLength(2);
    expect(writes.some((name) => name.startsWith('ai-memo-config-'))).toBe(true);
    expect(writes.some((name) => name.startsWith('ai-memo-data-'))).toBe(true);
    expect(snapshot.state.config).toMatchObject({ dirty: false, lastTrigger: 'change', lastSuccessAt: now, lastRemoteFile: null });
    expect(snapshot.state.data).toMatchObject({ dirty: false, lastTrigger: 'change', lastSuccessAt: now, lastRemoteFile: null });

    await automation.setPlan('data', { mode: 'manual' });
    await tracked.quickNotes.create('手动模式不自动备份', '正文');
    snapshot = await automation.tick(now + 60_000);
    expect(snapshot.state.data.dirty).toBe(false);
    expect(writes).toHaveLength(2);
  });

  it('records structured failure mode, target and reason for partial WebDAV failure and full local permission failure', async () => {
    const now = new Date(2026, 11, 27, 10, 0, 0, 0).getTime();
    const tracked = createServices(driver, {
      trackBackupChanges: true,
      now: () => now,
      saveLocalBackupFile: async (fileName) => {
        if (fileName.startsWith('ai-memo-config-')) throw new Error('没有写入权限（EACCES）');
        return { fileName, path: `/Download/AI-Memo/${fileName}`, uri: null };
      },
    });
    vi.spyOn(tracked.webdav, 'getConfig').mockResolvedValue({ baseUrl: 'https://dav.example.test', username: 'tester', password: 'secret', remoteDir: 'ai-memo', autoBackupEnabled: false });
    vi.spyOn(tracked.webdav, 'uploadBackup').mockRejectedValue(new Error('WebDAV 未连通：HTTP 503'));
    const automation = tracked.backupAutomation;
    await automation.setPlan('data', { mode: 'interval', interval: 'hourly', targets: { local: true, webdav: true } });
    let snapshot = await automation.tick(now + 3_600_000);
    expect(snapshot.state.data).toMatchObject({
      lastOutcome: 'partial', lastMode: 'interval', lastInterval: 'hourly', lastTrigger: 'interval',
      lastRemoteFile: null, lastFailures: [{ target: 'webdav', reason: 'WebDAV 未连通：HTTP 503' }],
      lastError: 'WebDAV 备份失败：WebDAV 未连通：HTTP 503',
    });
    expect(snapshot.state.data.lastLocalFile).toMatch(/^ai-memo-data-/);
    expect(snapshot.state.data.lastSuccessAt).toBe(now + 3_600_000);

    await automation.setPlan('config', { mode: 'on_change', targets: { local: true, webdav: false } });
    await tracked.settings.set('alarm.settings.v1', JSON.stringify({ defaultEnabled: false }));
    snapshot = await automation.tick(now + 3_600_001);
    expect(snapshot.state.config).toMatchObject({
      lastOutcome: 'failed', lastMode: 'on_change', lastInterval: null, lastTrigger: 'change',
      lastLocalFile: null, lastRemoteFile: null, dirty: true,
      lastFailures: [{ target: 'local', reason: '没有写入权限（EACCES）' }],
      lastError: '本地备份失败：没有写入权限（EACCES）',
    });
    expect(snapshot.state.config.lastSuccessAt).toBeNull();
    const failedAttemptAt = snapshot.state.config.lastAttemptAt;
    snapshot = await automation.dismissResult('config');
    expect(snapshot.state.config).toMatchObject({
      lastAttemptAt: failedAttemptAt, lastOutcome: null, lastFailures: [], lastError: null, dirty: false,
      lastLocalFile: null, lastRemoteFile: null,
    });
  });
});

describe('backup naming and WebDAV response parsing', () => {
  it('uses clear config/data timestamped names and detects encryption', () => {
    const date = new Date(2026, 11, 26, 20, 45, 9);
    expect(createBackupFileName('config', false, date)).toBe('ai-memo-config-20261226-204509.json');
    expect(createBackupFileName('data', true, date)).toBe('ai-memo-data-20261226-204509-encrypted.json');
    expect(backupFileNameFormat('data', true)).toBe('ai-memo-data-YYYYMMDD-HHmmss-encrypted.json');
    expect(parseBackupFileName('ai-memo-data-20261226-204509-encrypted.json')).toMatchObject({ scope: 'data', encrypted: true, timestamp: date.getTime() });
    expect(parseBackupFileName('other.json')).toBeNull();
  });

  it('parses different WebDAV namespace prefixes, absolute URLs and URL-encoded filenames', () => {
    const xml = `<?xml version="1.0"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>/dav/ai-memo/</D:href></D:response><D:response><D:href>/dav/ai-memo/ai-memo-data-20261226-204509.json</D:href></D:response><d:response><d:href>https://dav.example.test/dav/ai-memo/ai-memo-config-20261226-204510-encrypted.json</d:href></d:response><lp1:response><lp1:href>/dav/ai-memo/readme%20note.txt</lp1:href></lp1:response></D:multistatus>`;
    expect(parseWebDavFileNames(xml)).toEqual([
      'ai-memo-data-20261226-204509.json',
      'ai-memo-config-20261226-204510-encrypted.json',
      'readme note.txt',
    ]);
  });
});
