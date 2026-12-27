import type { MemoListItem } from '@/services';

export type MemoSortField = 'priority' | 'due' | 'created' | 'title';
export type MemoSortDirection = 'asc' | 'desc';

export interface MemoSortState {
  field: MemoSortField | null;
  direction: MemoSortDirection;
}

export const DEFAULT_MEMO_SORT: MemoSortState = { field: null, direction: 'asc' };

const PRIORITY_RANK: Record<string, number> = { normal: 0, important: 1, urgent: 2 };

export function defaultDirectionFor(field: MemoSortField): MemoSortDirection {
  return field === 'created' ? 'desc' : 'asc';
}

/** 首次点选进入该字段的常用方向，再点反向，第三次恢复默认顺序。 */
export function nextMemoSort(current: MemoSortState, field: MemoSortField): MemoSortState {
  if (current.field !== field) return { field, direction: defaultDirectionFor(field) };
  if (current.direction === defaultDirectionFor(field)) return { field, direction: defaultDirectionFor(field) === 'asc' ? 'desc' : 'asc' };
  return { ...DEFAULT_MEMO_SORT };
}

function comparePinned(a: MemoListItem, b: MemoListItem): number {
  if (a.pinnedAt === null && b.pinnedAt === null) return 0;
  if (a.pinnedAt === null) return 1;
  if (b.pinnedAt === null) return -1;
  return b.pinnedAt - a.pinnedAt;
}

export function sortMemos(items: MemoListItem[], sort: MemoSortState): MemoListItem[] {
  if (!sort.field) return [...items];
  const direction = sort.direction === 'asc' ? 1 : -1;
  const indexed = items.map((item, index) => ({ item, index }));
  indexed.sort((left, right) => {
    const pinned = comparePinned(left.item, right.item);
    if (pinned !== 0) return pinned;
    let result = 0;
    if (sort.field === 'priority') {
      result = (PRIORITY_RANK[left.item.priority] ?? 0) - (PRIORITY_RANK[right.item.priority] ?? 0);
    } else if (sort.field === 'due') {
      if (left.item.scheduledAt === null && right.item.scheduledAt !== null) return 1;
      if (left.item.scheduledAt !== null && right.item.scheduledAt === null) return -1;
      if (left.item.scheduledAt !== null && right.item.scheduledAt !== null) result = left.item.scheduledAt - right.item.scheduledAt;
    } else if (sort.field === 'created') {
      result = left.item.createdAt - right.item.createdAt;
    } else {
      result = left.item.title.localeCompare(right.item.title, 'zh-CN', { numeric: true, sensitivity: 'base' });
    }
    if (result === 0) return left.index - right.index;
    return result * direction;
  });
  return indexed.map(({ item }) => item);
}
