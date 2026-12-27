import { onBeforeUnmount, onMounted, ref } from 'vue';

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number']);

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA') return true;
  if (target.tagName !== 'INPUT') return false;
  const type = (target as HTMLInputElement).type.toLowerCase();
  return TEXT_INPUT_TYPES.has(type);
}

function viewportHeight(): number {
  return window.visualViewport?.height ?? window.innerHeight;
}

/** 全局文字输入时隐藏底部导航；实体/虚拟键盘收起后即使输入框仍聚焦也恢复。 */
export function useKeyboardVisibility() {
  const keyboardVisible = ref(false);
  let baseHeight = viewportHeight();
  let focused = false;
  let sawViewportShrink = false;

  function setKeyboardVisible(value: boolean) {
    keyboardVisible.value = value;
    document.documentElement.classList.toggle('keyboard-open', value);
  }

  function syncViewport() {
    const current = viewportHeight();
    if (!focused) {
      baseHeight = Math.max(baseHeight, current);
      setKeyboardVisible(false);
      return;
    }
    if (current < baseHeight - 120) {
      sawViewportShrink = true;
      setKeyboardVisible(true);
    } else if (sawViewportShrink && current >= baseHeight - 48) {
      sawViewportShrink = false;
      setKeyboardVisible(false);
    }
  }

  function onFocusIn(event: FocusEvent) {
    if (!isTextEntry(event.target)) return;
    focused = true;
    sawViewportShrink = false;
    // Android WebView 部分机型在输入法动画结束前不更新 visualViewport，先即时收起导航。
    if (window.matchMedia?.('(pointer: coarse)').matches) setKeyboardVisible(true);
  }

  function onFocusOut(event: FocusEvent) {
    const next = event.relatedTarget;
    if (isTextEntry(next)) return;
    focused = false;
    sawViewportShrink = false;
    setKeyboardVisible(false);
    baseHeight = viewportHeight();
  }

  function onResize() { syncViewport(); }

  onMounted(() => {
    baseHeight = viewportHeight();
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
  });

  onBeforeUnmount(() => {
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('focusout', onFocusOut);
    window.removeEventListener('resize', onResize);
    window.visualViewport?.removeEventListener('resize', onResize);
    document.documentElement.classList.remove('keyboard-open');
  });

  return { keyboardVisible };
}
