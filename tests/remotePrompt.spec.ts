import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseManager } from '@/database';
import { DEFAULT_ASSISTANT_PROMPT } from '@/ai';
import { createServices, ChatService, type ServiceRegistry } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { parseRemotePromptPayload, resolveRemotePromptRequestUrl, validateRemotePromptConfig } from '@/services/promptRemoteService';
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

const NOW = new Date(2026, 11, 26, 15, 30, 0, 0).getTime();
const REMOTE_URL = 'https://raw.githubusercontent.com/wangshui898/AI-Memo/main/prompts/memo-agent.json';
const PROXY = 'https://gh-proxy.example/';
const REMOTE_PROMPT = '你是用户的备忘录智能体。请优先给出简短自然的回答，不编造日期、分类或执行结果。';

function remoteResponse(overrides: Record<string, unknown> = {}) {
  return new Response(JSON.stringify({
    version: '2026.12.26.2',
    updatedAt: '2026-12-26T15:00:00+08:00',
    prompt: REMOTE_PROMPT,
    ...overrides,
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

describe('remote prompt payload and URL rules', () => {
  it('accepts structured JSON or plain Markdown and requires HTTPS configuration', () => {
    const parsed = parseRemotePromptPayload(JSON.stringify({ version: 'v2', updatedAt: '2026-12-26T15:00:00+08:00', prompt: REMOTE_PROMPT }), undefined, NOW);
    expect(parsed).toMatchObject({ version: 'v2', prompt: REMOTE_PROMPT });
    expect(parsed.updatedAt).toBe(Date.parse('2026-12-26T15:00:00+08:00'));
    const markdown = parseRemotePromptPayload('# 角色\n\n只负责理解自然语言。');
    expect(markdown.prompt).toContain('# 角色');
    expect(markdown.version).toMatch(/^content-/);
    expect(resolveRemotePromptRequestUrl({ url: REMOTE_URL, proxyPrefix: PROXY })).toBe(`${PROXY}${REMOTE_URL}`);
    expect(resolveRemotePromptRequestUrl({ url: REMOTE_URL, proxyPrefix: 'https://proxy.example/?target={url}' })).toBe(`https://proxy.example/?target=${REMOTE_URL}`);
    expect(() => validateRemotePromptConfig({ enabled: true, url: 'http://example.com/prompt.txt', proxyPrefix: '' })).toThrow('HTTPS');
    expect(() => validateRemotePromptConfig({ enabled: true, url: '', proxyPrefix: '' })).toThrow('请填写');
    expect(() => parseRemotePromptPayload('{broken json')).toThrow('JSON 格式无效');
  });
});

describe('remote prompt background synchronization', () => {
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
    await services.models.create({ name: '测试模型', baseUrl: 'https://model.example.test/v1', modelName: 'memo-test', apiKey: 'sk-test' });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await manager.close();
  });

  it('does nothing on launch until remote pulling is configured', async () => {
    const result = await services.promptRemote.syncOnOpen();
    expect(result.skipped).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await services.prompts.getEffective('builtin-general')).source).toBe('default');
    expect((await services.prompts.getEffective('builtin-general')).content).toBe(DEFAULT_ASSISTANT_PROMPT);
  });

  it('pulls through the proxy, records version timestamps, and keeps the last success when a later pull fails', async () => {
    await services.promptRemote.saveConfig({ enabled: true, url: REMOTE_URL, proxyPrefix: PROXY });
    fetchMock.mockResolvedValueOnce(remoteResponse());
    const success = await services.promptRemote.syncOnOpen();
    expect(success).toMatchObject({ ok: true, status: { lastAttemptStatus: 'succeeded', lastVersion: '2026.12.26.2', lastSuccessAt: NOW, lastError: null } });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${PROXY}${REMOTE_URL}`);
    expect(await services.promptRemote.getCache()).toMatchObject({ version: '2026.12.26.2', prompt: REMOTE_PROMPT, fetchedAt: NOW });
    expect(await services.prompts.getEffective('builtin-general')).toMatchObject({ source: 'remote', content: REMOTE_PROMPT, remoteVersion: '2026.12.26.2' });

    fetchMock.mockRejectedValueOnce(new Error('network offline'));
    const failed = await services.promptRemote.syncNow();
    expect(failed.ok).toBe(false);
    expect(failed.status).toMatchObject({ lastAttemptStatus: 'failed', lastError: 'network offline', lastSuccessAt: NOW, lastVersion: '2026.12.26.2' });
    expect(await services.promptRemote.getCache()).toMatchObject({ version: '2026.12.26.2', prompt: REMOTE_PROMPT });
    expect((await services.prompts.getEffective('builtin-general')).content).toBe(REMOTE_PROMPT);
  });

  it('records malformed remote content without replacing the bundled fallback', async () => {
    await services.promptRemote.saveConfig({ enabled: true, url: REMOTE_URL, proxyPrefix: '' });
    fetchMock.mockResolvedValueOnce(new Response('{not valid', { status: 200 }));
    const result = await services.promptRemote.syncNow();
    expect(result.ok).toBe(false);
    expect(result.status.lastAttemptStatus).toBe('failed');
    expect(result.status.lastError).toContain('JSON 格式无效');
    expect(await services.promptRemote.getCache()).toBeNull();
    expect((await services.prompts.getEffective('builtin-general')).content).toBe(DEFAULT_ASSISTANT_PROMPT);
  });

  it('uses the pulled prompt as the editable personality while preserving the fixed APP protocol', async () => {
    await services.promptRemote.saveConfig({ enabled: true, url: REMOTE_URL, proxyPrefix: '' });
    fetchMock.mockResolvedValueOnce(remoteResponse());
    await services.promptRemote.syncNow();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: JSON.stringify({ action: 'create', title: '买牛奶', schedule_requested: false }) }, finish_reason: 'stop' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const reply = await new ChatService().send({ userMessage: '记得买牛奶' });
    expect(reply.finalText).toContain('便签');
    const request = JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body)) as { messages: Array<{ role: string; content: string }> };
    expect(request.messages[0]?.content).toContain('APP 操作协议');
    expect(request.messages[0]?.content).toContain(REMOTE_PROMPT);
  });
});
