import { describe, expect, it } from 'vitest';
import {
  AgentRouter,
  AgentRuntime,
  BUILTIN_AGENT_PROMPTS,
  PromptManager,
  TimeParser,
  ToolExecutor,
  ToolRegistry,
  normalizeBaseUrl,
  repairJson,
} from '@/ai';
import type { AiChatClient, AssistantTurn, ChatMessage, ToolDefinition } from '@/ai/types';
import { DefaultCategoryService, DefaultMemoService } from '@/services';
import { createTestDatabase } from './helpers/sqlJsTestDb';

class FakeClient implements AiChatClient {
  maxToolIterations = 3;
  private index = 0;

  constructor(private readonly turns: AssistantTurn[]) {}

  async chat(_messages: ChatMessage[], _tools?: ToolDefinition[]): Promise<AssistantTurn> {
    const turn = this.turns[this.index];
    this.index += 1;
    if (!turn) {
      throw new Error('测试没有更多模型轮次。');
    }
    return turn;
  }
}

describe('phase 3 AI engine', () => {
  it('routes by keyword and protects the fallback agent', () => {
    const router = new AgentRouter();
    const agents = BUILTIN_AGENT_PROMPTS.map((prompt) => ({
      id: prompt.id,
      name: prompt.name,
      keywords: prompt.keywords,
      enabled: true,
      autoRouteEnabled: true,
      protectedAgent: prompt.protectedAgent,
    }));
    expect(router.route('提醒我吃药', agents).name).toBe('健康管家');
    expect(router.route('准备周会汇报', agents).name).toBe('工作助手');
    expect(router.route('随便聊聊', agents).name).toBe('全能备忘录助手');
    expect(() => router.route('开会', agents.map((agent) => (agent.protectedAgent ? { ...agent, enabled: false } : agent)))).toThrow('不可停用');
  });

  it('creates a memo through tool calls and converts structured time', async () => {
    const setup = await createTestDatabase();
    try {
      const memoService = new DefaultMemoService(setup.driver);
      const categoryService = new DefaultCategoryService(setup.driver);
      const registry = new ToolRegistry();
      const executor = new ToolExecutor(registry, { memo: memoService, category: categoryService, reminder: { schedule: async () => null, cancelByMemoId: async () => false } });
      const runtime = new AgentRuntime(
        new FakeClient([
          {
            content: '',
            toolCalls: [{ id: 'call-1', name: 'create_memo', arguments: JSON.stringify({ title: '买牛奶', date_expr: 'tomorrow', time_expr: '15:00', priority: 'important' }) }],
          },
          { content: '已为你创建备忘录。', toolCalls: [] },
        ]),
        registry,
        executor,
        new PromptManager({ activePrompt: BUILTIN_AGENT_PROMPTS[0]?.prompt }),
      );
      const result = await runtime.run(
        { messages: [{ role: 'user', content: '明天下午三点提醒我买牛奶' }], context: { now: new Date(2026, 11, 25, 10, 0, 0, 0).getTime() } },
        { agentName: '全能备忘录助手' },
      );
      expect(result.finalText).toBe('已为你创建备忘录。');
      const memos = await memoService.list();
      expect(memos).toHaveLength(1);
      expect(memos[0]?.title).toBe('买牛奶');
      expect(memos[0]?.scheduledAt).toBe(new Date(2026, 11, 26, 15, 0, 0, 0).getTime());
    } finally {
      await setup.manager.close();
    }
  });

  it('soft-deletes a memo directly when delete_memo matches a unique memo', async () => {
    const setup = await createTestDatabase();
    try {
      const memoService = new DefaultMemoService(setup.driver);
      const categoryService = new DefaultCategoryService(setup.driver);
      const registry = new ToolRegistry();
      const executor = new ToolExecutor(registry, { memo: memoService, category: categoryService, reminder: { schedule: async () => null, cancelByMemoId: async () => false } });
      const memo = await memoService.create({ title: '要删除的备忘录' });
      const toolCall = { id: 'delete-1', name: 'delete_memo', arguments: JSON.stringify({ id: memo.id }) };
      const runtime = new AgentRuntime(
        new FakeClient([
          { content: '', toolCalls: [toolCall] },
          { content: '已删除。', toolCalls: [] },
        ]),
        registry,
        executor,
        new PromptManager(),
      );
      const result = await runtime.run({ messages: [{ role: 'user', content: '删除它' }] }, { agentName: '全能备忘录助手' });
      expect(result.finalText).toBe('已删除。');
      const deleted = await memoService.findById(memo.id);
      expect(deleted?.deletedAt).not.toBeNull();
      expect(await memoService.list()).toHaveLength(0);
      expect((await memoService.getStats()).deleted).toBe(1);
      await memoService.restore(memo.id);
      expect((await memoService.findById(memo.id))?.deletedAt).toBeNull();
    } finally {
      await setup.manager.close();
    }
  });

  it('blocks creating a new memo when the user cancels an existing event', async () => {
    const setup = await createTestDatabase();
    try {
      const memoService = new DefaultMemoService(setup.driver);
      const existing = await memoService.create({ title: '6点饭局' });
      const registry = new ToolRegistry();
      const executor = new ToolExecutor(registry, { memo: memoService, category: new DefaultCategoryService(setup.driver), reminder: { schedule: async () => null, cancelByMemoId: async () => false } });
      const runtime = new AgentRuntime(
        new FakeClient([
          { content: '', toolCalls: [{ id: 'bad-create', name: 'create_memo', arguments: JSON.stringify({ title: '6点饭局取消' }) }] },
          { content: '已找到「6点饭局」，请确认后再删除。', toolCalls: [] },
        ]),
        registry,
        executor,
        new PromptManager({ activePrompt: BUILTIN_AGENT_PROMPTS[0]?.prompt }),
      );
      const result = await runtime.run({ messages: [{ role: 'user', content: '6点饭局取消' }] }, { agentName: '全能备忘录助手' });
      expect(result.finalText).toContain('请确认');
      const memos = await memoService.list();
      expect(memos).toHaveLength(1);
      expect(memos[0]?.id).toBe(existing.id);
      expect(memos.some((item) => item.title.includes('取消'))).toBe(false);
    } finally {
      await setup.manager.close();
    }
  });
  it('parses and validates time expressions', () => {
    const parser = new TimeParser();
    const now = new Date(2026, 11, 25, 10, 0, 0, 0).getTime();
    const exact = parser.parse({ dateExpr: 'today', timeExpr: '15:00' }, now);
    expect(exact.timestamp).toBe(new Date(2026, 11, 25, 15, 0, 0, 0).getTime());
    expect(parser.parse({ dateExpr: 'today', timeExpr: '下午3点' }, now).timestamp).toBe(exact.timestamp);
    expect(parser.parse({ dateExpr: 'today', timeExpr: '3点' }, now).clarification).toBe('ambiguous_time');
    expect(parser.parse({ dateExpr: 'yesterday', timeExpr: '15:00' }, now).clarification).toBe('past_time');
    expect(parser.parse({ dateExpr: 'today' }, now).clarification).toBe('ambiguous_time');
  });

  it('builds layered prompts and blocks unknown variables', () => {
    const manager = new PromptManager({ activePrompt: '你是测试助手。{{> include "common" }} 分类：{{categories}} 未知：{{bad_var}}' });
    expect(manager.validateTemplate('{{bad_var}} {{user_name}}')).toEqual(['bad_var']);
    const prompt = manager.buildSystemPrompt({ agentName: '测试助手', categories: [{ id: '1', name: '工作' }] });
    expect(prompt).toContain('工作');
    expect(prompt.split('[APP 系统安全规则').length - 1).toBe(1);
    expect(prompt.split('[通用行为规则]').length - 1).toBe(1);
  });

  it('repairs JSON and normalizes base URLs', () => {
    expect(repairJson('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(() => repairJson('no json here')).toThrow('未找到 JSON');
    expect(normalizeBaseUrl('api.example.com')).toBe('https://api.example.com');
    expect(() => normalizeBaseUrl('http://api.example.com')).toThrow('HTTPS');
    expect(normalizeBaseUrl('http://localhost:8080', true)).toBe('http://localhost:8080');
  });
});