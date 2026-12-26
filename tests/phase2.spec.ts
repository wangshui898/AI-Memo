import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DefaultCategoryService, DefaultMemoService } from '@/services';
import type { DatabaseManager } from '@/database';
import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';
import {
  MAX_CUSTOM_CATEGORY_ICONS,
  addCustomCategoryIcon,
  normalizeCustomCategoryIcon,
  parseCustomCategoryIcons,
  removeCustomCategoryIcon,
} from '@/constants/categoryIcons';
import { APP_ICON_OPTIONS, DEFAULT_APP_ICON_STYLE, appIconUrl } from '@/constants/appIcons';

describe('category emoji favorites and default app icon', () => {
  it('accepts one complete emoji grapheme and rejects plain text or multiple emoji', () => {
    expect(normalizeCustomCategoryIcon(' 🦊 ')).toBe('🦊');
    expect(normalizeCustomCategoryIcon('❤️')).toBe('❤️');
    expect(normalizeCustomCategoryIcon('👨‍👩‍👧')).toBe('👨‍👩‍👧');
    expect(normalizeCustomCategoryIcon('1️⃣')).toBe('1️⃣');
    expect(normalizeCustomCategoryIcon('abc')).toBeNull();
    expect(normalizeCustomCategoryIcon('🦊🐼')).toBeNull();
    expect(normalizeCustomCategoryIcon('   ')).toBeNull();
  });

  it('puts newly added favorites first, deduplicates them and preserves the limit', () => {
    const first = addCustomCategoryIcon([], '🦊');
    expect(first).toEqual({ ok: true, icon: '🦊', icons: ['🦊'] });
    const second = addCustomCategoryIcon(['🦊'], '👨‍👩‍👧');
    expect(second).toEqual({ ok: true, icon: '👨‍👩‍👧', icons: ['👨‍👩‍👧', '🦊'] });
    expect(addCustomCategoryIcon(['🦊'], '🦊').ok).toBe(false);
    expect(addCustomCategoryIcon([], '📁').ok).toBe(false);
    expect(addCustomCategoryIcon([], 'not-an-emoji').ok).toBe(false);
    const full = Array.from({ length: MAX_CUSTOM_CATEGORY_ICONS }, (_, index) => `icon-${index}`);
    expect(addCustomCategoryIcon(full, '🐼').ok).toBe(false);
  });

  it('restores only valid unique custom emoji from persisted settings without preset duplicates', () => {
    const raw = JSON.stringify(['🦊', '📁', 'invalid', '🦊', '👨‍👩‍👧', '🍀', 123]);
    expect(parseCustomCategoryIcons(raw)).toEqual(['🦊', '👨‍👩‍👧', '🍀']);
    expect(parseCustomCategoryIcons('{broken')).toEqual([]);
    expect(parseCustomCategoryIcons('{}')).toEqual([]);
  });

  it('removes a favorite while preserving the newest-first order of the rest', () => {
    expect(removeCustomCategoryIcon(['🐼', '🦊', '👨‍👩‍👧'], '🦊')).toEqual(['🐼', '👨‍👩‍👧']);
  });

  it('uses the brain checklist as the app default and fallback icon', () => {
    expect(DEFAULT_APP_ICON_STYLE).toBe('brain');
    expect(APP_ICON_OPTIONS[0]).toMatchObject({ style: 'brain', label: '思维清单' });
    expect(appIconUrl(DEFAULT_APP_ICON_STYLE)).toBe(APP_ICON_OPTIONS[0]?.url);
  });
});

