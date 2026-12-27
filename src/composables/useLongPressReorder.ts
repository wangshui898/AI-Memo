import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

export interface ReorderBox {
  index: number;
  top: number;
  height: number;
  centerY: number;
}

export interface LongPressReorderOptions {
  /** 卡片主体按住多久进入“可拖动”状态；四点手柄不受此延迟限制。 */
  delay?: number;
  /** 便签主体从按下开始按住多久复制；期间拖动或滚动会取消复制。 */
  copyDelay?: number;
  onLongPressCopy?: (index: number) => void;
}

/** 计算拖动预览时其他卡片应平移的距离，供纯函数测试和换位动画共用。 */
export function reorderPreviewOffsets(boxes: ReorderBox[], from: number, to: number): Record<number, number> {
  if (boxes.length < 2 || from === to || !boxes[from] || !boxes[to]) return {};
  const sorted = [...boxes].sort((a, b) => a.index - b.index);
  const gap = sorted.length > 1 ? Math.max(0, sorted[1]!.top - (sorted[0]!.top + sorted[0]!.height)) : 0;
  const order = sorted.map((box) => box.index);
  order.splice(order.indexOf(from), 1);
  order.splice(Math.max(0, Math.min(to, order.length)), 0, from);
  const byIndex = new Map(sorted.map((box) => [box.index, box]));
  let cursor = sorted[0]!.top;
  const targetTop = new Map<number, number>();
  for (const index of order) {
    targetTop.set(index, cursor);
    cursor += (byIndex.get(index)?.height ?? 0) + gap;
  }
  const offsets: Record<number, number> = {};
  for (const box of sorted) {
    if (box.index === from) continue;
    const target = targetTop.get(box.index);
    if (target === undefined) continue;
    const delta = Math.round(target - box.top);
    if (Math.abs(delta) >= 1) offsets[box.index] = delta;
  }
  return offsets;
}

