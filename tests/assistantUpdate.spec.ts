import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseManager } from '@/database';
import { parseAssistantPlan } from '@/ai';
import { ChatService, createServices, type ServiceRegistry } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { parseAssistantCandidateCard, serializeAssistantCandidateCard, type AssistantCandidateCard } from '@/types/assistantCards';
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
const TOMORROW = new Date(2026, 11, 27, 15, 0, 0, 0).getTime();

describe('assistant memo update protocol', () => {
  it('parses update actions, target fields, status, reminder actions and supported clear fields', () => {
    const update = parseAssistantPlan(JSON.stringify({
      action: 'update',
      target: { query: '周会', terms: ['项目周会'], kind: 'memo' },
      title: '项目评审会',
      date_expr: 'tomorrow',
      time_expr: '16:00',
      priority: 'important',
      status: '完成',
      reminder_action: '关闭',
      clear_fields: ['content', 'remarks', 'category', 'unknown'],
    }));
    expect(update).toMatchObject({
      action: 'update',
      title: '项目评审会',
      dateExpr: 'tomorrow',
      timeExpr: '16:00',
      priority: 'important',
      status: 'completed',
      reminderAction: 'disable',
      clearFields: ['content', 'category'],
    });
    expect(update.target).toMatchObject({ query: '周会', terms: ['项目周会', '周会'], kind: 'memo' });
    expect(parseAssistantPlan('{"action":"update","revert_previous":true}').revertPrevious).toBe(true);
    expect(parseAssistantPlan('{"action":"update","revert_previous":false,"title":"新标题"}')).toMatchObject({ revertPrevious: false, title: '新标题' });
    expect(parseAssistantPlan('{"action":"create","title":"送孩子","remind_before_minutes":20}').remindBeforeMinutes).toBe(20);
    expect(parseAssistantPlan('{"action":"create","title":"开会","remind_after_minutes":50}').remindAfterMinutes).toBe(50);
    expect(parseAssistantPlan('{"action":"create","title":"打球","remind_in_minutes":50}').remindInMinutes).toBe(50);
    expect(parseAssistantPlan('{"action":"undo_update"}').action).toBe('revert_update');
    const legacyRemarks = parseAssistantPlan('{"action":"create","title":"送孩子","remarks":"提前20分钟提醒"}') as unknown as Record<string, unknown>;
    expect(legacyRemarks).not.toHaveProperty('remarks');
  });

  it('candidate card metadata round-trips the resolved selection label', () => {
    const card: AssistantCandidateCard = {
      version: 1,
      verb: 'update',
      operationId: 'op-card-1',
      occurredAt: NOW,
      resolved: true,
      resolvedAt: NOW + 1000,
      selection: '1、3',
      options: [
        { index: 1, type: 'memo', title: '甲', scheduledAt: TOMORROW },
        { index: 2, type: 'note', title: '乙', scheduledAt: null, deleted: true },
      ],
    };
    const parsed = parseAssistantCandidateCard(serializeAssistantCandidateCard(card));
    expect(parsed).toMatchObject({ version: 1, verb: 'update', operationId: 'op-card-1', resolved: true, selection: '1、3' });
    expect(parsed?.options).toHaveLength(2);
    expect(parsed?.options[1]).toMatchObject({ index: 2, type: 'note', deleted: true });
    expect(parseAssistantCandidateCard(serializeAssistantCandidateCard({ ...card, resolved: false, selection: null }))?.selection).toBeNull();
  });
});

