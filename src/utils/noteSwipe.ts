export const NOTE_SWIPE_REVEAL_WIDTH = 82;
export const NOTE_SWIPE_OPEN_RATIO = 0.42;

/** 将卡片横向位移限制在关闭(0)与完全露出删除按钮(-width)之间。 */
export function noteSwipeOffset(startOffset: number, deltaX: number, width = NOTE_SWIPE_REVEAL_WIDTH): number {
  if (!Number.isFinite(startOffset) || !Number.isFinite(deltaX) || width <= 0) return 0;
  return Math.min(0, Math.max(-width, startOffset + deltaX));
}

/** 松手时超过露出宽度的阈值则保持打开，否则吸附回关闭。 */
export function shouldOpenNoteSwipe(offset: number, width = NOTE_SWIPE_REVEAL_WIDTH): boolean {
  return Number.isFinite(offset) && width > 0 && offset <= -width * NOTE_SWIPE_OPEN_RATIO;
}
