import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ASSISTANT_PROMPT, SINGLE_ASSISTANT_ID } from '@/ai';
import type { DatabaseManager } from '@/database';
import { iconBridge } from '@/native/iconBridge';
import { reminderBridge } from '@/native/reminderBridge';
import { getSecret } from '@/security';
import { DATA_TABLES, DEFAULT_ALARM_SETTINGS, createServices, type ServiceRegistry } from '@/services';
import { CATEGORY_FILTER_STORAGE_KEY } from '@/stores/app';
import { PREFERENCES_STORAGE_KEY } from '@/stores/preferences';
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

async function rowCount(driver: SqlJsDriver, table: string): Promise<number> {
  return Number((await driver.query<{ count: number }>(`SELECT COUNT(*) AS count FROM ${table}`))[0]?.count ?? 0);
}

describe('configuration and data initialization', () => {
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
    await services.agents.ensureBuiltinAgents();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await manager.close();
  });

  it('initializes configuration, credentials and AI bindings while preserving business data', async () => {
    const model = await services.models.create({
      name: '待初始化模型', baseUrl: 'https://model.example.test/v1', modelName: 'chat-model', apiKey: 'sk-config-reset',
    });
    await services.models.create({
      name: '待初始化语音模型', purpose: 'speech', baseUrl: 'https://speech.example.test/v1', modelName: 'speech-model', apiKey: 'sk-speech-reset',
    });
    await services.agents.update(SINGLE_ASSISTANT_ID, { modelId: model.id, temperature: 0.9 });
    await services.prompts.saveCustom(SINGLE_ASSISTANT_ID, '这是一段应在配置初始化后清除的自定义提示词。');
    await services.webdav.setConfig({ baseUrl: 'https://dav.example.test', username: 'tester', password: 'dav-config-reset', remoteDir: 'memo', autoBackupEnabled: true });
    await services.backup.setLocalBackupDirectory('CustomBackups');
    await services.settings.set('alarm.settings.v1', JSON.stringify({ defaultEnabled: false, notificationMode: 'silent', ringMode: 'three', followUpMinutes: 10 }));
    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({
      theme: 'dark', accent: '#123456', avatar: 'preset:cat', navOrder: ['notes', 'alarm', 'assistant', 'memo'], hiddenNav: ['assistant'],
      onboardingDone: true, categoryOrder: ['work'], hiddenCategories: ['life'], cardHeight: 'comfortable', glassRadius: 'large', glassBlur: 'strong', glassOpacity: 'solid',
    }));
    storage.setItem(CATEGORY_FILTER_STORAGE_KEY, 'work');
    await iconBridge.setIcon('glow');

    const category = await services.category.create({ name: '应保留分类', icon: '💼' });
    const memo = await services.memo.create({ title: '配置初始化应保留的备忘录', categoryId: category.id });
    const note = await services.quickNotes.create('配置初始化应保留的便签', '正文', null, category.id);
    const conversation = await services.conversations.create({
      title: '应保留的历史', agentId: SINGLE_ASSISTANT_ID, agentName: '备忘录智能体', modelId: model.id, modelName: 'chat-model',
      promptVersionId: null, promptVersionSnapshot: null,
    });
    const message = await services.conversations.append(conversation.id, { role: 'user', content: '原来的对话' });

    await services.initialization.initializeConfig();

    expect(JSON.parse(storage.getItem(PREFERENCES_STORAGE_KEY) || '{}')).toMatchObject({
      theme: 'system', accent: '#4f8cff', avatar: 'preset:default', navOrder: ['memo', 'assistant', 'alarm', 'notes'], hiddenNav: [],
      onboardingDone: true, categoryOrder: [], hiddenCategories: [], cardHeight: 'standard', glassRadius: 'medium', glassBlur: 'standard', glassOpacity: 'standard',
    });
    expect(storage.getItem(CATEGORY_FILTER_STORAGE_KEY)).toBeNull();
    expect(iconBridge.getStyle()).toBe('brain');
    expect(await services.models.list()).toEqual([]);
    expect(await getSecret('model_api_key:' + model.id)).toBeNull();
    expect(await getSecret('webdav.password')).toBeNull();
    expect((await services.agents.findById(SINGLE_ASSISTANT_ID))?.modelId).toBeNull();
    expect((await services.agents.findById(SINGLE_ASSISTANT_ID))?.temperature).toBeNull();
    expect((await services.prompts.getEffective(SINGLE_ASSISTANT_ID)).source).toBe('default');
    expect((await services.prompts.getEffective(SINGLE_ASSISTANT_ID)).content).toBe(DEFAULT_ASSISTANT_PROMPT);
    expect(await rowCount(driver, 'ai_prompt_versions')).toBe(0);
    expect(await rowCount(driver, 'app_settings')).toBe(0);
    expect(await services.alarmSettings.get()).toEqual(DEFAULT_ALARM_SETTINGS);
    expect(await services.backup.getLocalBackupDirectory()).toBe('AI-Memo');
    expect(await services.webdav.getConfig()).toMatchObject({ baseUrl: '', username: '', password: '', autoBackupEnabled: false });

    expect((await services.memo.findById(memo.id))?.title).toBe('配置初始化应保留的备忘录');
    expect((await services.quickNotes.findById(note.id))?.title).toBe('配置初始化应保留的便签');
    expect((await services.category.listEnabled()).map((item) => item.id)).toEqual([category.id]);
    expect((await services.conversations.messages(conversation.id)).map((item) => item.id)).toEqual([message.id]);
  });

  it('cancels native alarms and clears every business table while preserving configuration and credentials', async () => {
    const model = await services.models.create({
      name: '数据初始化应保留模型', baseUrl: 'https://model.example.test/v1', modelName: 'chat-model', apiKey: 'sk-data-keep',
    });
    await services.agents.update(SINGLE_ASSISTANT_ID, { modelId: model.id });
    await services.webdav.setConfig({ baseUrl: 'https://dav.example.test', username: 'tester', password: 'dav-data-keep', remoteDir: 'memo', autoBackupEnabled: false });
    await services.backup.setLocalBackupDirectory('KeepBackups');
    await services.settings.set('alarm.settings.v1', JSON.stringify({ defaultEnabled: false, notificationMode: 'vibrate', ringMode: 'three', followUpMinutes: 3 }));
    const savedPreferences = JSON.stringify({ theme: 'dark', onboardingDone: true, avatar: 'preset:cat' });
    storage.setItem(PREFERENCES_STORAGE_KEY, savedPreferences);
    storage.setItem(CATEGORY_FILTER_STORAGE_KEY, 'work');
    await iconBridge.setIcon('glow');

    const category = await services.category.create({ name: '待清空分类', icon: '📚' });
    const memo = await services.memo.create({ title: '待清空备忘录', categoryId: category.id, scheduledAt: Date.now() + 3_600_000 });
    const reminder = await services.reminder.schedule(memo.id, Date.now() + 3_600_000);
    await services.quickNotes.create('待清空便签', '正文', null, category.id);
    const conversation = await services.conversations.create({
      title: '待清空会话', agentId: SINGLE_ASSISTANT_ID, agentName: '备忘录智能体', modelId: model.id, modelName: 'chat-model',
      promptVersionId: null, promptVersionSnapshot: null,
    });
    await services.conversations.append(conversation.id, { role: 'user', content: '待清空消息' });
    const now = Date.now();
    await driver.execute('INSERT INTO operation_logs (id, batch_id, action_type, created_at) VALUES (?, ?, ?, ?)', ['init-log', 'init-batch', 'create', now]);
    await driver.execute('INSERT INTO category_suggestions (id, memo_id, suggested_category_id, confidence, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)', ['init-suggestion', memo.id, category.id, 0.9, 'pending', now, now + 60_000]);
    await driver.execute('INSERT INTO reminder_fires (id, reminder_id, memo_id, title, content, scheduled_at, fired_at) VALUES (?, ?, ?, ?, ?, ?, ?)', ['init-fire', reminder.id, memo.id, memo.title, '', now, now]);
    await driver.execute('INSERT INTO usage_events (id, event_type, amount, created_at) VALUES (?, ?, ?, ?)', ['init-usage', 'model_request', 1, now]);
    await driver.execute('INSERT INTO assistant_operations (id, user_message, action, status, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', ['init-operation', '原话', 'create', 'succeeded', '{}', now, now]);
    for (const table of DATA_TABLES) expect(await rowCount(driver, table), `${table} 应已有测试数据`).toBeGreaterThan(0);

    const cancel = vi.spyOn(reminderBridge, 'cancel').mockResolvedValue(undefined);
    const clearTriggered = vi.spyOn(reminderBridge, 'clearTriggered').mockResolvedValue(undefined);
    await services.initialization.initializeData();

    expect(cancel).toHaveBeenCalledWith(reminder.id);
    expect(clearTriggered).toHaveBeenCalled();
    for (const table of DATA_TABLES) expect(await rowCount(driver, table), `${table} 应被清空`).toBe(0);
    expect(storage.getItem(CATEGORY_FILTER_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(PREFERENCES_STORAGE_KEY)).toBe(savedPreferences);
    expect(iconBridge.getStyle()).toBe('glow');
    expect(await services.backup.getLocalBackupDirectory()).toBe('KeepBackups');
    expect((await services.models.list()).map((item) => item.id)).toEqual([model.id]);
    expect(await getSecret('model_api_key:' + model.id)).toBe('sk-data-keep');
    expect((await services.webdav.getConfig()).password).toBe('dav-data-keep');
    expect((await services.agents.findById(SINGLE_ASSISTANT_ID))?.modelId).toBe(model.id);
    expect((await services.alarmSettings.get()).defaultEnabled).toBe(false);
    expect(await services.settings.get('alarm.settings.v1')).toContain('"followUpMinutes":3');
  });

  it('keeps all data when a native alarm cannot be cancelled', async () => {
    const memo = await services.memo.create({ title: '取消失败时不能误删', scheduledAt: Date.now() + 3_600_000 });
    await services.reminder.schedule(memo.id, Date.now() + 3_600_000);
    vi.spyOn(reminderBridge, 'cancel').mockRejectedValueOnce(new Error('permission denied'));

    await expect(services.initialization.initializeData()).rejects.toThrow('数据尚未清空');

    expect((await services.memo.findById(memo.id))?.title).toBe('取消失败时不能误删');
    expect(await rowCount(driver, 'reminder')).toBe(1);
  });
});
