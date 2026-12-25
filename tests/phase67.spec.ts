import { afterEach, beforeEach, describe, expect, it } from 'vitest';import { createServices } from '@/services';import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';import type { DatabaseManager } from '@/database';describe('phase 6 and 7 core services', () => {  let manager: DatabaseManager;  let driver: SqlJsDriver;  let services: ReturnType<typeof createServices>;  beforeEach(async () => {    const setup = await createTestDatabase();    manager = setup.manager;    driver = setup.driver;    services = createServices(driver);  });  afterEach(async () => {    await manager.close();  });  it('ranks pinned memos by pin time then priority and insertion order', async () => {
    const a = await services.memo.create({ title: '普通A' });
    const b = await services.memo.create({ title: '紧急B', priority: 'urgent' });
    const c = await services.memo.create({ title: '重要C', priority: 'important' });
    const d = await services.memo.create({ title: '普通D' });
    expect((await services.memo.list()).map((item) => item.title)).toEqual(['紧急B', '重要C', '普通A', '普通D']);
    await services.memo.setPinned(a.id, true, 1000);
    expect((await services.memo.list()).map((item) => item.title)).toEqual(['普通A', '紧急B', '重要C', '普通D']);
    await services.memo.setPinned(d.id, true, 2000);
    expect((await services.memo.list()).map((item) => item.title)).toEqual(['普通D', '普通A', '紧急B', '重要C']);
    await services.memo.setPinned(d.id, false, 3000);
    expect((await services.memo.list()).map((item) => item.title)).toEqual(['普通A', '紧急B', '重要C', '普通D']);
    expect(b.id).toBeTruthy();
    expect(c.id).toBeTruthy();
  });
  it('aggregates usage statistics for a selected time range', async () => {
    const start = Date.now() - 60_000;
    const active = await services.memo.create({ title: '未完成事项' });
    const done = await services.memo.create({ title: '已完成事项' });
    await services.memo.complete(done.id);
    await services.quickNotes.create('统计便签', '内容');
    await services.statistics.recordModelRequests('deepseek', 'DeepSeek', 3);
    await services.statistics.recordAgentRoute('general', '全能备忘录助手', Date.now(), 2);
    const report = await services.statistics.report(start, Date.now() + 60_000);
    expect(report.memosCreated).toBe(2);
    expect(report.memosCompleted.map((item) => item.id)).toContain(done.id);
    expect(report.memosPending.map((item) => item.id)).toContain(active.id);
    expect(report.notesCreated).toHaveLength(1);
    expect(report.modelRequests[0]).toEqual({ name: 'DeepSeek', count: 3 });
    expect(report.agentRoutes[0]).toEqual({ name: '全能备忘录助手', count: 2 });
  });
  it('creates, lists and removes quick notes', async () => {
    const note = await services.quickNotes.create('灵感', '做一个漂亮的毛玻璃备忘录');
    expect(note.title).toBe('灵感');
    expect(await services.quickNotes.list()).toHaveLength(1);
    expect(await services.quickNotes.remove(note.id)).toBe(true);
    expect(await services.quickNotes.list()).toHaveLength(0);
  });
  it('schedules, lists and cancels reminders with 1:1 memo constraint', async () => {    const memo = await services.memo.create({ title: '提醒测试', content: '记得开会' });    const scheduled = await services.reminder.schedule(memo.id, Date.now() + 3600_000, 'FREQ=DAILY');    expect(scheduled.status).toBe('scheduled');    expect(scheduled.repeatRule).toBe('FREQ=DAILY');    const list = await services.reminder.list('scheduled');    expect(list).toHaveLength(1);    expect(list[0]?.title).toBe('提醒测试');    expect(await services.reminder.cancelByMemoId(memo.id)).toBe(true);    expect((await services.reminder.findByMemoId(memo.id))?.status).toBe('cancelled');  });  it('exports and restores a JSON backup with integrity check', async () => {    await services.category.create({ name: '备份分类' });    await services.memo.create({ title: '备份备忘录' });    const json = await services.backup.exportJson();    const parsed = JSON.parse(json);    expect(parsed.format_version).toBe(1);    expect(parsed.tables.memo).toHaveLength(1);    await services.memo.create({ title: '导入前新增' });    await services.backup.importJson(json);    const memos = await services.memo.list();    expect(memos).toHaveLength(1);    expect(memos[0]?.title).toBe('备份备忘录');    const corruptDoc = JSON.parse(json);    corruptDoc.tables.memo[0].title = '被篡改';    const corrupt = JSON.stringify(corruptDoc);    await expect(services.backup.importJson(corrupt)).rejects.toThrow('完整性校验失败');  });  it('encrypts and decrypts backups with PBKDF2 + AES-GCM', async () => {
    await services.memo.create({ title: '加密备份内容' });
    const encrypted = await services.backup.exportEncrypted('secret123');
    expect(encrypted).not.toContain('加密备份内容');
    await services.memo.create({ title: '覆盖前内容' });
    await services.backup.importEncrypted(encrypted, 'secret123');
    const memos = await services.memo.list();
    expect(memos.map((item) => item.title)).toContain('加密备份内容');
    expect(memos.map((item) => item.title)).not.toContain('覆盖前内容');
    await expect(services.backup.importEncrypted(encrypted, 'wrong-password')).rejects.toThrow('解密失败');
  });});