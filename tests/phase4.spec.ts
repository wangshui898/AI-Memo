import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DefaultAgentService } from '@/services';
import { DefaultConversationService } from '@/services/conversationService';
import { DefaultModelService } from '@/services/modelService';
import { DefaultPromptService } from '@/services/promptService';
import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';
import type { DatabaseManager } from '@/database';

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe('phase 4 AI configuration services', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    vi.stubGlobal('localStorage', new MemoryStorage());
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await manager.close();
  });

  it('manages models with default rules and stores API keys in isolated storage', async () => {
    const models = new DefaultModelService(driver);
    const first = await models.create({ name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', modelName: 'deepseek-chat', apiKey: 'sk-test' });
    expect(first.isDefault).toBe(1);
    expect(await models.hasApiKey(first.id)).toBe(true);

    const second = await models.create({ name: 'Qwen', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', modelName: 'qwen-plus' });
    expect(second.isDefault).toBe(0);
    expect((await models.setDefault(second.id))?.isDefault).toBe(1);
    await expect(models.setEnabled(second.id, false)).rejects.toThrow('默认模型不能停用');
    await models.remove(first.id);
    expect(await models.findById(first.id)).toBeNull();
  });

  it('tests connectivity with one non-streaming request and tolerates reasoning-only responses', async () => {
    const models = new DefaultModelService(driver);
    const model = await models.create({ name: '推理模型', baseUrl: 'https://model.example.test/v1', modelName: 'reasoner', apiKey: 'sk-test' });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '' }, finish_reason: 'length' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await models.testConnection(model.id);
    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)) as { stream: boolean; max_tokens: number };
    expect(request.stream).toBe(false);
    expect(request.max_tokens).toBeGreaterThanOrEqual(64);
  });

  it('seeds only one canonical memo assistant without routing', async () => {
    const agents = new DefaultAgentService(driver);
    await agents.ensureBuiltinAgents();
    const list = await agents.list();
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe('builtin-general');
    expect(list[0]?.name).toBe('备忘录助手');
    expect(list[0]?.autoRouteEnabled).toBe(0);
    await expect(agents.setEnabled(list[0]?.id ?? '', false)).rejects.toThrow('不可停用');
    await expect(agents.remove(list[0]?.id ?? '')).rejects.toThrow('不可删除');
  });

  it('creates, clones and soft-deletes custom agents with prompts and versions', async () => {
    const agents = new DefaultAgentService(driver);
    await agents.ensureBuiltinAgents();
    const custom = await agents.create({ name: '测试助手', description: '测试', toolPermissions: { v: 1, allowed: ['query_memos'] } });
    expect(custom.isBuiltin).toBe(0);

    const prompts = new DefaultPromptService(driver);
    let prompt = await prompts.getByAgent(custom.id);
    expect(prompt).not.toBeNull();
    await prompts.saveCustom(custom.id, '你是测试助手。{{categories}}', '首次保存');
    prompt = await prompts.getByAgent(custom.id);
    expect(prompt?.isCustomized).toBe(1);
    expect(prompt?.activeVersionId).not.toBeNull();
    expect(await prompts.versions(custom.id)).toHaveLength(1);
    await expect(prompts.saveCustom(custom.id, '   ')).rejects.toThrow('不能为空');

    const cloned = await agents.clone(custom.id);
    expect(cloned?.name).toBe('测试助手 副本');
    await agents.remove(custom.id);
    expect((await agents.findById(custom.id))?.isDeleted).toBe(1);
    expect((await agents.list()).some((agent) => agent.id === custom.id)).toBe(false);
  });

  it('persists conversations and messages', async () => {
    const agents = new DefaultAgentService(driver);
    await agents.ensureBuiltinAgents();
    const conversations = new DefaultConversationService(driver);
    const agent = (await agents.list())[0];
    const conversation = await conversations.create({ title: '测试会话', agentId: agent?.id ?? '', agentName: agent?.name ?? '全能备忘录助手', modelId: null, modelName: null, promptVersionId: null });
    expect((await conversations.list())[0]?.title).toBe('测试会话');
    await conversations.remove(conversation.id);
    expect(await conversations.findById(conversation.id)).toBeNull();
  });
});
