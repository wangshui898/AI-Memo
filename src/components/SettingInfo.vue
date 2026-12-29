<script setup lang="ts">
import { onBeforeUnmount, ref, useId } from 'vue';
import { setBackHandler } from '@/utils/backHandler';

const props = withDefaults(defineProps<{ text: string; label?: string }>(), { label: '查看说明' });
const tipId = useId();
const buttonRef = ref<HTMLButtonElement | null>(null);
const open = ref(false);
const popStyle = ref<Record<string, string>>({});
let disposeBack: (() => void) | null = null;

function detach(): void {
  window.removeEventListener('resize', close);
  window.removeEventListener('scroll', onViewportScroll, true);
  disposeBack?.();
  disposeBack = null;
}

function onViewportScroll(event: Event): void {
  if (event.target instanceof Element && event.target.closest('.setting-info-popover')) return;
  close();
}

function close(): void {
  if (!open.value) return;
  open.value = false;
  detach();
}

function toggle(): void {
  if (open.value) { close(); return; }
  const rect = buttonRef.value?.getBoundingClientRect();
  if (!rect) return;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = Math.min(276, viewportWidth - 24);
  const left = Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), viewportWidth - width - 12);
  popStyle.value = {
    top: `${Math.round(rect.bottom + 7)}px`,
    left: `${Math.round(left)}px`,
    width: `${Math.round(width)}px`,
    maxHeight: `${Math.round(Math.min(240, Math.max(110, viewportHeight - rect.bottom - 20)))}px`,
  };
  open.value = true;
  window.addEventListener('resize', close, { passive: true });
  window.addEventListener('scroll', onViewportScroll, true);
  disposeBack = setBackHandler(() => { close(); return true; });
}

onBeforeUnmount(() => {
  open.value = false;
  detach();
});
</script>

<template>
  <span class="setting-info-anchor">
    <button ref="buttonRef" type="button" class="setting-info-button" :class="{ open }" :aria-label="props.label" :aria-expanded="open" :aria-controls="tipId" :title="props.label" @click.stop="toggle">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.2" /><path d="M12 10.7v5M12 7.7h.01" /></svg>
    </button>
    <Teleport to="body">
      <Transition name="setting-info-pop">
        <div v-if="open">
          <div class="setting-info-dismiss" aria-hidden="true" @pointerdown.stop @click.stop="close"></div>
          <div :id="tipId" class="setting-info-popover" role="tooltip" :style="popStyle" @click.stop>{{ props.text }}</div>
        </div>
      </Transition>
    </Teleport>
  </span>
</template>

<style scoped>
.setting-info-anchor { display: inline-flex; flex: none; align-items: center; vertical-align: middle; }
.setting-info-button { display: grid; place-items: center; width: 21px; height: 21px; padding: 0; border: 1px solid rgba(100, 116, 139, .2); border-radius: 50%; background: rgba(255, 255, 255, .46); color: var(--color-muted); cursor: pointer; transition: transform .15s ease, color .15s ease, background .15s ease, border-color .15s ease; }
.setting-info-button svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.setting-info-button:active { transform: scale(.9); }
.setting-info-button.open { border-color: rgba(79, 140, 255, .32); background: rgba(79, 140, 255, .13); color: var(--accent); }
.setting-info-dismiss { position: fixed; inset: 0; z-index: 80; background: transparent; touch-action: none; }
.setting-info-popover { position: fixed; z-index: 81; overflow-y: auto; padding: 10px 12px; border: 1px solid rgba(255, 255, 255, .82); border-radius: 14px; background: linear-gradient(145deg, rgba(238, 244, 255, .985) 0%, rgba(246, 242, 255, .985) 52%, rgba(234, 248, 247, .985) 100%); box-shadow: 0 14px 34px rgba(30, 45, 82, .22); color: var(--color-ink); font-size: calc(11px * var(--font-scale-caption)); font-weight: 500; line-height: 1.62; white-space: pre-line; overflow-wrap: anywhere; }
.setting-info-pop-enter-active, .setting-info-pop-leave-active { transition: opacity .14s ease, transform .16s ease; }
.setting-info-pop-enter-from, .setting-info-pop-leave-to { opacity: 0; transform: translateY(-4px) scale(.975); }
[data-theme="dark"] .setting-info-button { border-color: rgba(255, 255, 255, .13); background: rgba(255, 255, 255, .07); }
[data-theme="dark"] .setting-info-button.open { border-color: rgba(127, 166, 255, .3); background: rgba(79, 140, 255, .16); color: #a9c8ff; }
[data-theme="dark"] .setting-info-popover { border-color: rgba(255, 255, 255, .14); background: linear-gradient(145deg, rgba(15, 23, 42, .985) 0%, rgba(21, 28, 50, .985) 52%, rgba(17, 33, 36, .985) 100%); box-shadow: 0 14px 34px rgba(0, 0, 0, .44); color: #edf2f7; }
@media (prefers-reduced-motion: reduce) { .setting-info-button, .setting-info-pop-enter-active, .setting-info-pop-leave-active { transition: none; } }
</style>