describe('assistant memo update and automatic revert', () => {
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

  it('updates a fuzzily matched memo, appends the correction option, and reverts every changed field when the model returns revert_previous=true', async () => {
    const work = await services.category.create({ name: '工作' });
    const life = await services.category.create({ name: '生活' });
    const memo = await services.memo.create({
      title: '项目周会', content: '带原型图', remarks: '三楼会议室', categoryId: life.id, scheduledAt: TOMORROW, priority: 'normal', timezone: 'Asia/Shanghai',
    });
    await services.reminder.schedule(memo.id, TOMORROW);
    replies.push(JSON.stringify({
      action: 'update',
      target: { query: '下午那个会', terms: ['项目周会'], kind: 'memo' },
      title: '项目评审会', category_name: '工作', priority: 'important', time_expr: '16:00',
    }));

    const updated = await new ChatService().send({
      conversationId: 'conversation-update',
      userMessage: '把下午那个项目周会改成项目评审会，归到工作，设为重要，时间改到四点',
    });
    expect(updated.finalText).toContain('已修改备忘录「项目评审会」');
    expect(updated.finalText).toContain('可以撤回本次修改');
    const after = await services.memo.findById(memo.id);
    expect(after).toMatchObject({
      title: '项目评审会', content: '带原型图', remarks: '三楼会议室', categoryId: work.id,
      scheduledAt: new Date(2026, 11, 27, 16, 0, 0, 0).getTime(), priority: 'important', status: 'active',
    });
    expect((await services.reminder.findByMemoId(memo.id))).toMatchObject({
      status: 'scheduled', remindAt: new Date(2026, 11, 27, 16, 0, 0, 0).getTime(),
    });

    replies.push(JSON.stringify({ action: 'chat', reply: null, revert_previous: true }));
    const reverted = await new ChatService().send({ conversationId: 'conversation-update', userMessage: '刚才改的那个不对，我要原来那个' });
    expect(reverted.finalText).toContain('已把刚才改错的内容还原');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await services.memo.findById(memo.id)).toMatchObject({
      title: '项目周会', content: '带原型图', remarks: '三楼会议室', categoryId: life.id,
      scheduledAt: TOMORROW, priority: 'normal', status: 'active',
    });
    expect((await services.reminder.findByMemoId(memo.id))).toMatchObject({ status: 'scheduled', remindAt: TOMORROW });
    expect((await services.assistantOperations.findLatestSucceededUpdate('conversation-update'))?.result?.reverted).toBe(true);

    replies.push(JSON.stringify({ action: 'update', reply: null, revert_previous: true }));
    const repeated = await new ChatService().send({ conversationId: 'conversation-update', userMessage: '撤回本次修改' });
    expect(repeated.finalText).toContain('已经还原过了');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('asks the user to choose when several memos fuzzy-match, then applies the merged update to the selected one', async () => {
    const first = await services.memo.create({ title: '项目周会', scheduledAt: TOMORROW });
    const second = await services.memo.create({ title: '项目评审', scheduledAt: new Date(2026, 11, 27, 16, 0, 0, 0).getTime() });
    replies.push(JSON.stringify({ action: 'update', target: { query: '项目', terms: ['项目'], kind: 'memo' }, time_expr: '18:00' }));
    const ambiguous = await new ChatService().send({ conversationId: 'conversation-choose', userMessage: '把项目那个安排改到六点' });
    expect(ambiguous.finalText).toContain('找到多条可能的备忘录');
    expect(ambiguous.finalText).toContain('项目周会');
    expect(ambiguous.finalText).toContain('项目评审');
    expect((await services.memo.findById(first.id))?.scheduledAt).toBe(TOMORROW);

    replies.push(JSON.stringify({ action: 'update', candidate_index: 1 }));
    const chosen = await new ChatService().send({ conversationId: 'conversation-choose', userMessage: '第一条' });
    expect(chosen.finalText).toContain('已修改备忘录「项目周会」');
    expect((await services.memo.findById(first.id))?.scheduledAt).toBe(new Date(2026, 11, 27, 18, 0, 0, 0).getTime());
    expect((await services.memo.findById(second.id))?.scheduledAt).toBe(new Date(2026, 11, 27, 16, 0, 0, 0).getTime());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('marks a memo completed, cancels its alarm, and restores both active state and alarm when reverted', async () => {
    const memo = await services.memo.create({ title: '吃药', scheduledAt: TOMORROW });
    await services.reminder.schedule(memo.id, TOMORROW);
    replies.push(JSON.stringify({ action: 'update', target: { query: '吃药', kind: 'memo' }, status: 'completed' }));
    const completed = await new ChatService().send({ conversationId: 'conversation-status', userMessage: '把吃药标记为已完成' });
    expect(completed.finalText).toContain('已标记为完成');
    expect(await services.memo.findById(memo.id)).toMatchObject({ status: 'completed' });
    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('cancelled');

    replies.push(JSON.stringify({ action: 'chat', reply: null, revert_previous: true }));
    await new ChatService().send({ conversationId: 'conversation-status', userMessage: '还是恢复成刚才待办的样子吧' });
    const restored = await services.memo.findById(memo.id);
    expect(restored).toMatchObject({ status: 'active', completedAt: null, scheduledAt: TOMORROW });
    expect((await services.reminder.findByMemoId(memo.id))).toMatchObject({ status: 'scheduled', remindAt: TOMORROW });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('clears content and category on request and leaves legacy remarks untouched', async () => {
    const category = await services.category.create({ name: '生活' });
    const memo = await services.memo.create({ title: '买牛奶', content: '两盒低脂牛奶', remarks: '下班顺路买', categoryId: category.id });
    replies.push(JSON.stringify({ action: 'update', target: { query: '买牛奶', kind: 'memo' }, clear_fields: ['content', 'remarks', 'category'] }));
    const cleared = await new ChatService().send({ conversationId: 'conversation-clear', userMessage: '把买牛奶的正文备注清空，改成未分类' });
    expect(cleared.finalText).toContain('内容已清空');
    expect(cleared.finalText).not.toContain('备注已清空');
    expect(cleared.finalText).toContain('分类改为「未分类」');
    expect(await services.memo.findById(memo.id)).toMatchObject({ content: '', remarks: '下班顺路买', categoryId: null });

    replies.push(JSON.stringify({ action: 'update', reply: null, revert_previous: true }));
    await new ChatService().send({ conversationId: 'conversation-clear', userMessage: '这次清空弄错了，帮我改回来' });
    expect(await services.memo.findById(memo.id)).toMatchObject({ content: '两盒低脂牛奶', remarks: '下班顺路买', categoryId: category.id });
  });

  it('repairs a model that leaks an explicit advance request into free text instead of remind_before_minutes', async () => {
    replies.push(JSON.stringify({
      action: 'create', title: '送孩子补英语', content: null, remarks: '提前20分钟提醒我',
      date_expr: 'tomorrow', time_expr: '10:30', schedule_requested: true, remind_before_minutes: null,
    }));
    const reply = await new ChatService().send({ userMessage: '明天10点半送孩子补英语，提前20分钟提醒我' });
    expect(reply.finalText).toContain('提前 20 分钟');
    expect(reply.finalText).toContain('10:10');
    const memos = await services.memo.list();
    expect(memos).toHaveLength(1);
    expect(memos[0]).toMatchObject({
      title: '送孩子补英语', content: '', remarks: '',
      remindBeforeMinutes: 20, remindAfterMinutes: 0,
      scheduledAt: new Date(2026, 11, 27, 10, 30, 0, 0).getTime(), reminderStatus: 'scheduled',
    });
    expect((await services.reminder.findByMemoId(memos[0]!.id))).toMatchObject({
      status: 'scheduled', remindAt: new Date(2026, 11, 27, 10, 10, 0, 0).getTime(),
    });
  });

  it('repairs an explicit advance offset on update and replaces a wrong delayed offset', async () => {
    const memo = await services.memo.create({ title: '送孩子', scheduledAt: TOMORROW, remindAfterMinutes: 50 });
    await services.reminder.schedule(memo.id, TOMORROW + 50 * 60_000);
    replies.push(JSON.stringify({
      action: 'update', target: { query: '送孩子', kind: 'memo' }, remarks: '提前20分钟提醒我',
      remind_before_minutes: null, remind_after_minutes: 50,
    }));
    const reply = await new ChatService().send({ userMessage: '把送孩子的提醒改成提前20分钟提醒我' });
    expect(reply.finalText).toContain('提前 20 分钟');
    expect(await services.memo.findById(memo.id)).toMatchObject({ remindBeforeMinutes: 20, remindAfterMinutes: 0, remarks: '' });
    expect((await services.reminder.findByMemoId(memo.id))).toMatchObject({ status: 'scheduled', remindAt: TOMORROW - 20 * 60_000 });
  });

  it('can enable and disable a single memo alarm without deleting the memo', async () => {
    const memo = await services.memo.create({ title: '吃药', scheduledAt: TOMORROW });
    replies.push(JSON.stringify({ action: 'update', target: { query: '吃药', kind: 'memo' }, reminder_action: 'enable' }));
    const enabled = await new ChatService().send({ conversationId: 'conversation-alarm', userMessage: '把吃药的提醒打开' });
    expect(enabled.finalText).toContain('提醒已开启');
    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('scheduled');

    replies.push(JSON.stringify({ action: 'update', target: { query: '吃药', kind: 'memo' }, reminder_action: 'disable' }));
    const disabled = await new ChatService().send({ conversationId: 'conversation-alarm', userMessage: '把吃药的闹钟关掉' });
    expect(disabled.finalText).toContain('提醒已关闭');
    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('cancelled');
    expect((await services.memo.findById(memo.id))?.deletedAt).toBeNull();
  });

  it('keeps the event at 10:30 and schedules the native reminder 20 minutes earlier', async () => {
    replies.push(JSON.stringify({
      action: 'create', title: '送孩子补英语', content: null, date_expr: 'tomorrow', time_expr: '10:30',
      schedule_requested: true, remind_before_minutes: 20,
    }));
    const reply = await new ChatService().send({ userMessage: '明天10点半送孩子补英语，提前20分钟提醒我' });
    expect(reply.finalText).toContain('已添加到备忘录');
    expect(reply.finalText).toContain('提前 20 分钟');
    const memos = await services.memo.list();
    expect(memos).toHaveLength(1);
    expect(memos[0]).toMatchObject({
      title: '送孩子补英语', content: '', remindBeforeMinutes: 20, remindAfterMinutes: 0,
      scheduledAt: new Date(2026, 11, 27, 10, 30, 0, 0).getTime(), reminderStatus: 'scheduled',
    });
    expect((await services.reminder.findByMemoId(memos[0]!.id))).toMatchObject({
      status: 'scheduled', remindAt: new Date(2026, 11, 27, 10, 10, 0, 0).getTime(),
    });
    await driver.execute("UPDATE reminder SET status = 'failed' WHERE memo_id = ?", [memos[0]!.id]);
    await services.reminder.reconcile(NOW);
    expect((await services.reminder.findByMemoId(memos[0]!.id))).toMatchObject({
      status: 'scheduled', remindAt: new Date(2026, 11, 27, 10, 10, 0, 0).getTime(),
    });
  });

  it('turns a relative reminder such as “50 minutes later” into a scheduled memo at now + 50 minutes', async () => {
    replies.push(JSON.stringify({ action: 'create', title: '去打球', content: null, schedule_requested: true, remind_in_minutes: 50 }));
    const reply = await new ChatService().send({ userMessage: '我一会去打球，50分钟之后提醒我' });
    expect(reply.finalText).toContain('已添加到备忘录');
    const expected = NOW + 50 * 60_000;
    const memos = await services.memo.list();
    expect(memos[0]).toMatchObject({ title: '去打球', scheduledAt: expected, remindBeforeMinutes: 0, remindAfterMinutes: 0 });
    expect((await services.reminder.findByMemoId(memos[0]!.id))).toMatchObject({ status: 'scheduled', remindAt: expected });
  });

  it('supports a delay after an explicit event time without moving the event itself', async () => {
    replies.push(JSON.stringify({ action: 'create', title: '开会', date_expr: 'tomorrow', time_expr: '10:00', schedule_requested: true, remind_after_minutes: 50 }));
    const reply = await new ChatService().send({ userMessage: '明天10点开会，结束后50分钟提醒我' });
    expect(reply.finalText).toContain('延后 50 分钟');
    const memos = await services.memo.list();
    expect(memos[0]).toMatchObject({ scheduledAt: new Date(2026, 11, 27, 10, 0, 0, 0).getTime(), remindBeforeMinutes: 0, remindAfterMinutes: 50 });
    expect((await services.reminder.findByMemoId(memos[0]!.id))).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 27, 10, 50, 0, 0).getTime() });
  });

  it('updates before/after reminder timing and restores the old timing on rollback', async () => {
    const memo = await services.memo.create({ title: '送孩子', scheduledAt: TOMORROW, remindBeforeMinutes: 20 });
    await services.reminder.schedule(memo.id, TOMORROW - 20 * 60_000);
    replies.push(JSON.stringify({ action: 'update', target: { query: '送孩子', kind: 'memo' }, remind_after_minutes: 50 }));
    const updated = await new ChatService().send({ conversationId: 'conversation-offset', userMessage: '把送孩子的提醒改成延后50分钟' });
    expect(updated.finalText).toContain('延后 50 分钟');
    expect(await services.memo.findById(memo.id)).toMatchObject({ remindBeforeMinutes: 0, remindAfterMinutes: 50 });
    expect((await services.reminder.findByMemoId(memo.id))).toMatchObject({ status: 'scheduled', remindAt: TOMORROW + 50 * 60_000 });

    replies.push(JSON.stringify({ action: 'chat', reply: null, revert_previous: true }));
    await new ChatService().send({ conversationId: 'conversation-offset', userMessage: '撤回本次修改' });
    expect(await services.memo.findById(memo.id)).toMatchObject({ remindBeforeMinutes: 20, remindAfterMinutes: 0 });
    expect((await services.reminder.findByMemoId(memo.id))).toMatchObject({ status: 'scheduled', remindAt: TOMORROW - 20 * 60_000 });
  });

  it('creates a new memo when a reschedule-style update only matches a completed record', async () => {
    const old = await services.memo.create({
      title: '订饭', content: '', categoryId: null,
      scheduledAt: new Date(2026, 11, 25, 10, 30, 0, 0).getTime(), priority: 'normal', timezone: 'Asia/Shanghai',
    });
    await services.memo.complete(old.id);
    replies.push(JSON.stringify({
      action: 'update',
      target: { query: '订饭', terms: ['订饭'], kind: 'memo' },
      date_expr: 'today', time_expr: '10:40',
    }));
    const result = await new ChatService().send({ conversationId: 'conversation-fallback', userMessage: '十点40订饭' });
    expect(result.finalText).toContain('已添加到备忘录');
    const memos = await services.memo.list({ smartView: 'pending' });
    const created = memos.find((item) => item.title === '订饭');
    expect(created).toBeTruthy();
    expect(created).toMatchObject({ scheduledAt: new Date(2026, 11, 26, 10, 40, 0, 0).getTime(), status: 'active' });
    expect(await services.memo.findById(old.id)).toMatchObject({
      status: 'completed', scheduledAt: new Date(2026, 11, 25, 10, 30, 0, 0).getTime(),
    });
  });

  it('creates a new memo when the reschedule-style update matches nothing at all', async () => {
    replies.push(JSON.stringify({
      action: 'update',
      target: { query: '取快递', terms: ['取快递'], kind: 'memo' },
      date_expr: 'today', time_expr: '15:00',
    }));
    const result = await new ChatService().send({ conversationId: 'conversation-fallback-none', userMessage: '三点取快递' });
    expect(result.finalText).toContain('已添加到备忘录');
    const memos = await services.memo.list({ smartView: 'pending' });
    expect(memos.find((item) => item.title === '取快递')).toMatchObject({ scheduledAt: new Date(2026, 11, 26, 15, 0, 0, 0).getTime() });
  });

  it('keeps the no-match reply when the unmatched update carries no new time', async () => {
    replies.push(JSON.stringify({
      action: 'update',
      target: { query: '不存在的安排', terms: ['不存在的安排'], kind: 'memo' },
      title: '新的安排',
    }));
    const result = await new ChatService().send({ conversationId: 'conversation-fallback-no-time', userMessage: '把那个安排改一下' });
    expect(result.finalText).toContain('没有找到');
    expect(await services.memo.list()).toHaveLength(0);
  });

  it('retries the update without time filters so a misplaced new time in target still updates the existing memo', async () => {
    const memo = await services.memo.create({
      title: '订饭', content: '', categoryId: null,
      scheduledAt: new Date(2026, 11, 26, 10, 30, 0, 0).getTime(), priority: 'normal', timezone: 'Asia/Shanghai',
    });
    replies.push(JSON.stringify({
      action: 'update',
      target: { query: '订饭', terms: ['订饭'], kind: 'memo', date_expr: 'today', time_expr: '10:40' },
      time_expr: '10:40',
    }));
    const result = await new ChatService().send({ conversationId: 'conversation-retry-update', userMessage: '把订饭改到十点40' });
    expect(result.finalText).toContain('已修改备忘录');
    const memos = await services.memo.list({ smartView: 'pending' });
    expect(memos).toHaveLength(1);
    expect(memos[0]).toMatchObject({ id: memo.id, title: '订饭', scheduledAt: new Date(2026, 11, 26, 10, 40, 0, 0).getTime(), status: 'active' });
  });

  it('retries the delete without time filters so a wrong time clue still cancels the memo', async () => {
    await services.memo.create({
      title: '订饭', content: '', categoryId: null,
      scheduledAt: new Date(2026, 11, 26, 10, 30, 0, 0).getTime(), priority: 'normal', timezone: 'Asia/Shanghai',
    });
    replies.push(JSON.stringify({
      action: 'delete',
      target: { query: '订饭', terms: ['订饭'], kind: 'memo', date_expr: 'today', time_expr: '11:00' },
    }));
    const result = await new ChatService().send({ conversationId: 'conversation-retry-delete', userMessage: '把订饭取消了吧' });
    expect(result.finalText).toContain('已取消备忘录「订饭」');
    expect(await services.memo.list({ smartView: 'pending' })).toHaveLength(0);
  });

  it('injects the known items context into every chat turn even for plain creates', async () => {
    await services.memo.create({
      title: '开会', content: '', categoryId: null,
      scheduledAt: new Date(2026, 11, 26, 15, 0, 0, 0).getTime(), priority: 'normal', timezone: 'Asia/Shanghai',
    });
    replies.push(JSON.stringify({ action: 'create', title: '买牛奶', schedule_requested: false }));
    await new ChatService().send({ conversationId: 'conversation-context', userMessage: '记一下买牛奶' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetchMock.mock.calls[0]?.[1] as { body: string }).body);
    const systemMessage = body.messages[0]?.content as string;
    expect(systemMessage).toContain('现有事项');
    expect(systemMessage).toContain('备忘录:开会');
    expect(systemMessage).toContain('供 create/update/delete/query 做语义判断');
  });

  it('cancels a memo directly by the id short code even when the wording differs completely', async () => {
    const memo = await services.memo.create({
      title: '有饭局', content: '', categoryId: null,
      scheduledAt: new Date(2026, 11, 26, 18, 0, 0, 0).getTime(), priority: 'normal', timezone: 'Asia/Shanghai',
    });
    replies.push(JSON.stringify({
      action: 'delete',
      target: { id: memo.id.slice(0, 8), query: '晚上不去吃饭', terms: ['有饭局'], kind: 'memo' },
    }));
    const result = await new ChatService().send({ conversationId: 'conversation-id-delete', userMessage: '晚上不去吃饭了' });
    expect(result.finalText).toContain('已取消备忘录「有饭局」');
    expect(await services.memo.list({ smartView: 'pending' })).toHaveLength(0);
  });

  it('updates a memo directly by the id short code without relying on title wording', async () => {
    const memo = await services.memo.create({
      title: '有饭局', content: '', categoryId: null,
      scheduledAt: new Date(2026, 11, 26, 18, 0, 0, 0).getTime(), priority: 'normal', timezone: 'Asia/Shanghai',
    });
    replies.push(JSON.stringify({
      action: 'update',
      target: { id: memo.id.slice(0, 8), query: '吃饭', terms: ['有饭局'], kind: 'memo' },
      time_expr: '19:30',
    }));
    const result = await new ChatService().send({ conversationId: 'conversation-id-update', userMessage: '晚上吃饭改到七点半' });
    expect(result.finalText).toContain('已修改备忘录');
    const memos = await services.memo.list({ smartView: 'pending' });
    expect(memos).toHaveLength(1);
    expect(memos[0]).toMatchObject({ id: memo.id, scheduledAt: new Date(2026, 11, 26, 19, 30, 0, 0).getTime(), status: 'active' });
  });

  it('falls back to wording matching when the id short code does not resolve', async () => {
    await services.memo.create({
      title: '订饭', content: '', categoryId: null,
      scheduledAt: new Date(2026, 11, 26, 10, 30, 0, 0).getTime(), priority: 'normal', timezone: 'Asia/Shanghai',
    });
    replies.push(JSON.stringify({
      action: 'delete',
      target: { id: '00000000', query: '订饭', terms: ['订饭'], kind: 'memo' },
    }));
    const result = await new ChatService().send({ conversationId: 'conversation-id-fallback', userMessage: '把订饭取消了吧' });
    expect(result.finalText).toContain('已取消备忘录「订饭」');
    expect(await services.memo.list({ smartView: 'pending' })).toHaveLength(0);
  });

  it('restores a deleted memo when the user changes their mind', async () => {
    const memo = await services.memo.create({
      title: '有饭局', content: '', categoryId: null,
      scheduledAt: new Date(2026, 11, 26, 18, 20, 0, 0).getTime(), priority: 'normal', timezone: 'Asia/Shanghai',
    });
    expect(await services.memo.remove(memo.id)).toBe(true);
    replies.push(JSON.stringify({
      action: 'update',
      target: { id: memo.id.slice(0, 8), query: '还是去吃饭', terms: ['去吃饭'], kind: 'memo' },
      status: 'active',
    }));
    const result = await new ChatService().send({ conversationId: 'conversation-restore', userMessage: '我还是去吃饭吧' });
    expect(result.finalText).toContain('已恢复备忘录「有饭局」');
    const memos = await services.memo.list({ smartView: 'pending' });
    expect(memos).toHaveLength(1);
    expect(memos[0]).toMatchObject({ id: memo.id, title: '有饭局', status: 'active', scheduledAt: new Date(2026, 11, 26, 18, 20, 0, 0).getTime() });
    expect(await services.reminder.findByMemoId(memo.id)).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 26, 18, 20, 0, 0).getTime() });
    const body = JSON.parse((fetchMock.mock.calls[0]?.[1] as { body: string }).body);
    expect(body.messages[0]?.content as string).toContain('[已删除]');
  });

  it('restores a deleted memo and applies the new time in the same turn', async () => {
    const memo = await services.memo.create({
      title: '有饭局', content: '', categoryId: null,
      scheduledAt: new Date(2026, 11, 26, 18, 20, 0, 0).getTime(), priority: 'normal', timezone: 'Asia/Shanghai',
    });
    await services.memo.remove(memo.id);
    replies.push(JSON.stringify({
      action: 'update',
      target: { id: memo.id.slice(0, 8), query: '还是去吃饭', terms: ['去吃饭'], kind: 'memo' },
      status: 'active', time_expr: '19:00',
    }));
    const result = await new ChatService().send({ conversationId: 'conversation-restore-time', userMessage: '我还是去吃饭吧，改到七点' });
    expect(result.finalText).toContain('已修改备忘录');
    expect(result.finalText).toContain('19:00');
    const memos = await services.memo.list({ smartView: 'pending' });
    expect(memos).toHaveLength(1);
    expect(memos[0]).toMatchObject({ id: memo.id, scheduledAt: new Date(2026, 11, 26, 19, 0, 0, 0).getTime(), status: 'active' });
    expect(await services.reminder.findByMemoId(memo.id)).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 26, 19, 0, 0, 0).getTime() });
  });

  it('re-enables and moves the reminder when an expired memo is rescheduled to a future time', async () => {
    const oldAt = new Date(2026, 11, 26, 9, 0, 0, 0).getTime();
    const memo = await services.memo.create({ title: '吃饭', scheduledAt: oldAt, timezone: 'Asia/Shanghai' });
    await driver.execute(
      `INSERT INTO reminder (id, memo_id, remind_at, timezone, repeat_rule, ring_count, notification_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, NULL, NULL, 'triggered', ?, ?)`,
      ['expired-meal-reminder', memo.id, oldAt, 'Asia/Shanghai', oldAt, oldAt],
    );
    replies.push(JSON.stringify({
      action: 'update',
      target: { id: memo.id.slice(0, 8), query: '吃饭', terms: ['吃饭'], kind: 'memo' },
      time_expr: '10:20',
    }));

    const result = await new ChatService().send({ conversationId: 'conversation-expired-reschedule', userMessage: '吃饭时间改成十点二十' });

    expect(result.finalText).toContain('已修改备忘录「吃饭」');
    expect(await services.memo.findById(memo.id)).toMatchObject({ scheduledAt: new Date(2026, 11, 26, 10, 20, 0, 0).getTime(), status: 'active' });
    expect(await services.reminder.findByMemoId(memo.id)).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 26, 10, 20, 0, 0).getTime() });
  });

  it('rebuilds the reminder at the new plan time when a past deleted memo is restored and rescheduled in one turn', async () => {
    const oldAt = new Date(2026, 11, 26, 9, 0, 0, 0).getTime();
    const memo = await services.memo.create({ title: '吃饭', scheduledAt: oldAt, timezone: 'Asia/Shanghai' });
    await driver.execute(
      `INSERT INTO reminder (id, memo_id, remind_at, timezone, repeat_rule, ring_count, notification_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, NULL, NULL, 'cancelled', ?, ?)`,
      ['deleted-meal-reminder', memo.id, oldAt, 'Asia/Shanghai', oldAt, oldAt],
    );
    await services.memo.remove(memo.id);
    replies.push(JSON.stringify({
      action: 'update',
      target: { id: memo.id.slice(0, 8), query: '还是去吃饭', terms: ['吃饭'], kind: 'memo' },
      status: 'active', time_expr: '10:20',
    }));

    const result = await new ChatService().send({ conversationId: 'conversation-restore-past-time', userMessage: '我还是去吃饭吧，改到十点二十' });

    expect(result.finalText).toContain('已修改备忘录「吃饭」');
    expect(await services.memo.findById(memo.id)).toMatchObject({ scheduledAt: new Date(2026, 11, 26, 10, 20, 0, 0).getTime(), status: 'active' });
    expect(await services.reminder.findByMemoId(memo.id)).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 26, 10, 20, 0, 0).getTime() });
  });

  it('registers a restored future memo at its configured reminder offset instead of the plan time', async () => {
    const memo = await services.memo.create({ title: '接孩子', scheduledAt: TOMORROW, remindBeforeMinutes: 20, timezone: 'Asia/Shanghai' });
    await services.reminder.schedule(memo.id, TOMORROW - 20 * 60_000);
    await services.memo.remove(memo.id);
    replies.push(JSON.stringify({
      action: 'update',
      target: { id: memo.id.slice(0, 8), query: '接孩子', terms: ['接孩子'], kind: 'memo' },
      status: 'active',
    }));

    await new ChatService().send({ conversationId: 'conversation-restore-offset', userMessage: '还是把接孩子恢复吧' });

    expect(await services.memo.findById(memo.id)).toMatchObject({ scheduledAt: TOMORROW, remindBeforeMinutes: 20 });
    expect(await services.reminder.findByMemoId(memo.id)).toMatchObject({ status: 'scheduled', remindAt: TOMORROW - 20 * 60_000 });
  });

  it('creates a new memo when re-mentioning a deleted record without restore intent', async () => {
    const memo = await services.memo.create({
      title: '去吃饭', content: '', categoryId: null,
      scheduledAt: new Date(2026, 11, 26, 18, 20, 0, 0).getTime(), priority: 'normal', timezone: 'Asia/Shanghai',
    });
    await services.memo.remove(memo.id);
    replies.push(JSON.stringify({
      action: 'update',
      target: { id: memo.id.slice(0, 8), query: '去吃饭', terms: ['去吃饭'], kind: 'memo' },
      date_expr: 'today', time_expr: '19:30',
    }));
    const result = await new ChatService().send({ conversationId: 'conversation-restore-create', userMessage: '七点半去吃饭吧' });
    expect(result.finalText).toContain('已添加到备忘录');
    const memos = await services.memo.list({ smartView: 'pending' });
    expect(memos).toHaveLength(1);
    expect(memos[0]).toMatchObject({ title: '去吃饭', scheduledAt: new Date(2026, 11, 26, 19, 30, 0, 0).getTime() });
    expect(memos[0]?.id).not.toBe(memo.id);
  });

  it('applies the same update to multiple selected memos and reverts all of them', async () => {
    const first = await services.memo.create({ title: '部门周会', scheduledAt: new Date(2026, 11, 26, 14, 0, 0, 0).getTime() });
    const second = await services.memo.create({ title: '项目评审', scheduledAt: new Date(2026, 11, 26, 16, 0, 0, 0).getTime() });
    await services.reminder.schedule(first.id, new Date(2026, 11, 26, 14, 0, 0, 0).getTime());
    await services.reminder.schedule(second.id, new Date(2026, 11, 26, 16, 0, 0, 0).getTime());
    replies.push(JSON.stringify({
      action: 'update',
      target: { query: '下午的两个安排', terms: ['部门周会', '项目评审'], kind: 'memo' },
      date_expr: 'today', time_expr: '20:00',
    }));
    const ambiguous = await new ChatService().send({ conversationId: 'conversation-batch', userMessage: '把下午的两个安排都改到八点' });
    expect(ambiguous.finalText).toContain('找到多条可能的备忘录');
    expect(ambiguous.finalText).toContain('回复序号选择');
    expect(ambiguous.finalText).toContain('部门周会');
    expect(ambiguous.finalText).toContain('项目评审');
    expect((await services.memo.findById(first.id))?.scheduledAt).toBe(new Date(2026, 11, 26, 14, 0, 0, 0).getTime());

    replies.push(JSON.stringify({ action: 'update', candidate_indexes: [1, 2] }));
    const chosen = await new ChatService().send({ conversationId: 'conversation-batch', userMessage: '两个都改' });
    expect(chosen.finalText).toContain('已修改 2 条备忘录');
    const at8 = new Date(2026, 11, 26, 20, 0, 0, 0).getTime();
    expect((await services.memo.findById(first.id))?.scheduledAt).toBe(at8);
    expect((await services.memo.findById(second.id))?.scheduledAt).toBe(at8);
    expect((await services.reminder.findByMemoId(first.id))).toMatchObject({ status: 'scheduled', remindAt: at8 });
    expect((await services.reminder.findByMemoId(second.id))).toMatchObject({ status: 'scheduled', remindAt: at8 });

    replies.push(JSON.stringify({ action: 'chat', reply: null, revert_previous: true }));
    const reverted = await new ChatService().send({ conversationId: 'conversation-batch', userMessage: '这次批量改错了，全部还原' });
    expect(reverted.finalText).toContain('已把刚才改错的内容还原');
    expect((await services.memo.findById(first.id))?.scheduledAt).toBe(new Date(2026, 11, 26, 14, 0, 0, 0).getTime());
    expect((await services.memo.findById(second.id))?.scheduledAt).toBe(new Date(2026, 11, 26, 16, 0, 0, 0).getTime());
    expect((await services.reminder.findByMemoId(first.id))).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 26, 14, 0, 0, 0).getTime() });
    expect((await services.reminder.findByMemoId(second.id))).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 26, 16, 0, 0, 0).getTime() });
  });

  it('lists deleted candidates on restore intent and restores them all on request', async () => {
    const first = await services.memo.create({ title: '去吃饭', scheduledAt: new Date(2026, 11, 26, 18, 20, 0, 0).getTime() });
    const second = await services.memo.create({ title: '去吃饭', scheduledAt: new Date(2026, 11, 27, 12, 0, 0, 0).getTime() });
    await services.memo.remove(first.id);
    await services.memo.remove(second.id);
    replies.push(JSON.stringify({
      action: 'update',
      target: { query: '去吃饭', terms: ['去吃饭'], kind: 'memo' },
      status: 'active',
    }));
    const asked = await new ChatService().send({ conversationId: 'conversation-restore-multi', userMessage: '我还是去吃饭吧' });
    expect(asked.finalText).toContain('已删除的记录');
    expect(asked.finalText).toContain('回复序号恢复');
    expect(await services.memo.list({ smartView: 'pending' })).toHaveLength(0);

    replies.push(JSON.stringify({ action: 'update', candidate_indexes: [1, 2] }));
    const chosen = await new ChatService().send({ conversationId: 'conversation-restore-multi', userMessage: '全部恢复' });
    expect(chosen.finalText).toContain('已恢复 2 条备忘录');
    const memos = await services.memo.list({ smartView: 'pending' });
    expect(memos).toHaveLength(2);
    expect((await services.reminder.findByMemoId(first.id))).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 26, 18, 20, 0, 0).getTime() });
    expect((await services.reminder.findByMemoId(second.id))).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 27, 12, 0, 0, 0).getTime() });
  });

  it('confirms a single deleted candidate by wording before restoring it', async () => {
    const memo = await services.memo.create({ title: '还书', scheduledAt: new Date(2026, 11, 26, 18, 0, 0, 0).getTime() });
    await services.memo.remove(memo.id);
    replies.push(JSON.stringify({
      action: 'update',
      target: { query: '还书', terms: ['还书'], kind: 'memo' },
      status: 'active',
    }));
    const asked = await new ChatService().send({ conversationId: 'conversation-restore-single', userMessage: '昨天那个还书我还是想要回来' });
    expect(asked.finalText).toContain('已删除的记录');
    expect(asked.finalText).toContain('还书');
    expect(await services.memo.list({ smartView: 'pending' })).toHaveLength(0);

    replies.push(JSON.stringify({ action: 'update', candidate_index: 1 }));
    const chosen = await new ChatService().send({ conversationId: 'conversation-restore-single', userMessage: '恢复' });
    expect(chosen.finalText).toContain('已恢复 1 条备忘录');
    const memos = await services.memo.list({ smartView: 'pending' });
    expect(memos).toHaveLength(1);
    expect(memos[0]).toMatchObject({ id: memo.id, status: 'active' });
    expect(await services.reminder.findByMemoId(memo.id)).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 26, 18, 0, 0, 0).getTime() });
  });

  it('attaches a tappable candidate card to multi-candidate update questions and applies the tap locally', async () => {
    const first = await services.memo.create({ title: '部门周会', scheduledAt: new Date(2026, 11, 26, 14, 0, 0, 0).getTime() });
    const second = await services.memo.create({ title: '项目评审', scheduledAt: new Date(2026, 11, 26, 16, 0, 0, 0).getTime() });
    await services.reminder.schedule(first.id, new Date(2026, 11, 26, 14, 0, 0, 0).getTime());
    await services.reminder.schedule(second.id, new Date(2026, 11, 26, 16, 0, 0, 0).getTime());
    replies.push(JSON.stringify({
      action: 'update',
      target: { query: '下午的两个安排', terms: ['部门周会', '项目评审'], kind: 'memo' },
      time_expr: '20:00',
    }));
    const chat = new ChatService();
    const asked = await chat.send({ conversationId: 'conversation-card-update', userMessage: '把下午的两个安排都改到八点' });
    expect(asked.candidateCard).toMatchObject({ version: 1, verb: 'update', resolved: false });
    expect(asked.candidateCard?.options).toHaveLength(2);
    expect(asked.candidateCard?.options[0]).toMatchObject({ index: 1, type: 'memo', title: '部门周会' });
    expect(asked.candidateCard?.options[1]).toMatchObject({ index: 2, type: 'memo', title: '项目评审' });
    const askedCalls = fetchMock.mock.calls.length;

    const applied = await chat.applyCandidateSelection({ userMessage: '全部修改', operationId: asked.operationId!, indexes: [1, 2] });
    expect(applied.finalText).toContain('已修改 2 条备忘录');
    expect(fetchMock.mock.calls.length).toBe(askedCalls);
    const at8 = new Date(2026, 11, 26, 20, 0, 0, 0).getTime();
    expect((await services.memo.findById(first.id))?.scheduledAt).toBe(at8);
    expect((await services.memo.findById(second.id))?.scheduledAt).toBe(at8);
    expect((await services.reminder.findByMemoId(first.id))).toMatchObject({ status: 'scheduled', remindAt: at8 });
    expect((await services.reminder.findByMemoId(second.id))).toMatchObject({ status: 'scheduled', remindAt: at8 });

    const stale = await chat.applyCandidateSelection({ userMessage: '再点一次', operationId: asked.operationId!, indexes: [1] });
    expect(stale.finalText).toContain('已经处理过');
    expect((await services.memo.findById(first.id))?.scheduledAt).toBe(at8);
  });

  it('applies a single candidate tap to the chosen memo only', async () => {
    const first = await services.memo.create({ title: '取快递', scheduledAt: new Date(2026, 11, 26, 18, 0, 0, 0).getTime() });
    const second = await services.memo.create({ title: '取快递', scheduledAt: new Date(2026, 11, 27, 9, 0, 0, 0).getTime() });
    replies.push(JSON.stringify({
      action: 'update',
      target: { query: '取快递', terms: ['取快递'], kind: 'memo' },
      time_expr: '21:00',
    }));
    const chat = new ChatService();
    const asked = await chat.send({ conversationId: 'conversation-card-single', userMessage: '把取快递改到九点' });
    expect(asked.candidateCard?.options).toHaveLength(2);
    const applied = await chat.applyCandidateSelection({ userMessage: '选择第 1 条', operationId: asked.operationId!, indexes: [1] });
    expect(applied.finalText).toContain('已修改备忘录「取快递」');
    expect((await services.memo.findById(first.id))?.scheduledAt).toBe(new Date(2026, 11, 26, 21, 0, 0, 0).getTime());
    expect((await services.memo.findById(second.id))?.scheduledAt).toBe(new Date(2026, 11, 27, 9, 0, 0, 0).getTime());
  });

  it('attaches a delete candidate card and cancels the tapped memo locally', async () => {
    const first = await services.memo.create({ title: '取快递', scheduledAt: new Date(2026, 11, 26, 18, 0, 0, 0).getTime() });
    const second = await services.memo.create({ title: '取快递', scheduledAt: new Date(2026, 11, 27, 9, 0, 0, 0).getTime() });
    replies.push(JSON.stringify({ action: 'delete', target: { query: '取快递', terms: ['取快递'], kind: 'memo' } }));
    const chat = new ChatService();
    const asked = await chat.send({ conversationId: 'conversation-card-delete', userMessage: '取消取快递' });
    expect(asked.candidateCard).toMatchObject({ version: 1, verb: 'delete', resolved: false });
    expect(asked.candidateCard?.options).toHaveLength(2);
    expect((await services.memo.findById(first.id))?.deletedAt).toBeNull();

    const applied = await chat.applyCandidateSelection({ userMessage: '选择第 2 条', operationId: asked.operationId!, indexes: [2] });
    expect(applied.finalText).toContain('已取消备忘录「取快递」');
    expect(applied.card?.action).toBe('delete');
    expect((await services.memo.findById(first.id))?.deletedAt).toBeNull();
    expect((await services.memo.findById(second.id))?.deletedAt).not.toBeNull();
  });

  it('attaches a restore candidate card and restores the tapped deleted records locally', async () => {
    const first = await services.memo.create({ title: '去吃饭', scheduledAt: new Date(2026, 11, 26, 18, 20, 0, 0).getTime() });
    const second = await services.memo.create({ title: '去吃饭', scheduledAt: new Date(2026, 11, 27, 12, 0, 0, 0).getTime() });
    await services.memo.remove(first.id);
    await services.memo.remove(second.id);
    replies.push(JSON.stringify({ action: 'update', target: { query: '去吃饭', terms: ['去吃饭'], kind: 'memo' }, status: 'active' }));
    const chat = new ChatService();
    const asked = await chat.send({ conversationId: 'conversation-card-restore', userMessage: '我还是去吃饭吧' });
    expect(asked.candidateCard).toMatchObject({ version: 1, verb: 'restore', resolved: false });
    expect(asked.candidateCard?.options.map((option) => option.deleted)).toEqual([true, true]);
    expect(await services.memo.list({ smartView: 'pending' })).toHaveLength(0);

    const applied = await chat.applyCandidateSelection({ userMessage: '全部恢复', operationId: asked.operationId!, indexes: [1, 2] });
    expect(applied.finalText).toContain('已恢复 2 条备忘录');
    expect(await services.memo.list({ smartView: 'pending' })).toHaveLength(2);
    expect((await services.reminder.findByMemoId(first.id))).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 26, 18, 20, 0, 0).getTime() });
    expect((await services.reminder.findByMemoId(second.id))).toMatchObject({ status: 'scheduled', remindAt: new Date(2026, 11, 27, 12, 0, 0, 0).getTime() });
  });
});
