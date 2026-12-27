import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { DatabaseManager } from '@/database';
import { ChatService, createServices, type ServiceRegistry } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { useAssistantStore } from '@/stores/assistant';
import {
  parseAssistantActionCard, serializeAssistantActionCard, type AssistantActionCard,
} from '@/types/assistantCards';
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

const NOW = new Date(2026, 11, 26, 10, 0, 0, 0).getTime();
const TOMORROW_EVENING = new Date(2026, 11, 27, 18, 0, 0, 0).getTime();

describe('assistant action cards', () => {
  it('serializes cards and safely falls back for plain or malformed historical metadata', () => {
    const card: AssistantActionCard = {
      version: 1, action: 'update', occurredAt: NOW, operationId: 'op-parse', feedback: 'pending', notice: null,
      items: [{ targetType: 'memo', title: '项目评审会', content: '带原型图', changes: ['标题改为「项目评审会」'] }],
    };
    expect(parseAssistantActionCard(serializeAssistantActionCard(card))).toMatchObject({
      action: 'update', occurredAt: NOW, operationId: 'op-parse', feedback: 'pending',
      items: [{ targetType: 'memo', title: '项目评审会', content: '带原型图', changes: ['标题改为「项目评审会」'] }],
    });
    expect(parseAssistantActionCard(null)).toBeNull();
    expect(parseAssistantActionCard('plain text')).toBeNull();
    expect(parseAssistantActionCard('{"assistantCard":{"version":1,"action":"update","occurredAt":1,"items":[]}}')).toBeNull();
  });
});

