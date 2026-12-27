import { describe, expect, it } from 'vitest';
import { reorderPreviewOffsets, type ReorderBox } from '@/composables/useLongPressReorder';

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
