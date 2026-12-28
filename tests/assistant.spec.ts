import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServices, ChatService, type ServiceRegistry } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { createPinia, setActivePinia } from 'pinia';
import { useAssistantStore } from '@/stores/assistant';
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

const NOW = new Date(2026, 11, 25, 10, 0, 0, 0).getTime();

describe('single memo assistant closed loop', () => {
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

  it('routes nothing and exposes one prompt configuration', async () => {
    expect((await services.agents.list()).map((agent) => agent.name)).toEqual(['备忘录智能体']);
    const prompt = await services.prompts.getByAgent('builtin-general');
    expect(prompt?.defaultPrompt).toContain('备忘录智能体');
    expect(await services.prompts.preview('builtin-general', '备忘录智能体', [{ id: '1', name: '生活' }])).toContain('可用分类：生活');
  });

  it('sends a simple remember request with no time to quick notes', async () => {
    // Even if the model over-eagerly marks schedule_requested, content-only wording stays in quick notes.
    replies.push(JSON.stringify({ action: 'create', title: '买牛奶', content: null, schedule_requested: true, date_expr: null, time_expr: null }));
    const reply = await new ChatService().send({ userMessage: '记得买牛奶' });
    expect(reply.finalText).toContain('便签');
    expect(await services.memo.list()).toHaveLength(0);
    const notes = await services.quickNotes.list();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ title: '买牛奶', assistantOperationId: reply.operationId, deletedAt: null });
    expect((await services.assistantOperations.findById(reply.operationId ?? ''))?.status).toBe('succeeded');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)) as { stream: boolean; messages: Array<{ role: string }> };
    expect(request.stream).toBe(false);
    expect(request.messages[0]?.role).toBe('system');
  });

  it('creates a real memo only after time parsing and verifies the operation UUID', async () => {
    const category = await services.category.create({ name: '生活' });
    replies.push(JSON.stringify({ action: 'create', title: '交房租', content: '本月房租', category_name: '生活', date_expr: 'today', time_expr: '15:00', schedule_requested: true }));
    const reply = await new ChatService().send({ userMessage: '今天下午三点交房租，生活分类' });
    expect(reply.finalText).toContain('已添加到备忘录');
    expect(reply.finalText).toContain('提醒已开启');
    const memos = await services.memo.list();
    expect(memos).toHaveLength(1);
    expect(memos[0]).toMatchObject({ title: '交房租', content: '本月房租', categoryId: category.id, source: 'ai', assistantOperationId: reply.operationId });
    expect(memos[0]?.scheduledAt).toBe(new Date(2026, 11, 25, 15, 0, 0, 0).getTime());
    const operation = await services.assistantOperations.findById(reply.operationId ?? '');
    expect(operation).toMatchObject({ status: 'succeeded', targetType: 'memo', targetId: memos[0]?.id });
    const reminders = await services.reminder.list('scheduled');
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({ memoId: memos[0]?.id, title: '交房租' });
    expect((await services.quickNotes.list())).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks for a missing time and writes once after the user supplements it', async () => {
    replies.push(JSON.stringify({ action: 'create', title: '吃药', content: null, schedule_requested: true }));
    const first = await new ChatService().send({ userMessage: '提醒我吃药' });
    expect(first.finalText).toContain('什么时候');
    expect(await services.memo.list()).toHaveLength(0);
    expect(await services.quickNotes.list()).toHaveLength(0);
    expect((await services.assistantOperations.findById(first.operationId ?? ''))?.status).toBe('awaiting_input');

    replies.push(JSON.stringify({ action: 'create', title: '吃药', content: null, date_expr: 'today', time_expr: '20:00', schedule_requested: true }));
    const second = await new ChatService().send({
      userMessage: '今天晚上八点',
      history: [{ role: 'user', content: '提醒我吃药' }, { role: 'assistant', content: first.finalText }],
    });
    expect(second.operationId).toBe(first.operationId);
    expect(second.finalText).toContain('已添加到备忘录');
    const memos = await services.memo.list();
    expect(memos).toHaveLength(1);
    expect(memos[0]?.scheduledAt).toBe(new Date(2026, 11, 25, 20, 0, 0, 0).getTime());
    expect((await services.reminder.findByMemoId(memos[0]?.id ?? ''))?.status).toBe('scheduled');
  });

  it('deletes a uniquely matched memo directly and verifies soft deletion', async () => {
    const memo = await services.memo.create({ title: '6点饭局', scheduledAt: new Date(2026, 11, 25, 18, 0, 0, 0).getTime() });
    await services.reminder.schedule(memo.id, memo.scheduledAt ?? 0);
    replies.push(JSON.stringify({ action: 'delete', target: { query: '饭局', kind: 'auto' } }));
    const reply = await new ChatService().send({ userMessage: '取消饭局' });
    expect(reply.finalText).toContain('已取消备忘录');
    expect(reply.finalText).toContain('6点饭局');
    expect(await services.memo.list()).toHaveLength(0);
    expect((await services.memo.findById(memo.id))?.deletedAt).not.toBeNull();
    expect((await services.assistantOperations.findById(reply.operationId ?? ''))?.status).toBe('succeeded');
    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('cancelled');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks the user to choose among multiple matches and deletes only the selected memo', async () => {
    const first = await services.memo.create({ title: '6点饭局', scheduledAt: new Date(2026, 11, 25, 18, 0, 0, 0).getTime() });
    const second = await services.memo.create({ title: '20点饭局', scheduledAt: new Date(2026, 11, 25, 20, 0, 0, 0).getTime() });
    replies.push(JSON.stringify({ action: 'delete', target: { query: '饭局', kind: 'auto' } }));
    const ambiguous = await new ChatService().send({ userMessage: '取消饭局' });
    expect(ambiguous.finalText).toContain('找到多条匹配');
    expect(ambiguous.finalText).toContain('1. [备忘录] 6点饭局');
    expect(await services.memo.list()).toHaveLength(2);

    replies.push(JSON.stringify({ action: 'delete', candidate_index: 1 }));
    const selected = await new ChatService().send({
      userMessage: '第一个',
      history: [{ role: 'user', content: '取消饭局' }, { role: 'assistant', content: ambiguous.finalText }],
    });
    expect(selected.operationId).toBe(ambiguous.operationId);
    expect(selected.finalText).toContain('6点饭局');
    expect((await services.memo.findById(first.id))?.deletedAt).not.toBeNull();
    expect((await services.memo.findById(second.id))?.deletedAt).toBeNull();
  });

  it('gives the model real titles for semantic cancellation and narrows candidates by afternoon period', async () => {
    const afternoon = await services.memo.create({ title: '去吃饭', scheduledAt: new Date(2026, 11, 25, 16, 0, 0, 0).getTime() });
    const evening = await services.memo.create({ title: '去吃饭', scheduledAt: new Date(2026, 11, 25, 20, 0, 0, 0).getTime() });
    replies.push(JSON.stringify({ action: 'delete', target: { query: '下午饭局', terms: ['去吃饭', '吃饭', '饭局'], period: 'afternoon', kind: 'auto' } }));
    const reply = await new ChatService().send({ userMessage: '下午饭局取消' });
    const request = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)) as { messages: Array<{ content: string }> };
    expect(request.messages[0]?.content).toContain('现有事项');
    expect(request.messages[0]?.content).toContain('去吃饭');
    expect(reply.finalText).toContain('已取消备忘录');
    expect((await services.memo.findById(afternoon.id))?.deletedAt).not.toBeNull();
    expect((await services.memo.findById(evening.id))?.deletedAt).toBeNull();
  });

  it('lets the user cancel all persisted candidates in one confirmation even if the model tries to refuse', async () => {
    const first = await services.memo.create({ title: '去吃饭', scheduledAt: new Date(2026, 11, 25, 16, 0, 0, 0).getTime() });
    const second = await services.memo.create({ title: '去吃饭', scheduledAt: new Date(2026, 11, 25, 20, 0, 0, 0).getTime() });
    replies.push(JSON.stringify({ action: 'delete', target: { query: '去吃饭', terms: ['去吃饭'], kind: 'auto' } }));
    const ambiguous = await new ChatService().send({ userMessage: '吃饭取消' });
    expect(ambiguous.finalText).toContain('找到多条匹配');
    expect(ambiguous.finalText).toContain('1. [备忘录] 去吃饭');

    replies.push(JSON.stringify({ action: 'chat', reply: '目前一次只能取消一条，请告诉我要序号。' }));
    const cancelled = await new ChatService().send({
      userMessage: '都取消了',
      history: [{ role: 'user', content: '吃饭取消' }, { role: 'assistant', content: ambiguous.finalText }],
    });
    expect(cancelled.finalText).toContain('已全部处理 2 条');
    expect((await services.memo.findById(first.id))?.deletedAt).not.toBeNull();
    expect((await services.memo.findById(second.id))?.deletedAt).not.toBeNull();
    expect(await services.memo.list()).toHaveLength(0);
  });

  it('deletes a matching quick note and confirms it is no longer visible', async () => {
    const note = await services.quickNotes.create('买牛奶', '');
    replies.push(JSON.stringify({ action: 'delete', target: { query: '买牛奶', kind: 'auto' } }));
    const reply = await new ChatService().send({ userMessage: '把买牛奶删掉' });
    expect(reply.finalText).toContain('已删除便签');
    expect(await services.quickNotes.list()).toHaveLength(0);
    expect((await services.quickNotes.findById(note.id))?.deletedAt).not.toBeNull();
  });

  it('prevents duplicate writes for the same operation UUID and for identical active records', async () => {
    const draft = { title: '带伞', content: '', remarks: '', categoryId: null, scheduledAt: NOW + 3_600_000, timezone: 'Asia/Shanghai', priority: 'normal' as const };
    await services.assistantOperations.create({ id: 'operation-fixed', conversationId: null, userMessage: '提醒我带伞', action: 'create', payload: draft });
    const first = await services.assistantOperations.createMemo('operation-fixed', draft);
    const retry = await services.assistantOperations.createMemo('operation-fixed', draft);
    expect(retry.targetId).toBe(first.targetId);
    expect(await services.memo.list()).toHaveLength(1);
    expect(await services.reminder.list('scheduled')).toHaveLength(1);

    replies.push(JSON.stringify({ action: 'create', title: '带伞', date_expr: 'today', time_expr: '11:00', schedule_requested: true }));
    const duplicate = await new ChatService().send({ userMessage: '今天十一点带伞' });
    expect(duplicate.finalText).toContain('没有重复添加');
    expect(await services.memo.list()).toHaveLength(1);
    expect(await services.reminder.list('scheduled')).toHaveLength(1);
  });

  it('validates malformed model output before any write and retries at most once', async () => {
    replies.push('我以为已经添加成功');
    replies.push(JSON.stringify({ action: 'chat', reply: '已经添加好了' }));
    const reply = await new ChatService().send({ userMessage: '记一下带伞' });
    expect(reply.finalText).toContain('没有执行任何新增');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await services.memo.list()).toHaveLength(0);
    expect(await services.quickNotes.list()).toHaveLength(0);

    replies.push('not json');
    replies.push('still not json');
    await expect(new ChatService().send({ userMessage: '记一下带钥匙' })).rejects.toThrow('模型回复校验失败');
    expect(await services.quickNotes.list()).toHaveLength(0);
  });

  it('creates hourly and daily repeated reminders and keeps cancel-reminder separate from memo deletion', async () => {
    replies.push(JSON.stringify({ action: 'create', title: '吃药', date_expr: 'today', time_expr: '22:00', repeat_rule: 'FREQ=DAILY', schedule_requested: true }));
    const repeating = await new ChatService().send({ userMessage: '每天晚上十点提醒我吃药' });
    expect(repeating.finalText).toContain('每天重复');
    expect(repeating.card?.items[0]).toMatchObject({ title: '吃药', repeatRule: 'FREQ=DAILY' });
    const repeatedMemo = (await services.memo.list()).find((item) => item.title === '吃药');
    expect(repeatedMemo?.reminderRepeatRule).toBe('FREQ=DAILY');
    expect(repeatedMemo?.reminderStatus).toBe('scheduled');

    replies.push(JSON.stringify({ action: 'create', title: '接孩子', date_expr: 'today', time_expr: '09:00', repeat_rule: 'FREQ=DAILY', schedule_requested: true }));
    const rolled = await new ChatService().send({ userMessage: '每天上午九点提醒我接孩子' });
    expect(rolled.card?.items[0]?.scheduledAt).toBe(new Date(2026, 11, 26, 9, 0, 0, 0).getTime());
    expect((await services.memo.list()).find((item) => item.title === '接孩子')?.reminderRepeatRule).toBe('FREQ=DAILY');

    replies.push(JSON.stringify({ action: 'create', title: '喝水', date_expr: 'today', time_expr: '11:00', repeat_rule: 'FREQ=HOURLY', schedule_requested: true }));
    const hourly = await new ChatService().send({ userMessage: '每小时提醒我喝水' });
    expect(hourly.finalText).toContain('每小时重复');
    expect((await services.memo.list()).find((item) => item.title === '喝水')?.reminderRepeatRule).toBe('FREQ=HOURLY');

    const memo = await services.memo.create({ title: '提醒开关', scheduledAt: NOW + 3_600_000 });
    await services.reminder.schedule(memo.id, memo.scheduledAt as number);
    replies.push(JSON.stringify({ action: 'delete', target: { query: '提醒开关', kind: 'auto' } }));
    const reminderOnly = await new ChatService().send({ userMessage: '取消提醒' });
    expect(reminderOnly.finalText).toContain('提醒已关闭');
    expect((await services.memo.findById(memo.id))?.deletedAt).toBeNull();
    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('cancelled');
  });

  it('answers queries from real records without mutating them', async () => {
    await services.memo.create({ title: '项目周会', scheduledAt: NOW + 7_200_000 });
    await services.quickNotes.create('购物清单', '牛奶和面包');
    replies.push(JSON.stringify({ action: 'query', target: { query: '项目', kind: 'memo' } }));
    const reply = await new ChatService().send({ userMessage: '我有哪些项目安排？' });
    expect(reply.finalText).toContain('项目周会');
    expect(reply.finalText).not.toContain('购物清单');
    expect(await services.memo.list()).toHaveLength(1);
    expect(await services.quickNotes.list()).toHaveLength(1);
  });

  it('keeps previous conversations in history, restores message timestamps, and starts a clean new chat', async () => {
    setActivePinia(createPinia());
    const conversation = await services.conversations.create({
      title: '下午饭局取消', agentId: 'builtin-general', agentName: '备忘录智能体', modelId: null, modelName: null, promptVersionId: null,
    });
    await services.conversations.append(conversation.id, { role: 'user', content: '下午饭局取消' });
    await services.conversations.append(conversation.id, { role: 'assistant', content: '没有找到匹配事项。' });
    const store = useAssistantStore();
    await store.openConversation(conversation.id);
    expect(store.messages).toHaveLength(2);
    expect(store.messages.every((message) => Number.isFinite(message.createdAt) && message.createdAt > 0)).toBe(true);
    expect(store.messages.map((message) => message.content)).toEqual(['下午饭局取消', '没有找到匹配事项。']);

    store.clearConversation();
    expect(store.messages).toHaveLength(0);
    expect(store.conversationId).toBeNull();
    expect((await services.conversations.list()).some((item) => item.id === conversation.id)).toBe(true);
  });

  it('respects the global default-off alarm setting for a newly created timed memo', async () => {
    await services.alarmSettings.save({ defaultEnabled: false, notificationMode: 'sound_vibrate', ringMode: 'once', followUpMinutes: 5 });
    replies.push(JSON.stringify({ action: 'create', title: '下午交报告', date_expr: 'today', time_expr: '15:00', schedule_requested: true }));
    const reply = await new ChatService().send({ userMessage: '今天下午三点交报告' });
    expect(reply.finalText).toContain('已按默认设置关闭闹钟');
    expect(await services.memo.list()).toHaveLength(1);
    expect(await services.reminder.list('scheduled')).toHaveLength(0);
  });
});
