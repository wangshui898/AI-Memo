import { describe, expect, it } from 'vitest';
import type { MemoListItem } from '@/services';
import { DEFAULT_MEMO_SORT, nextMemoSort, sortMemos } from '@/utils/memoSort';

function memo(id: string, patch: Partial<MemoListItem>): MemoListItem {
  return {
    id, title: id, content: '', remarks: '', categoryId: null, scheduledAt: null, timezone: null,
    remindBeforeMinutes: 0, remindAfterMinutes: 0, priority: 'normal', status: 'active', source: 'manual',
    createdAt: 1, updatedAt: 1, completedAt: null, pinnedAt: null, deletedAt: null,
    assistantOperationId: null, categoryName: null, categoryIcon: null, categoryColor: null,
    reminderStatus: null, reminderAt: null, reminderRepeatRule: null, ...patch,
  };
}

describe('memo list sorting', () => {
  const items = [
    memo('普通', { priority: 'normal', scheduledAt: 300, createdAt: 30, title: 'B任务' }),
    memo('紧急', { priority: 'urgent', scheduledAt: 100, createdAt: 10, title: 'A任务' }),
    memo('重要置顶', { priority: 'important', scheduledAt: null, createdAt: 20, title: 'C任务', pinnedAt: 99 }),
    memo('重要', { priority: 'important', scheduledAt: 200, createdAt: 20, title: 'A任务' }),
  ];

  it('cycles priority high-to-low, low-to-high and back to default', () => {
    const highToLow = nextMemoSort(DEFAULT_MEMO_SORT, 'priority');
    expect(highToLow).toEqual({ field: 'priority', direction: 'desc' });
    expect(sortMemos(items, highToLow).map((item) => item.id)).toEqual(['重要置顶', '紧急', '重要', '普通']);
    const lowToHigh = nextMemoSort(highToLow, 'priority');
    expect(lowToHigh).toEqual({ field: 'priority', direction: 'asc' });
    expect(sortMemos(items, lowToHigh).map((item) => item.id)).toEqual(['重要置顶', '普通', '重要', '紧急']);
    expect(nextMemoSort(lowToHigh, 'priority')).toEqual(DEFAULT_MEMO_SORT);
  });

  it('sorts due time in both directions while keeping missing due dates last', () => {
    const near = { field: 'due' as const, direction: 'asc' as const };
    expect(sortMemos(items, near).map((item) => item.id)).toEqual(['重要置顶', '紧急', '重要', '普通']);
    expect(sortMemos(items, { field: 'due', direction: 'desc' }).map((item) => item.id)).toEqual(['重要置顶', '普通', '重要', '紧急']);
  });

  it('keeps original relative order for equal values and only exposes priority/due fields', () => {
    const tied = [memo('第一条', { scheduledAt: 100 }), memo('第二条', { scheduledAt: 100 })];
    expect(sortMemos(tied, { field: 'due', direction: 'asc' }).map((item) => item.id)).toEqual(['第一条', '第二条']);
    expect(sortMemos(tied, { field: 'due', direction: 'desc' }).map((item) => item.id)).toEqual(['第一条', '第二条']);
    expect(nextMemoSort(DEFAULT_MEMO_SORT, 'due')).toEqual({ field: 'due', direction: 'asc' });
  });
});
