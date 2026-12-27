import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseManager } from '@/database';
import { createServices, type ServiceRegistry } from '@/services';
import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';

describe('history cleanup', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let services: ServiceRegistry;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    services = createServices(driver);
  });

  afterEach(async () => {
    await manager.close();
  });

  it('deletes a conversation or clears chat history without touching created memos or standalone operations', async () => {
    await services.agents.ensureBuiltinAgents();
    const agent = (await services.agents.list())[0]!;
    const createConversation = (title: string) => services.conversations.create({
      title,
      agentId: agent.id,
      agentName: agent.name,
      modelId: null,
      modelName: null,
      promptVersionId: null,
    });
    const first = await createConversation('第一段对话');
    const second = await createConversation('第二段对话');
    const third = await createConversation('第三段对话');
    for (const conversation of [first, second, third]) {
      await services.conversations.append(conversation.id, { role: 'user', content: `${conversation.title}的用户原话` });
      await services.conversations.append(conversation.id, { role: 'assistant', content: `${conversation.title}的回复` });
    }
    await services.assistantOperations.create({ id: 'history-op-first', conversationId: first.id, userMessage: '第一段原话', action: 'chat', payload: {} });
    await services.assistantOperations.create({ id: 'history-op-second', conversationId: second.id, userMessage: '第二段原话', action: 'chat', payload: {} });
    await services.assistantOperations.create({ id: 'history-op-standalone', conversationId: null, userMessage: '未关联会话的原话', action: 'chat', payload: {} });
    const memo = await services.memo.create({ title: '历史清理不能误删的备忘录' });

    expect(await services.conversations.remove(first.id)).toBe(true);
    expect(await services.conversations.remove('missing-conversation')).toBe(false);
    expect(await services.conversations.findById(first.id)).toBeNull();
    expect(await services.conversations.messages(first.id)).toEqual([]);
    expect(await services.assistantOperations.findById('history-op-first')).toBeNull();
    expect(await services.assistantOperations.findById('history-op-second')).not.toBeNull();
    expect(new Set((await services.conversations.list()).map((item) => item.id))).toEqual(new Set([second.id, third.id]));

    expect(await services.conversations.clear()).toBe(2);
    expect(await services.conversations.list()).toEqual([]);
    expect(await services.conversations.messages(second.id)).toEqual([]);
    expect(await services.conversations.messages(third.id)).toEqual([]);
    expect(await services.assistantOperations.findById('history-op-second')).toBeNull();
    expect((await services.assistantOperations.findById('history-op-standalone'))?.userMessage).toBe('未关联会话的原话');
    expect((await services.memo.findById(memo.id))?.deletedAt).toBeNull();
    expect(await services.memo.findById(memo.id)).toMatchObject({ title: '历史清理不能误删的备忘录', status: 'active' });
  });

  it('removes or clears fired-alarm history only and keeps the memo and scheduled reminder', async () => {
    const future = Date.now() + 3_600_000;
    const memo = await services.memo.create({ title: '保留的提醒', content: '历史清空后仍应保留', scheduledAt: future });
    const reminder = await services.reminder.schedule(memo.id, future, 'FREQ=DAILY');
    await driver.execute(
      `INSERT INTO reminder_fires (id, reminder_id, memo_id, title, content, scheduled_at, fired_at, repeat_rule)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['fire-old', reminder.id, memo.id, memo.title, memo.content, future - 86_400_000, future - 86_300_000, 'FREQ=DAILY'],
    );
    await driver.execute(
      `INSERT INTO reminder_fires (id, reminder_id, memo_id, title, content, scheduled_at, fired_at, repeat_rule)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['fire-new', reminder.id, memo.id, memo.title, memo.content, future, future, 'FREQ=DAILY'],
    );

    expect((await services.reminder.triggeredHistory()).map((item) => item.id)).toEqual(['fire-new', 'fire-old']);
    expect(await services.reminder.removeTriggeredHistory('fire-old')).toBe(true);
    expect(await services.reminder.removeTriggeredHistory('fire-old')).toBe(false);
    expect((await services.reminder.triggeredHistory()).map((item) => item.id)).toEqual(['fire-new']);
    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('scheduled');
    expect((await services.memo.findById(memo.id))?.deletedAt).toBeNull();

    expect(await services.reminder.clearTriggeredHistory()).toBe(1);
    expect(await services.reminder.triggeredHistory()).toEqual([]);
    expect(await services.reminder.clearTriggeredHistory()).toBe(0);
    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('scheduled');
    expect((await services.memo.findById(memo.id))?.status).toBe('active');
  });

  it('clears all completed quick notes while leaving active notes untouched', async () => {
    const active = await services.quickNotes.create('普通便签', '继续保留');
    const completedA = await services.quickNotes.create('已完成 A', '内容 A');
    const completedB = await services.quickNotes.create('已完成 B', '内容 B');
    await services.quickNotes.archive(completedA.id, true);
    await services.quickNotes.archive(completedB.id, true);

    expect(await services.quickNotes.removeArchived()).toBe(2);
    expect(await services.quickNotes.list(true)).toEqual([]);
    expect((await services.quickNotes.list(false)).map((item) => item.id)).toEqual([active.id]);
    expect((await services.quickNotes.findById(active.id))?.deletedAt).toBeNull();
    expect((await services.quickNotes.findById(completedA.id))?.deletedAt).not.toBeNull();
    expect((await services.quickNotes.findById(completedB.id))?.deletedAt).not.toBeNull();
    expect(await services.quickNotes.removeArchived()).toBe(0);
  });

  it('assigns and filters quick notes by category, restores deleted notes to their previous state, and clears categories on deletion', async () => {
    const work = await services.category.create({ name: '工作', icon: '💼' });
    const life = await services.category.create({ name: '生活', icon: '🏠' });
    const active = await services.quickNotes.create('工作想法', '保留分类', null, work.id);
    const completed = await services.quickNotes.create('工作清单', '完成后删除', null, work.id);
    await services.quickNotes.archive(completed.id, true);
    const deletedActive = await services.quickNotes.create('普通便签', '删除后应回普通列表');
    const deletedCompleted = await services.quickNotes.create('已完成便签', '删除后应回已完成', null, work.id);
    await services.quickNotes.archive(deletedCompleted.id, true);
    expect((await services.quickNotes.findById(active.id))?.categoryId).toBe(work.id);

    expect(await services.quickNotes.remove(deletedActive.id)).toBe(true);
    expect(await services.quickNotes.remove(deletedCompleted.id)).toBe(true);
    expect(new Set((await services.quickNotes.listDeleted()).map((note) => note.id))).toEqual(new Set([deletedActive.id, deletedCompleted.id]));

    const restoredActive = await services.quickNotes.restore(deletedActive.id);
    expect(restoredActive).toMatchObject({ id: deletedActive.id, archivedAt: null, deletedAt: null, categoryId: null });
    if (!restoredActive) throw new Error('恢复普通便签失败');
    expect(await services.quickNotes.restore(deletedActive.id)).toBeNull();
    const restoredCompleted = await services.quickNotes.restore(deletedCompleted.id);
    expect(restoredCompleted?.archivedAt).not.toBeNull();
    expect(restoredCompleted?.deletedAt).toBeNull();
    if (!restoredCompleted) throw new Error('恢复已完成便签失败');
    expect((await services.quickNotes.list(false)).map((note) => note.id)).toEqual(expect.arrayContaining([active.id, restoredActive.id]));
    expect((await services.quickNotes.list(true)).map((note) => note.id)).toEqual(expect.arrayContaining([completed.id, restoredCompleted.id]));
    expect(await services.quickNotes.listDeleted()).toEqual([]);

    expect((await services.quickNotes.update(active.id, '工作想法更新', '保留分类', null))?.categoryId).toBeNull();
    const reassigned = await services.quickNotes.update(active.id, '工作想法更新', '保留分类', work.id);
    expect(reassigned?.categoryId).toBe(work.id);
    await services.category.remove(work.id, { mode: 'transfer', transferToCategoryId: life.id });
    expect((await services.quickNotes.findById(active.id))?.categoryId).toBe(life.id);
    await services.category.remove(life.id, { mode: 'uncategorize' });
    expect((await services.quickNotes.findById(active.id))?.categoryId).toBeNull();
  });

  it('permanently deletes only explicitly selected soft-deleted quick notes', async () => {
    const active = await services.quickNotes.create('仍在使用', '不能被批量永久删除');
    const purgeTarget = await services.quickNotes.create('待永久删除', '已删除且被选中');
    const keepDeleted = await services.quickNotes.create('继续保留在已删除', '未选中');
    await services.quickNotes.remove(purgeTarget.id);
    await services.quickNotes.remove(keepDeleted.id);

    expect(await services.quickNotes.purgeDeleted([active.id, purgeTarget.id, 'missing-note'])).toBe(1);
    expect(await services.quickNotes.findById(purgeTarget.id)).toBeNull();
    expect((await services.quickNotes.findById(active.id))?.deletedAt).toBeNull();
    expect((await services.quickNotes.findById(keepDeleted.id))?.deletedAt).not.toBeNull();
    expect((await services.quickNotes.listDeleted()).map((note) => note.id)).toEqual([keepDeleted.id]);
    expect(await services.quickNotes.purgeDeleted([])).toBe(0);
  });
});
