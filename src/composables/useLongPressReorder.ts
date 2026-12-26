import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

export function useLongPressReorder(
  containerRef: Ref<HTMLElement | null>,
  itemSelector: string,
  onReorder: (from: number, to: number) => void | Promise<void>,
  delay = 600,
) {
  const draggingIndex = ref<number | null>(null);
  const dropIndex = ref<number | null>(null);
  const dragOffsetY = ref(0);
  const suppressClick = ref(false);
  let timer: number | null = null;
  let startX = 0;
  let startY = 0;
  let pressedIndex: number | null = null;
  let capturedElement: HTMLElement | null = null;
  let capturedPointerId = -1;
  let dragBoxes: Array<{ index: number; centerY: number }> = [];

  function clearTimer() {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  function releaseCapture() {
    try { if (capturedPointerId >= 0) capturedElement?.releasePointerCapture?.(capturedPointerId); } catch { /* ignore */ }
    capturedPointerId = -1;
    capturedElement = null;
  }

  function suppressNextClick() {
    suppressClick.value = true;
    window.setTimeout(() => { suppressClick.value = false; }, 80);
  }

  function onPointerDown(event: PointerEvent, index: number) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const target = event.target as Element | null;
    if (target?.closest('button, input, textarea, select, [data-no-reorder]')) return;
    // Touch scrolling owns the card body. Reordering starts only from the explicit grip.
    if (event.pointerType !== 'mouse' && !target?.closest('[data-reorder-handle]')) return;
    clearTimer();
    pressedIndex = index;
    startX = event.clientX;
    startY = event.clientY;
    dragOffsetY.value = 0;
    // Capture immediately while the event is still active. Native events cannot be
    // stored in a timeout and have currentTarget read 600ms later.
    capturedElement = event.currentTarget as HTMLElement | null;
    capturedPointerId = event.pointerId;
    try { capturedElement?.setPointerCapture(capturedPointerId); } catch { /* ignore */ }
    timer = window.setTimeout(() => {
      if (pressedIndex === null) return;
      dragBoxes = Array.from(containerRef.value?.querySelectorAll<HTMLElement>(itemSelector) ?? []).map((element, index) => {
        const rect = element.getBoundingClientRect();
        return { index, centerY: rect.top + rect.height / 2 };
      });
      draggingIndex.value = pressedIndex;
      dropIndex.value = pressedIndex;
      suppressClick.value = true;
      navigator.vibrate?.(20);
    }, delay);
  }

  function onPointerMove(event: PointerEvent) {
    if (draggingIndex.value === null) {
      if (pressedIndex !== null && Math.hypot(event.clientX - startX, event.clientY - startY) > 8) {
        clearTimer();
        pressedIndex = null;
        releaseCapture();
        suppressNextClick();
      }
      return;
    }
    event.preventDefault();
    dragOffsetY.value = event.clientY - startY;
    if (!dragBoxes.length) return;
    let closest = draggingIndex.value;
    let bestDistance = Number.POSITIVE_INFINITY;
    dragBoxes.forEach((box) => {
      const distance = Math.abs(event.clientY - box.centerY);
      if (distance < bestDistance) {
        bestDistance = distance;
        closest = box.index;
      }
    });
    dropIndex.value = closest;
  }

  function finish(cancelled = false) {
    if (pressedIndex === null && draggingIndex.value === null) return;
    clearTimer();
    pressedIndex = null;
    const from = draggingIndex.value;
    const to = dropIndex.value;
    draggingIndex.value = null;
    dropIndex.value = null;
    dragOffsetY.value = 0;
    dragBoxes = [];
    releaseCapture();
    if (!cancelled && from !== null && to !== null && from !== to) {
      suppressNextClick();
      void onReorder(from, to);
    }
    if (suppressClick.value) {
      window.setTimeout(() => { suppressClick.value = false; }, 80);
    }
  }

  function onPointerUp() { finish(false); }
  function onPointerCancel() { finish(true); }

  function onClickCapture(event: MouseEvent) {
    if (suppressClick.value) {
      event.preventDefault();
      event.stopPropagation();
      suppressClick.value = false;
    }
  }

  onMounted(() => {
    // Moving outside the original card must keep the drag alive and still allow drop.
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
  });
  onBeforeUnmount(() => {
    clearTimer();
    releaseCapture();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
  });

  return { draggingIndex, dropIndex, dragOffsetY, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClickCapture };
}
