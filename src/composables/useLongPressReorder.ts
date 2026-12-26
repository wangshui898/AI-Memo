import { onBeforeUnmount, ref, type Ref } from 'vue';

export function useLongPressReorder(
  containerRef: Ref<HTMLElement | null>,
  itemSelector: string,
  onReorder: (from: number, to: number) => void | Promise<void>,
  delay = 600,
) {
  const draggingIndex = ref<number | null>(null);
  const dropIndex = ref<number | null>(null);
  const suppressClick = ref(false);
  let timer: number | null = null;
  let startX = 0;
  let startY = 0;
  let pressedIndex: number | null = null;
  let capturedElement: HTMLElement | null = null;
  let capturedPointerId = -1;

  function clearTimer() {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  function onPointerDown(event: PointerEvent, index: number) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const target = event.target as Element | null;
    if (target?.closest('button, a button, input, textarea, select')) return;
    // Touch scrolling owns gestures on the card body. Reordering starts only from the explicit grip.
    if (event.pointerType !== 'mouse' && !target?.closest('[data-reorder-handle]')) return;
    clearTimer();
    pressedIndex = index;
    startX = event.clientX;
    startY = event.clientY;
    timer = window.setTimeout(() => {
      if (pressedIndex === null) return;
      draggingIndex.value = pressedIndex;
      dropIndex.value = pressedIndex;
      suppressClick.value = true;
      capturedElement = event.currentTarget as HTMLElement | null;
      capturedPointerId = event.pointerId;
      try { capturedElement?.setPointerCapture(capturedPointerId); } catch { /* ignore */ }
      navigator.vibrate?.(20);
    }, delay);
  }

  function onPointerMove(event: PointerEvent) {
    if (draggingIndex.value === null) {
      if (pressedIndex !== null && Math.hypot(event.clientX - startX, event.clientY - startY) > 8) clearTimer();
      return;
    }
    event.preventDefault();
    const items = Array.from(containerRef.value?.querySelectorAll<HTMLElement>(itemSelector) ?? []);
    if (!items.length) return;
    let closest = draggingIndex.value;
    let bestDistance = Number.POSITIVE_INFINITY;
    items.forEach((element, index) => {
      const rect = element.getBoundingClientRect();
      const distance = Math.abs(event.clientY - (rect.top + rect.height / 2));
      if (distance < bestDistance) {
        bestDistance = distance;
        closest = index;
      }
    });
    dropIndex.value = closest;
  }

  function finish(cancelled = false) {
    clearTimer();
    pressedIndex = null;
    const from = draggingIndex.value;
    const to = dropIndex.value;
    draggingIndex.value = null;
    dropIndex.value = null;
    try { if (capturedPointerId >= 0) capturedElement?.releasePointerCapture?.(capturedPointerId); } catch { /* ignore */ }
    capturedPointerId = -1;
    capturedElement = null;
    if (!cancelled && from !== null && to !== null && from !== to) {
      void onReorder(from, to);
    }
    if (suppressClick.value) {
      window.setTimeout(() => { suppressClick.value = false; }, 60);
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

  onBeforeUnmount(clearTimer);

  return { draggingIndex, dropIndex, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClickCapture };
}
