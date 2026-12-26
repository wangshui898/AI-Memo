import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { DatabaseManager } from '@/database';
import { createServices, type ServiceRegistry } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { useAssistantStore } from '@/stores/assistant';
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

const NOW = new Date(2026, 11, 25, 10, 0, 0, 0).getTime();
const WAV_BASE64 = 'UklGRg=='; // RIFF magic；请求层只负责按原字节封装 multipart。

describe('purpose-aware models and cloud speech input', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let services: ServiceRegistry;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    services = createServices(driver);
    setServiceRegistry(services);
    vi.stubGlobal('localStorage', new MemoryStorage());
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await services.agents.ensureBuiltinAgents();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await manager.close();
  });

  it('keeps independent defaults for chat and speech models and filters by purpose', async () => {
    const chatA = await services.models.create({ name: '对话 A', baseUrl: 'https://chat-a.example.test/v1', modelName: 'chat-a', isDefault: false });
    const chatB = await services.models.create({ name: '对话 B', baseUrl: 'https://chat-b.example.test/v1', modelName: 'chat-b' });
    const speechA = await services.models.create({ purpose: 'speech', name: '语音 A', baseUrl: 'https://speech-a.example.test/v1', modelName: 'speech-a', isDefault: false });
    const speechB = await services.models.create({ purpose: 'speech', name: '语音 B', baseUrl: 'https://speech-b.example.test/v1', modelName: 'speech-b' });

    expect(chatA).toMatchObject({ purpose: 'chat', isDefault: 1 });
    expect(chatB).toMatchObject({ purpose: 'chat', isDefault: 0 });
    expect(speechA).toMatchObject({ purpose: 'speech', isDefault: 1 });
    expect(speechB).toMatchObject({ purpose: 'speech', isDefault: 0 });

    await services.models.setDefault(chatB.id);
    expect((await services.models.list('chat')).filter((model) => model.isDefault === 1).map((model) => model.id)).toEqual([chatB.id]);
    expect((await services.models.list('speech')).filter((model) => model.isDefault === 1).map((model) => model.id)).toEqual([speechA.id]);

    await services.models.setDefault(speechB.id);
    expect((await services.models.list('chat')).filter((model) => model.isDefault === 1).map((model) => model.id)).toEqual([chatB.id]);
    expect((await services.models.list('speech')).filter((model) => model.isDefault === 1).map((model) => model.id)).toEqual([speechB.id]);
    expect(await services.models.list()).toHaveLength(4);
  });

  it('reports missing speech configuration and validates configurable duration and language', async () => {
    const missingModel = await services.speechInput.availability();
    expect(missingModel).toMatchObject({ available: false, modelId: null, maxDurationSeconds: 60 });
    expect(missingModel.reason).toContain('全局禁用');
    expect(missingModel.reason).toContain('仅可使用键盘输入');
    await expect(services.speechInput.saveSettings({ maxDurationSeconds: 45 as never })).rejects.toThrow('30、60 或 120');
    const saved = await services.speechInput.saveSettings({ language: 'en', maxDurationSeconds: 120 });
    expect(saved).toEqual({ language: 'en', maxDurationSeconds: 120 });
    expect(await services.speechInput.getSettings()).toEqual(saved);

    await services.models.create({ name: '语音', purpose: 'speech', baseUrl: 'https://speech.example.test/v1', modelName: 'asr-test' });
    const noKey = await services.speechInput.availability();
    expect(noKey.available).toBe(false);
    expect(noKey.reason).toContain('API Key');
    expect(noKey.reason).toContain('全局禁用');
    expect(noKey.reason).toContain('仅可使用键盘输入');
  });

  it('posts a temporary WAV as multipart to the configured speech model and returns only text', async () => {
    await services.models.create({ name: 'OpenAI', purpose: 'speech', baseUrl: 'https://api.openai.com/v1', modelName: 'gpt-4o-mini-transcribe', apiKey: 'sk-speech-secret' });
    await services.speechInput.saveSettings({ language: 'zh', maxDurationSeconds: 60 });
    const available = await services.speechInput.availability();
    expect(available).toMatchObject({ available: true, modelName: 'gpt-4o-mini-transcribe', maxDurationSeconds: 60, supportsLanguage: true });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: '  明天下午三点开会  ' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));

    const text = await services.speechInput.transcribe({ base64: WAV_BASE64, mimeType: 'audio/wav', durationMs: 1200 });
    expect(text).toBe('明天下午三点开会');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect(init.method).toBe('POST');
    expect(init.cache).toBe('no-store');
    expect(init.headers).toEqual({ Authorization: 'Bearer sk-speech-secret' });
    expect(init.body).toBeInstanceOf(FormData);
    const body = init.body as FormData;
    expect(body.get('model')).toBe('gpt-4o-mini-transcribe');
    expect(body.get('language')).toBe('zh');
    expect(body.get('response_format')).toBe('json');
    const file = body.get('file') as File;
    expect(file.name).toBe('recording.wav');
    expect(file.type).toBe('audio/wav');
    expect(await file.arrayBuffer()).toEqual(Uint8Array.from(atob(WAV_BASE64), (char) => char.charCodeAt(0)).buffer);
    expect(await services.conversations.list()).toHaveLength(0);
  });

  it('uses provider capabilities for domestic GLM-ASR and enforces its 30 second cap', async () => {
    await services.models.create({ name: '智谱 GLM-ASR', purpose: 'speech', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', modelName: 'glm-asr-2512', apiKey: 'sk-zhipu-secret' });
    await services.speechInput.saveSettings({ language: 'en', maxDurationSeconds: 120 });
    const available = await services.speechInput.availability();
    expect(available).toMatchObject({ available: true, configuredMaxDurationSeconds: 120, maxDurationSeconds: 30, supportsLanguage: false });
    await expect(services.speechInput.transcribe({ base64: WAV_BASE64, mimeType: 'audio/wav', durationMs: 31_600 })).rejects.toThrow('最长支持 30 秒');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: 'hello' }), { status: 200 }));
    expect(await services.speechInput.transcribe({ base64: WAV_BASE64, mimeType: 'audio/wav', durationMs: 20_000 })).toBe('hello');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://open.bigmodel.cn/api/paas/v4/audio/transcriptions');
    const body = init.body as FormData;
    expect(body.get('model')).toBe('glm-asr-2512');
    expect(body.get('language')).toBeNull();
    expect(body.get('response_format')).toBeNull();
  });

  it('returns actionable errors for HTTP failures and empty transcripts without leaking the key', async () => {
    await services.models.create({ name: '语音', purpose: 'speech', baseUrl: 'https://speech.example.test/v1', modelName: 'asr-test', apiKey: 'sk-never-print' });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'invalid api key' } }), { status: 401 }));
    let unauthorizedMessage = '';
    try {
      await services.speechInput.transcribe({ base64: WAV_BASE64, mimeType: 'audio/wav', durationMs: 1000 });
    } catch (error) {
      unauthorizedMessage = String(error);
    }
    expect(unauthorizedMessage).toContain('HTTP 401');
    expect(unauthorizedMessage).toContain('API Key 无效或没有语音模型权限');
    expect(unauthorizedMessage).not.toContain('sk-never-print');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: '   ' }), { status: 200 }));
    await expect(services.speechInput.transcribe({ base64: WAV_BASE64, mimeType: 'audio/wav', durationMs: 1000 })).rejects.toThrow('没有识别到说话内容');
    await expect(services.speechInput.transcribe({ base64: '', mimeType: 'audio/wav', durationMs: 0 })).rejects.toThrow('录音内容为空');
  });
});