export function useLongPressReorder(
  containerRef: Ref<HTMLElement | null>,
  itemSelector: string,
  onReorder: (from: number, to: number) => void | Promise<void>,
  options: LongPressReorderOptions = {},
) {
  const delay = options.delay ?? 600;
  const copyDelay = options.copyDelay ?? 2000;
  const draggingIndex = ref<number | null>(null);
  const armedIndex = ref<number | null>(null);
  const dropIndex = ref<number | null>(null);
  const dragOffsetY = ref(0);
  const itemOffsets = ref<Record<number, number>>({});
  const suppressClick = ref(false);

  let holdTimer: number | null = null;
  let copyTimer: number | null = null;
  let suppressTimer: number | null = null;
  let pressedIndex: number | null = null;
  let startX = 0;
  let startY = 0;
  let pointerId = -1;
  let touchIdentifier: number | null = null;
  let capturedElement: HTMLElement | null = null;
  let dragBoxes: ReorderBox[] = [];
  let finalizing = false;
  let copyTriggered = false;

  function clearHoldTimer() {
    if (holdTimer !== null) { window.clearTimeout(holdTimer); holdTimer = null; }
  }

  function clearCopyTimer() {
    if (copyTimer !== null) { window.clearTimeout(copyTimer); copyTimer = null; }
  }

  function clearTimers() {
    clearHoldTimer();
    clearCopyTimer();
  }

  function releaseCapture() {
    try { if (pointerId >= 0) capturedElement?.releasePointerCapture?.(pointerId); } catch { /* ignore */ }
    capturedElement = null;
    pointerId = -1;
    touchIdentifier = null;
  }

  function suppressNextClick() {
    suppressClick.value = true;
    if (suppressTimer !== null) window.clearTimeout(suppressTimer);
    suppressTimer = window.setTimeout(() => { suppressClick.value = false; suppressTimer = null; }, 120);
  }

  function lockClickUntilRelease() {
    if (suppressTimer !== null) { window.clearTimeout(suppressTimer); suppressTimer = null; }
    suppressClick.value = true;
  }

  function collectBoxes(): ReorderBox[] {
    return Array.from(containerRef.value?.querySelectorAll<HTMLElement>(itemSelector) ?? []).map((element, index) => {
      const rect = element.getBoundingClientRect();
      return { index, top: rect.top, height: rect.height, centerY: rect.top + rect.height / 2 };
    });
  }

  function resetVisuals() {
    draggingIndex.value = null;
    armedIndex.value = null;
    dropIndex.value = null;
    dragOffsetY.value = 0;
    itemOffsets.value = {};
    dragBoxes = [];
  }

  function armFromCard(index: number) {
    if (pressedIndex !== index) return;
    dragBoxes = collectBoxes();
    armedIndex.value = index;
    lockClickUntilRelease();
    // 长按已成立：立即捕获当前指针，避免滚动容器接管后续移动。
    try { capturedElement?.setPointerCapture?.(pointerId); } catch { /* ignore */ }
    navigator.vibrate?.(15);
  }

  function updatePreview(from: number, to: number) {
    itemOffsets.value = reorderPreviewOffsets(dragBoxes, from, to);
  }

  function nearestIndex(clientY: number, fallback: number): number {
    if (!dragBoxes.length) return fallback;
    let closest = fallback;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const box of dragBoxes) {
      const distance = Math.abs(clientY - box.centerY);
      if (distance < bestDistance) {
        bestDistance = distance;
        closest = box.index;
      }
    }
    return closest;
  }

  function onPointerDown(event: PointerEvent, index: number) {
    if (finalizing || (event.button !== 0 && event.pointerType === 'mouse')) return;
    const target = event.target as Element | null;
    if (target?.closest('button, input, textarea, select, [data-no-reorder]')) return;
    const handle = target?.closest('[data-reorder-handle]');
    clearTimers();
    pressedIndex = index;
    startX = event.clientX;
    startY = event.clientY;
    dragOffsetY.value = 0;
    pointerId = event.pointerId;
    capturedElement = event.currentTarget as HTMLElement | null;

    if (handle) {
      // 四个点的手柄无需等待：按下即进入拖动态。
      event.preventDefault();
      dragBoxes = collectBoxes();
      draggingIndex.value = index;
      dropIndex.value = index;
      lockClickUntilRelease();
      try { capturedElement?.setPointerCapture?.(pointerId); } catch { /* ignore */ }
      navigator.vibrate?.(18);
      return;
    }

    if (options.onLongPressCopy) {
      copyTimer = window.setTimeout(() => {
        if (pressedIndex !== index || armedIndex.value !== index || draggingIndex.value !== null) return;
        clearTimers();
        pressedIndex = null;
        armedIndex.value = null;
        dragBoxes = [];
        releaseCapture();
        copyTriggered = true;
        lockClickUntilRelease();
        options.onLongPressCopy?.(index);
      }, copyDelay);
    }
    holdTimer = window.setTimeout(() => {
      holdTimer = null;
      armFromCard(index);
    }, delay);
  }

  function moveGesture(clientX: number, clientY: number, prevent: () => void) {
    const distance = Math.hypot(clientX - startX, clientY - startY);
    if (draggingIndex.value !== null) {
      prevent();
      dragOffsetY.value = clientY - startY;
      const from = draggingIndex.value;
      const closest = nearestIndex(clientY, from);
      dropIndex.value = closest;
      updatePreview(from, closest);
      return;
    }
    if (armedIndex.value !== null) {
      if (distance <= 4) return;
      prevent();
      clearCopyTimer();
      lockClickUntilRelease();
      draggingIndex.value = armedIndex.value;
      dropIndex.value = armedIndex.value;
      dragOffsetY.value = clientY - startY;
      armedIndex.value = null;
      navigator.vibrate?.(12);
      return;
    }
    if (pressedIndex !== null && distance > 8) {
      clearTimers();
      pressedIndex = null;
      releaseCapture();
    }
  }

  function onPointerMove(event: PointerEvent) {
    if (finalizing || (pointerId >= 0 && event.pointerId !== pointerId)) return;
    moveGesture(event.clientX, event.clientY, () => event.preventDefault());
  }

  function activeTouch(event: TouchEvent): Touch | null {
    if (touchIdentifier !== null) {
      for (const touch of Array.from(event.touches)) {
        if (touch.identifier === touchIdentifier) return touch;
      }
    }
    return event.touches[0] ?? null;
  }

  function onTouchStart(event: TouchEvent) {
    if (touchIdentifier === null) touchIdentifier = event.changedTouches[0]?.identifier ?? null;
  }

  function onTouchMove(event: TouchEvent) {
    if (finalizing || (pressedIndex === null && armedIndex.value === null && draggingIndex.value === null)) return;
    const touch = activeTouch(event);
    if (!touch) return;
    moveGesture(touch.clientX, touch.clientY, () => event.preventDefault());
  }

  function onTouchEnd(event: TouchEvent) {
    const ended = Array.from(event.changedTouches).some((touch) => touch.identifier === touchIdentifier);
    if (ended) touchIdentifier = null;
    if (ended && (pressedIndex !== null || armedIndex.value !== null || draggingIndex.value !== null)) finish(event.type === 'touchcancel');
  }

  function finish(cancelled = false) {
    if (finalizing) return;
    clearTimers();
    const wasPending = pressedIndex !== null || armedIndex.value !== null || draggingIndex.value !== null;
    pressedIndex = null;
    releaseCapture();
    if (!wasPending) {
      if (copyTriggered) {
        copyTriggered = false;
        suppressNextClick();
      }
      return;
    }
    const from = draggingIndex.value;
    const to = dropIndex.value;
    if (cancelled || from === null || to === null || from === to) {
      resetVisuals();
      if (suppressClick.value) {
        window.setTimeout(() => { suppressClick.value = false; }, 80);
      }
      return;
    }
    finalizing = true;
    resetVisuals();
    lockClickUntilRelease();
    void Promise.resolve()
      .then(() => onReorder(from, to))
      .catch(() => undefined)
      .finally(() => {
        finalizing = false;
        suppressNextClick();
      });
  }

  function onPointerUp() { finish(false); }
  function onPointerCancel() { finish(true); }

  function onClickCapture(event: MouseEvent) {
    if (!suppressClick.value) return;
    event.preventDefault();
    event.stopPropagation();
  }

  onMounted(() => {
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
  });
  onBeforeUnmount(() => {
    clearTimers();
    if (suppressTimer !== null) window.clearTimeout(suppressTimer);
    releaseCapture();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    window.removeEventListener('touchstart', onTouchStart);
    window.removeEventListener('touchmove', onTouchMove);
    window.removeEventListener('touchend', onTouchEnd);
    window.removeEventListener('touchcancel', onTouchEnd);
  });

  return { draggingIndex, armedIndex, dropIndex, dragOffsetY, itemOffsets, onPointerDown, onClickCapture };
}
