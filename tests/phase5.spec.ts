import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServices } from '@/services';
import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';
import type { DatabaseManager } from '@/database';

describe('phase 5 classification and undo', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let services: ReturnType<typeof createServices>;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    services = createServices(driver);
  });

  afterEach(async () => {
    await manager.close();
  });

  it('creates pending suggestions, auto accepts on expiry, and supports adjustment', async () => {
    const work = await services.category.create({ name: '工作', keywords: '开会, 项目', description: '会议 项目' });
    const memo = await services.memo.create({ title: '准备项目会议', content: '明天开会' });
    const now = Date.now();
    const suggestion = await services.classification.evaluate({ memo, modelScore: 0.9, now });
    expect(suggestion?.status).toBe('pending');
    expect(suggestion?.suggestedCategoryId).toBe(work.id);

    const pending = await services.classification.listPending(now + 1000);
    expect(pending).toHaveLength(1);
    expect((await services.memo.findById(memo.id))?.categoryId).toBeNull();

    const second = await services.memo.create({ title: '普通记录' });
    const secondSuggestion = await services.classification.evaluate({ memo: second, modelScore: 0.5, now });
    expect(secondSuggestion).toBeNull();

    const another = await services.memo.create({ title: '另一个项目会议', content: '项目 开会' });
    const auto = await services.classification.evaluate({ memo: another, modelScore: 0.9, now });
    await services.classification.processExpired(now + 6000);
    expect((await services.memo.findById(another.id))?.categoryId).toBe(work.id);
    expect((await services.classification.findById(auto?.id ?? ''))?.status).toBe('accepted');

    const adjustMemo = await services.memo.create({ title: '调整分类测试' });
    const adjustSuggestion = await services.classification.evaluate({ memo: adjustMemo, modelScore: 0.9, now });
    await services.classification.adjust(adjustSuggestion?.id ?? '', null, now + 1000);
    expect((await services.memo.findById(adjustMemo.id))?.categoryId).toBeNull();
  });

  it('records and undoes memo create, update, delete and status changes', async () => {
    const created = await services.memo.create({ title: '撤销创建' });
    const createOperation = await services.operations.findUndoable();
    expect(createOperation?.action_type).toBe('create');
    await services.operations.undo(createOperation?.id ?? '');
    expect(await services.memo.findById(created.id)).toBeNull();

    const memo = await services.memo.create({ title: '撤销修改' });
    await services.memo.update(memo.id, { title: '修改后' });
    const updateOperation = await services.operations.findUndoable();
    await services.operations.undo(updateOperation?.id ?? '');
    expect((await services.memo.findById(memo.id))?.title).toBe('撤销修改');

    await services.memo.complete(memo.id);
    const completeOperation = await services.operations.findUndoable();
    await services.operations.undo(completeOperation?.id ?? '');
    expect((await services.memo.findById(memo.id))?.status).toBe('active');

    await services.memo.remove(memo.id);
    const deleteOperation = await services.operations.findUndoable();
    await services.operations.undo(deleteOperation?.id ?? '');
    expect((await services.memo.findById(memo.id))?.title).toBe('撤销修改');
  });

  it('expires undo capability outside the configured window', async () => {
    await services.settings.set('operation.undo_window_minutes', 5);
    const memo = await services.memo.create({ title: '过期撤销' });
    const operation = await services.operations.findUndoable();
    const future = Date.now() + 6 * 60_000;
    expect(await services.operations.undo(operation?.id ?? '', future)).toBe(false);
    expect(await services.memo.findById(memo.id)).not.toBeNull();
  });
});