describe('speech text as durable ordinary conversation messages', () => {
  let manager: DatabaseManager;
  let services: ServiceRegistry;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    services = createServices(setup.driver);
    setServiceRegistry(services);
    vi.stubGlobal('localStorage', new MemoryStorage());
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await services.agents.ensureBuiltinAgents();
    setActivePinia(createPinia());
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await manager.close();
  });

  it('persists the recognized text before the model request, excludes speech models from chat choices, and appends one reply', async () => {
    await services.models.create({ name: '对话模型', baseUrl: 'https://chat.example.test/v1', modelName: 'chat-test', apiKey: 'sk-chat' });
    const speechModel = await services.models.create({ name: '语音模型', purpose: 'speech', baseUrl: 'https://speech.example.test/v1', modelName: 'asr-test', apiKey: 'sk-speech' });
    const store = useAssistantStore();
    await store.initialize();
    expect(store.models.map((model) => model.purpose)).toEqual(['chat']);
    expect(store.speechAvailable).toBe(true);
    expect(store.modelHasKey).not.toHaveProperty(speechModel.id);

    let persistedBeforeRequest: string[] = [];
    fetchMock.mockImplementationOnce(async () => {
      const conversations = await services.conversations.list();
      persistedBeforeRequest = conversations.length ? (await services.conversations.messages(conversations[0]!.id)).map((message) => `${message.role}:${message.content}`) : [];
      return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: JSON.stringify({ action: 'chat', reply: '我在，已经收到这句话。' }) }, finish_reason: 'stop' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await store.send('明天下午三点开会');
    expect(persistedBeforeRequest).toEqual(['user:明天下午三点开会']);
    expect(store.error).toBeNull();
    expect(store.messages.map((message) => `${message.role}:${message.content}`)).toEqual(['user:明天下午三点开会', 'assistant:我在，已经收到这句话。']);
    const conversations = await services.conversations.list();
    expect(conversations).toHaveLength(1);
    expect((await services.conversations.messages(conversations[0]!.id)).map((message) => `${message.role}:${message.content}`)).toEqual(['user:明天下午三点开会', 'assistant:我在，已经收到这句话。']);
  });

  it('keeps the user transcript in SQLite and UI when the chat model fails, without an empty assistant bubble', async () => {
    await services.models.create({ name: '对话模型', baseUrl: 'https://chat.example.test/v1', modelName: 'chat-test', apiKey: 'sk-chat' });
    fetchMock.mockRejectedValueOnce(new Error('network offline'));
    const store = useAssistantStore();
    await store.initialize();

    await store.send('取消明天下午的饭局');
    expect(store.error).toContain('模型暂时没有响应');
    expect(store.messages.map((message) => `${message.role}:${message.content}`)).toEqual(['user:取消明天下午的饭局']);
    const conversations = await services.conversations.list();
    expect(conversations).toHaveLength(1);
    expect((await services.conversations.messages(conversations[0]!.id)).map((message) => `${message.role}:${message.content}`)).toEqual(['user:取消明天下午的饭局']);
    expect(await services.memo.list()).toHaveLength(0);
  });
});
