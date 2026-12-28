import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { DatabaseManager } from '@/database';
import { MODEL_ICON_OPTIONS } from '@/constants/modelIcons';
import { PROVIDER_PRESETS, providerForModelRecord } from '@/constants/modelPresets';
import { createServices, ChatService, type ServiceRegistry } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { useAssistantStore } from '@/stores/assistant';
import { assistantModelWarning, modelRuntimeWarning } from '@/utils/assistantAvailability';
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

describe('model brand icons and availability messages', () => {
  it('bundles every supplied brand icon and maps presets and model records to it', () => {
    expect(MODEL_ICON_OPTIONS).toHaveLength(27);
    expect(new Set(MODEL_ICON_OPTIONS.map((item) => item.id)).size).toBe(27);
    expect(MODEL_ICON_OPTIONS.every((item) => item.url.length > 0)).toBe(true);
    const iconIds = new Set(MODEL_ICON_OPTIONS.map((item) => item.id));
    expect(PROVIDER_PRESETS.every((item) => !item.iconId || iconIds.has(item.iconId))).toBe(true);
    expect(providerForModelRecord({ name: 'Kimi 月之暗面', baseUrl: 'https://api.moonshot.cn/v1', modelName: 'moonshot-v1-8k' })?.iconId).toBe('kimi');
    expect(providerForModelRecord({ name: 'Moonshot', baseUrl: 'https://api.moonshot.cn/v1', modelName: 'moonshot-v1-32k' })?.iconId).toBe('moonshot');
    expect(providerForModelRecord({ name: '自定义', baseUrl: 'https://api.deepseek.com/v1', modelName: 'other' })?.iconId).toBe('deepseek');
  });

  it('explains missing configuration in red-alert copy and always points to manual memo creation', () => {
    const missingModel = assistantModelWarning({ enabledModelCount: 0, selectedModelName: null, selectedModelHasKey: false });
    expect(missingModel).toContain('模型未配置');
    expect(missingModel).toContain('手动添加备忘录');
    const missingKey = assistantModelWarning({ enabledModelCount: 1, selectedModelName: '备用模型', selectedModelHasKey: false });
    expect(missingKey).toContain('未配置 API Key');
    expect(missingKey).toContain('手动添加备忘录');
    expect(assistantModelWarning({ enabledModelCount: 1, selectedModelName: '可用模型', selectedModelHasKey: true })).toBeNull();
    expect(modelRuntimeWarning('模型暂时没有响应：连接超时')).toContain('手动添加备忘录');
    expect(modelRuntimeWarning('对话保存失败')).toBeNull();
  });
});

describe('assistant model switching', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let services: ServiceRegistry;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    services = createServices(driver);
    setServiceRegistry(services);
    vi.stubGlobal('localStorage', new MemoryStorage());
    await services.agents.ensureBuiltinAgents();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await manager.close();
  });

  it('persists the selected enabled model on the single memo agent and uses it for the next chat turn', async () => {
    const first = await services.models.create({ name: '默认模型', baseUrl: 'https://first.example.test/v1', modelName: 'first-model', apiKey: 'sk-first' });
    const second = await services.models.create({ name: '备用模型', baseUrl: 'https://second.example.test/v1', modelName: 'second-model', apiKey: 'sk-second', isDefault: false });
    setActivePinia(createPinia());
    const store = useAssistantStore();
    await store.initialize();
    expect(store.models.map((item) => item.id)).toEqual([first.id, second.id]);
    expect(store.selectedModelId).toBe(first.id);
    expect(store.modelHasKey[second.id]).toBe(true);

    await store.selectModel(second.id);
    expect(store.selectedModelId).toBe(second.id);
    expect((await services.agents.findById('builtin-general'))?.modelId).toBe(second.id);

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: JSON.stringify({ action: 'create', title: '买牛奶', schedule_requested: false }) }, finish_reason: 'stop' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    const reply = await new ChatService().send({ userMessage: '记得买牛奶' });
    expect(reply.model.id).toBe(second.id);
    expect(reply.finalText).toContain('便签');
  });

  it('refreshes concrete provider models and selects a model name such as flash or pro for chat', async () => {
    const provider = await services.models.create({ name: '厂商模型', baseUrl: 'https://catalog.example.test/v1', modelName: 'default-chat', apiKey: 'sk-catalog' });
    setActivePinia(createPinia());
    const store = useAssistantStore();
    await store.initialize();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: 'model-flash' }, { id: 'model-pro' }, { id: 'default-chat' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: JSON.stringify({ action: 'create', title: '买牛奶', schedule_requested: false }) }, finish_reason: 'stop' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    await store.refreshModelCatalog(provider.id);
    expect(store.modelCatalogs[provider.id]?.models).toEqual(expect.arrayContaining(['model-flash', 'model-pro', 'default-chat']));

    await store.selectConcreteModel(provider.id, 'model-pro');
    expect(store.models.find((item) => item.id === provider.id)?.modelName).toBe('model-pro');
    expect((await services.agents.findById('builtin-general'))?.modelId).toBe(provider.id);
    const reply = await new ChatService().send({ userMessage: '记得买牛奶' });
    expect(reply.model.modelName).toBe('model-pro');
    const chatRequest = JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body)) as { model: string };
    expect(chatRequest.model).toBe('model-pro');
  });

  it('shows only the saved model before an online refresh and never injects stale built-in models', async () => {
    const provider = await services.models.create({ name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', modelName: 'current-private-model', apiKey: 'sk-current' });
    setActivePinia(createPinia());
    const store = useAssistantStore();
    await store.initialize();
    expect(store.modelCatalogs[provider.id]?.models).toEqual(['current-private-model']);
    expect(store.modelCatalogs[provider.id]?.models).not.toContain('deepseek-chat');
  });

  it('refreshes an unsaved draft with its API Key and reports an error instead of falling back to presets', async () => {
    const provider = await services.models.create({ name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', modelName: 'old-custom-model', apiKey: 'sk-old' });
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('catalog unavailable'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: 'newest-chat' }, { id: 'newest-pro' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const failed = await services.models.fetchAvailableModels(provider.id);
    expect(failed).toMatchObject({ models: [], source: 'unavailable' });
    expect(failed.message).toContain('刷新厂商模型失败');

    const missingKey = await services.models.fetchAvailableModelsForDraft({ baseUrl: 'https://draft.example.test/v1', apiKey: '' });
    expect(missingKey).toMatchObject({ models: [], source: 'unavailable' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const draft = await services.models.fetchAvailableModelsForDraft({ baseUrl: 'https://draft.example.test/v1/', apiKey: 'sk-draft' });
    expect(draft).toMatchObject({ models: ['newest-chat', 'newest-pro'], source: 'remote' });
    expect(fetchMock).toHaveBeenLastCalledWith('https://draft.example.test/v1/models', expect.objectContaining({ cache: 'no-store', signal: expect.any(AbortSignal) }));
  });
});