describe('assistant action card runtime and persistence', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let services: ServiceRegistry;
  let replies: string[];
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    services = createServices(driver);
    setServiceRegistry(services);
    setActivePinia(createPinia());
    vi.stubGlobal('localStorage', new MemoryStorage());
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    replies = [];
    fetchMock = vi.fn(async () => {
      const content = replies.shift();
      if (content === undefined) throw new Error('测试模型没有更多响应。');
      return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    await services.agents.ensureBuiltinAgents();
    await services.models.create({ name: '测试模型', baseUrl: 'https://model.example.test/v1', modelName: 'memo-test', apiKey: 'sk-test' });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await manager.close();
  });

  it('builds cards from verified create, update, duplicate, delete and revert results without involving the model in display fields', async () => {
    const conversationId = 'conversation-cards';
    replies.push(JSON.stringify({ action: 'create', title: '买牛奶', content: '两盒低脂牛奶', date_expr: 'tomorrow', time_expr: '18:00', schedule_requested: true, remind_before_minutes: 30 }));
    const memoReply = await new ChatService().send({ conversationId, userMessage: '明天下午六点提醒我买牛奶，提前半小时，内容两盒低脂牛奶' });
    expect(memoReply.card).toMatchObject({
      version: 1, action: 'create', occurredAt: NOW, duplicate: false, operationId: memoReply.operationId,
      items: [{ targetType: 'memo', title: '买牛奶', content: '两盒低脂牛奶', scheduledAt: TOMORROW_EVENING, reminderAt: TOMORROW_EVENING - 30 * 60_000, reminderStatus: 'scheduled', remindBeforeMinutes: 30, remindAfterMinutes: 0 }],
    });

    replies.push(JSON.stringify({ action: 'create', title: '周末灵感', content: '做一张回复卡片' }));
    const noteReply = await new ChatService().send({ conversationId, userMessage: '记个便签：周末灵感，做一张回复卡片' });
    expect(noteReply.card).toMatchObject({
      action: 'create', duplicate: false, occurredAt: NOW, items: [{ targetType: 'note', title: '周末灵感', content: '做一张回复卡片' }],
    });

    replies.push(JSON.stringify({ action: 'create', title: '周末灵感', content: '做一张回复卡片' }));
    const duplicateReply = await new ChatService().send({ conversationId, userMessage: '再记一次便签：周末灵感，做一张回复卡片' });
    expect(duplicateReply.card).toMatchObject({ action: 'create', duplicate: true, items: [{ targetType: 'note', title: '周末灵感' }] });

    replies.push(JSON.stringify({ action: 'update', target: { query: '买牛奶', kind: 'memo' }, title: '买牛奶和面包', priority: 'important' }));
    const updateReply = await new ChatService().send({ conversationId, userMessage: '把买牛奶改成买牛奶和面包，设为重要' });
    expect(updateReply.card).toMatchObject({
      action: 'update', feedback: 'pending', operationId: updateReply.operationId, occurredAt: NOW, notice: null,
      items: [{ targetType: 'memo', title: '买牛奶和面包', content: '两盒低脂牛奶', scheduledAt: TOMORROW_EVENING, reminderAt: TOMORROW_EVENING - 30 * 60_000, remindBeforeMinutes: 30, remindAfterMinutes: 0 }],
    });
    expect(updateReply.card?.items[0]?.changes).toEqual(expect.arrayContaining(['标题改为「买牛奶和面包」', '优先级改为「重要」']));

    replies.push(JSON.stringify({ action: 'chat', reply: null, revert_previous: true }));
    const reverted = await new ChatService().send({ conversationId, userMessage: '撤回本次修改' });
    expect(reverted.revertedOperationId).toBe(updateReply.operationId);
    expect((await services.assistantOperations.findLatestSucceededUpdate(conversationId))?.result?.card?.feedback).toBe('reverted');

    replies.push(JSON.stringify({ action: 'delete', target: { query: '周末灵感', terms: ['周末灵感'], kind: 'note' } }));
    const deleteReply = await new ChatService().send({ conversationId, userMessage: '删除便签周末灵感' });
    expect(deleteReply.card).toMatchObject({
      action: 'delete', occurredAt: NOW, operationId: deleteReply.operationId,
      items: [{ targetType: 'note', title: '周末灵感', content: '做一张回复卡片' }],
    });
  });

  it('persists confirmed and reverted feedback on the original assistant message while keeping plain chat text unchanged', async () => {
    await services.agents.ensureBuiltinAgents();
    const agent = (await services.agents.list())[0]!;
    const conversation = await services.conversations.create({ title: '卡片确认', agentId: agent.id, agentName: agent.name, modelId: null, modelName: null, promptVersionId: null });
    const makeCard = (operationId: string): AssistantActionCard => ({
      version: 1, action: 'update', occurredAt: NOW, operationId, feedback: 'pending',
      items: [{ targetType: 'memo', title: '修改后的标题', changes: ['标题已更新'] }],
    });
    const confirmStored = await services.conversations.append(conversation.id, { role: 'assistant', content: '已修改备忘录', metadata: serializeAssistantActionCard(makeCard('op-confirm')) });
    const revertStored = await services.conversations.append(conversation.id, { role: 'assistant', content: '已修改另一条', metadata: serializeAssistantActionCard(makeCard('op-revert')) });
    const plainStored = await services.conversations.append(conversation.id, { role: 'assistant', content: '这是普通聊天回复' });
    expect(plainStored.metadata).toBeNull();

    const store = useAssistantStore();
    store.messages = [
      { id: confirmStored.id, storedId: confirmStored.id, role: 'assistant', content: confirmStored.content, createdAt: NOW, card: parseAssistantActionCard(confirmStored.metadata) ?? undefined },
      { id: revertStored.id, storedId: revertStored.id, role: 'assistant', content: revertStored.content, createdAt: NOW, card: parseAssistantActionCard(revertStored.metadata) ?? undefined },
    ];
    expect(await store.confirmActionCard(confirmStored.id)).toBe(true);
    expect(store.messages[0]?.card).toMatchObject({ feedback: 'confirmed', confirmedAt: NOW });
    expect(await store.confirmActionCard(confirmStored.id)).toBe(false);

    await store.markActionCardReverted('op-revert');
    expect(store.messages[1]?.card).toMatchObject({ feedback: 'reverted', revertedAt: NOW });

    const reloaded = await services.conversations.messages(conversation.id);
    expect(reloaded.find((message) => message.id === confirmStored.id)).toMatchObject({ content: '已修改备忘录' });
    expect(parseAssistantActionCard(reloaded.find((message) => message.id === confirmStored.id)?.metadata)).toMatchObject({ feedback: 'confirmed', confirmedAt: NOW });
    expect(parseAssistantActionCard(reloaded.find((message) => message.id === revertStored.id)?.metadata)).toMatchObject({ feedback: 'reverted', revertedAt: NOW });
    expect(reloaded.find((message) => message.id === plainStored.id)?.metadata).toBeNull();
    expect(await services.conversations.updateMessageMetadata('missing-message', '{}')).toBe(false);
  });
});
