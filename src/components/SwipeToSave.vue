<script setup lang="ts">
import { ref } from 'vue';

const props = defineProps<{ disabled?: boolean; loading?: boolean; label?: string }>();
const emit = defineEmits<{ (event: 'save'): void }>();
const track = ref<HTMLElement | null>(null);
const knobX = ref(0);
const dragging = ref(false);
let startX = 0;
let startKnob = 0;
let pointerId = -1;

function maxOffset(): number {
  return Math.max(0, (track.value?.clientWidth ?? 280) - 58);
}

function onDown(event: PointerEvent) {
  if (props.disabled || props.loading) return;
  pointerId = event.pointerId;
  dragging.value = true;
  startX = event.clientX;
  startKnob = knobX.value;
  try { (event.currentTarget as HTMLElement).setPointerCapture(pointerId); } catch { /* ignore */ }
}

function onMove(event: PointerEvent) {
  if (!dragging.value) return;
  event.preventDefault();
  knobX.value = Math.min(maxOffset(), Math.max(0, startKnob + event.clientX - startX));
}

function finish(event: PointerEvent) {
  if (!dragging.value) return;
  dragging.value = false;
  try { (event.currentTarget as HTMLElement).releasePointerCapture(pointerId); } catch { /* ignore */ }
  if (knobX.value >= maxOffset() * 0.82) {
    knobX.value = maxOffset();
    emit('save');
    window.setTimeout(() => { knobX.value = 0; }, 450);
  } else {
    knobX.value = 0;
  }
  pointerId = -1;
}

function activate() {
  if (!props.disabled && !props.loading) emit('save');
}
</script>

<template>
  <div ref="track" class="swipe-save" :class="{ disabled: props.disabled || props.loading, dragging, loading: props.loading }">
    <div class="swipe-fill" :style="{ width: `${knobX + 52}px` }"></div>
    <span class="swipe-label">{{ props.loading ? '正在保存…' : (props.label || '滑动保存备忘录') }}</span>
    <button type="button" class="swipe-knob" :style="{ transform: `translateX(${knobX}px)` }" :disabled="props.disabled || props.loading" aria-label="滑动保存" @pointerdown="onDown" @pointermove="onMove" @pointerup="finish" @pointercancel="finish" @keydown.enter="activate" @keydown.space.prevent="activate">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12M13 7l5 5-5 5" /></svg>
    </button>
  </div>
</template>

<style scoped>
.swipe-save { position: relative; display: flex; align-items: center; justify-content: center; height: 58px; overflow: hidden; border: 1px solid var(--glass-border); border-radius: 29px; background: rgba(255,255,255,.48); box-shadow: inset 0 1px 3px rgba(40,60,100,.07); touch-action: none; user-select: none; }
.swipe-save.disabled { opacity: .55; }
.swipe-fill { position: absolute; left: 3px; top: 3px; bottom: 3px; min-width: 58px; border-radius: 27px; background: linear-gradient(90deg, rgba(79,140,255,.22), rgba(79,140,255,.42)); transition: width .18s ease; }
.swipe-save.dragging .swipe-fill { transition: none; }
.swipe-label { position: relative; z-index: 1; color: #3d537d; font-size: 15px; font-weight: 650; letter-spacing: .3px; pointer-events: none; }
.swipe-save.loading .swipe-label { color: #fff; text-shadow: 0 1px 2px rgba(40,60,110,.3); }
.swipe-knob { position: absolute; left: 3px; top: 3px; z-index: 2; display: grid; place-items: center; width: 52px; height: 52px; padding: 0; border: 0; border-radius: 50%; background: linear-gradient(145deg, #6fa0ff, #4778f2); color: #fff; box-shadow: 0 8px 20px rgba(68,108,230,.34); cursor: grab; transition: transform .2s ease; touch-action: none; }
.swipe-save.dragging .swipe-knob { transition: none; cursor: grabbing; }
.swipe-knob:disabled { cursor: not-allowed; }
.swipe-knob svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
</style>