describe('phase 2 memo and category services', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let categoryService: DefaultCategoryService;
  let memoService: DefaultMemoService;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    categoryService = new DefaultCategoryService(driver);
    memoService = new DefaultMemoService(driver);
  });

  afterEach(async () => {
    await manager.close();
  });

  it('manages categories, ordering, transfers and deletion without cascading memos or reminders', async () => {
    const work = await categoryService.create({ name: '工作', icon: '💼', color: '#2563eb', description: '项目与会议', keywords: '开会, 项目' });
    const life = await categoryService.create({ name: '生活', icon: '🏠', color: '#16a34a' });
    const disabled = await categoryService.create({ name: '停用项', enabled: false });

    expect((await categoryService.listAll()).map((item) => item.name)).toEqual(['工作', '生活', '停用项']);
    expect((await categoryService.listEnabled()).map((item) => item.id)).toEqual([work.id, life.id]);
    expect(disabled.enabled).toBe(0);

    const reordered = await categoryService.move(life.id, 'up');
    expect(reordered.map((item) => item.name)).toEqual(['生活', '工作', '停用项']);

    const updated = await categoryService.update(work.id, { name: '工作项目', color: '#1d4ed8', enabled: true });
    expect(updated?.name).toBe('工作项目');
    expect(updated?.color).toBe('#1d4ed8');

    const memo = await memoService.create({ title: '周会资料', categoryId: work.id });
    const now = Date.now();
    await driver.execute(
      `INSERT INTO reminder (id, memo_id, remind_at, timezone, status, created_at, updated_at)
       VALUES ('reminder-1', ?, ?, 'Asia/Shanghai', 'scheduled', ?, ?)`,
      [memo.id, now + 3600_000, now, now],
    );
    await driver.execute(
      `INSERT INTO category_suggestions (id, memo_id, suggested_category_id, confidence, status, created_at, expires_at)
       VALUES ('suggestion-1', ?, ?, 0.9, 'pending', ?, ?)`,
      [memo.id, work.id, now, now + 5000],
    );

    expect(await categoryService.countMemos(work.id)).toBe(1);
    await categoryService.remove(work.id, { mode: 'transfer', transferToCategoryId: life.id });

    expect(await categoryService.countMemos(work.id)).toBe(0);
    expect((await memoService.findById(memo.id))?.categoryId).toBe(life.id);
    const reminders = await driver.query<{ count: number }>('SELECT COUNT(*) AS count FROM reminder WHERE memo_id = ?', [memo.id]);
    expect(reminders[0]?.count).toBe(1);
    const suggestions = await driver.query<{ suggested_category_id: string | null }>('SELECT suggested_category_id FROM category_suggestions WHERE id = ?', ['suggestion-1']);
    expect(suggestions[0]?.suggested_category_id).toBeNull();

    await categoryService.remove(life.id, { mode: 'uncategorize' });
    expect((await memoService.findById(memo.id))?.categoryId).toBeNull();
    expect((await driver.query<{ count: number }>('SELECT COUNT(*) AS count FROM reminder WHERE memo_id = ?', [memo.id]))[0]?.count).toBe(1);
  });

  it('computes global stats independently from list filters and searches category names', async () => {
    const health = await categoryService.create({ name: '健康', icon: '💚' });
    const reference = new Date(2026, 11, 25, 10, 0, 0, 0).getTime();
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0, 0, 0).getTime();

    const pastToday = await memoService.create({ title: '上午体检', scheduledAt: at(25, 8), timezone: 'Asia/Shanghai', categoryId: health.id, content: '带身份证' });
    const futureToday = await memoService.create({ title: '下午超市', scheduledAt: at(25, 15), timezone: 'Asia/Shanghai', content: '牛奶和鸡蛋' });
    await memoService.create({ title: '明天晨跑', scheduledAt: at(26, 7), timezone: 'Asia/Shanghai', categoryId: health.id });
    const noSchedule = await memoService.create({ title: '整理读书笔记', remarks: '有空再做' });
    const completed = await memoService.create({ title: '已买水果', scheduledAt: at(25, 12), timezone: 'Asia/Shanghai' });
    await memoService.complete(completed.id);

    const stats = await memoService.getStats(reference);
    expect(stats).toEqual({ allPending: 4, todayPending: 2, upcomingReminders: 0, overdue: 1, completed: 1, deleted: 0 });

    const ordered = await memoService.list();
    expect(ordered.map((item) => item.title)).toEqual(['上午体检', '下午超市', '明天晨跑', '整理读书笔记']);
    expect(ordered.find((item) => item.id === pastToday.id)?.categoryName).toBe('健康');

    expect((await memoService.list({ search: '牛奶' })).map((item) => item.title)).toEqual(['下午超市']);
    expect((await memoService.list({ search: '健康' })).map((item) => item.title)).toEqual(['上午体检', '明天晨跑']);
    expect((await memoService.list({ smartView: 'upcoming', referenceTime: reference })).map((item) => item.title)).toEqual([]);
    expect((await memoService.list({ smartView: 'overdue', referenceTime: reference })).map((item) => item.title)).toEqual(['上午体检']);
    expect((await memoService.list({ smartView: 'completed' })).map((item) => item.title)).toEqual(['已买水果']);
    const uncategorized = (await memoService.list({ categoryId: null })).map((item) => item.title);
    expect(uncategorized).toContain(noSchedule.title);
    expect(uncategorized).toContain(futureToday.title);
    expect(uncategorized).not.toContain(pastToday.title);

    const reopened = await memoService.reopen(completed.id);
    expect(reopened?.status).toBe('active');
    expect((await memoService.getStats(reference)).allPending).toBe(5);
  });

  it('validates edits and supports literal wildcard search', async () => {
    const memo = await memoService.create({ title: '完成 100% 任务', content: '原正文', remarks: '原备注' });
    await memoService.create({ title: '普通事项', content: '没有百分号' });

    const updated = await memoService.update(memo.id, { content: '新正文' });
    expect(updated?.title).toBe('完成 100% 任务');
    expect(updated?.remarks).toBe('原备注');
    expect((await memoService.list({ search: '%' })).map((item) => item.title)).toEqual(['完成 100% 任务']);

    await expect(memoService.update(memo.id, { title: '   ' })).rejects.toThrow('标题不能为空');
    await expect(memoService.create({ title: '错误分类', categoryId: 'missing' })).rejects.toThrow('分类不存在');
    expect(await memoService.complete(memo.id)).toMatchObject({ status: 'completed' });
  });
});
