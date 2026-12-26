export interface VoiceBubblePosition {
  x: number;
  y: number;
}

export interface VoiceBubbleViewport {
  width: number;
  height: number;
  insetTop?: number;
  insetRight?: number;
  insetBottom?: number;
  insetLeft?: number;
}

export interface VoiceBubbleSize {
  width: number;
  height: number;
}

/**
 * 以气泡中心点计算可移动范围。范围来自实际渲染尺寸和可视视口，
 * 因而横竖屏、软键盘和不同字号都不会把气泡卡在半路。
 */
export function clampBubblePosition(
  position: VoiceBubblePosition,
  viewport: VoiceBubbleViewport,
  bubble: VoiceBubbleSize,
  gap = 8,
): VoiceBubblePosition {
  const halfWidth = Math.max(0, bubble.width) / 2;
  const halfHeight = Math.max(0, bubble.height) / 2;
  const left = gap + Math.max(0, viewport.insetLeft ?? 0);
  const right = gap + Math.max(0, viewport.insetRight ?? 0);
  const top = gap + Math.max(0, viewport.insetTop ?? 0);
  const bottom = gap + Math.max(0, viewport.insetBottom ?? 0);
  const minX = left + halfWidth;
  const maxX = viewport.width - right - halfWidth;
  const minY = top + halfHeight;
  const maxY = viewport.height - bottom - halfHeight;
  return {
    x: minX > maxX ? viewport.width / 2 : Math.min(maxX, Math.max(minX, position.x)),
    y: minY > maxY ? viewport.height / 2 : Math.min(maxY, Math.max(minY, position.y)),
  };
}
