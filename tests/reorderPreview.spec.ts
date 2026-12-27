import { describe, expect, it } from 'vitest';
import { reorderPreviewOffsets, type ReorderBox } from '@/composables/useLongPressReorder';
import { NOTE_SWIPE_REVEAL_WIDTH, noteSwipeOffset, shouldOpenNoteSwipe } from '@/utils/noteSwipe';

const boxes: ReorderBox[] = [
  { index: 0, top: 0, height: 60, centerY: 30 },
  { index: 1, top: 70, height: 80, centerY: 110 },
  { index: 2, top: 160, height: 50, centerY: 185 },
  { index: 3, top: 220, height: 60, centerY: 250 },
];

describe('live drag reorder preview', () => {
  it('moves following cards up while dragging a card downward', () => {
    expect(reorderPreviewOffsets(boxes, 0, 2)).toEqual({ 1: -70, 2: -70 });
  });

  it('moves preceding cards down while dragging a taller card upward', () => {
    expect(reorderPreviewOffsets(boxes, 3, 0)).toEqual({ 0: 70, 1: 70, 2: 70 });
  });

  it('keeps cards in place before the target changes', () => {
    expect(reorderPreviewOffsets(boxes, 1, 1)).toEqual({});
    expect(reorderPreviewOffsets([], 0, 1)).toEqual({});
  });
});

describe('note swipe reveal thresholds', () => {
  it('clamps horizontal travel between closed and fully revealed, then settles by distance', () => {
    expect(noteSwipeOffset(0, 30)).toBe(0);
    expect(noteSwipeOffset(0, -40)).toBe(-40);
    expect(noteSwipeOffset(0, -200)).toBe(-NOTE_SWIPE_REVEAL_WIDTH);
    expect(noteSwipeOffset(-NOTE_SWIPE_REVEAL_WIDTH, 35)).toBe(-47);
    expect(shouldOpenNoteSwipe(-30)).toBe(false);
    expect(shouldOpenNoteSwipe(-40)).toBe(true);
    expect(shouldOpenNoteSwipe(-NOTE_SWIPE_REVEAL_WIDTH)).toBe(true);
    expect(noteSwipeOffset(0, Number.NaN)).toBe(0);
  });
});
