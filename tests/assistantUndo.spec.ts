import { describe, expect, it } from 'vitest';
import type { AssistantActionCard } from '@/types/assistantCards';
import { ASSISTANT_UNDO_VISIBLE_MS, isAssistantUndoVisible } from '@/utils/assistantUndo';

function updateCard(patch: Partial<AssistantActionCard> = {}): AssistantActionCard {
  return {
    version: 1,
    action: 'update',
    occurredAt: 10_000,
    operationId: 'operation-1',
    feedback: 'pending',
    items: [{ targetType: 'memo', title: '项目评审' }],
    ...patch,
  };
}

describe('assistant update undo window', () => {
  it('shows undo for exactly five seconds after the update succeeds', () => {
    const card = updateCard();
    expect(ASSISTANT_UNDO_VISIBLE_MS).toBe(5_000);
    expect(isAssistantUndoVisible(card, 10_000)).toBe(true);
    expect(isAssistantUndoVisible(card, 10_000 + ASSISTANT_UNDO_VISIBLE_MS - 1)).toBe(true);
    expect(isAssistantUndoVisible(card, 10_000 + ASSISTANT_UNDO_VISIBLE_MS)).toBe(false);
  });

  it('hides undo for streaming, reverted, non-update and already expired cards', () => {
    expect(isAssistantUndoVisible(updateCard(), 10_001, true)).toBe(false);
    expect(isAssistantUndoVisible(updateCard({ feedback: 'reverted' }), 10_001)).toBe(false);
    expect(isAssistantUndoVisible(updateCard({ action: 'create' }), 10_001)).toBe(false);
    expect(isAssistantUndoVisible(updateCard({ occurredAt: 1 }), 20_000)).toBe(false);
  });
});
