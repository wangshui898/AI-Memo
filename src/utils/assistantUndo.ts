import type { AssistantActionCard } from '@/types/assistantCards';

export const ASSISTANT_UNDO_VISIBLE_MS = 5_000;

/** 修改成功后只在短暂窗口内展示“撤回本次修改”；历史会话重开也会按原操作时间自动过期。 */
export function isAssistantUndoVisible(card: AssistantActionCard | undefined, now = Date.now(), streaming = false): boolean {
  if (streaming || !card || card.action !== 'update' || card.feedback !== 'pending') return false;
  return Number.isFinite(card.occurredAt) && now < card.occurredAt + ASSISTANT_UNDO_VISIBLE_MS;
}
