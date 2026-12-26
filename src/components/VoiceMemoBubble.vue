<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { audioRecorderBridge } from '@/native/audioRecorderBridge';
import { getServiceRegistry } from '@/services/runtime';
import { clampBubblePosition, type VoiceBubbleViewport } from '@/utils/voiceBubble';

const props = defineProps<{ processing?: boolean }>();
const emit = defineEmits<{ (event: 'result', text: string): void; (event: 'error', message: string): void }>();

const STORAGE_KEY = 'aimemo.voiceBubble.position.v1';
const DRAG_THRESHOLD = 6;
const position = reactive({ x: 0, y: 0 });
const wrapRef = ref<HTMLElement | null>(null);
const dragging = ref(false);
const pressing = ref(false);
const voicePhase = ref<'idle' | 'starting' | 'recording' | 'transcribing'>('idle');
let autoStopTimer: ReturnType<typeof setTimeout> | null = null;
let disposed = false;
let pointerId = -1;
let startPointerX = 0;
let startPointerY = 0;
let startPosX = 0;
let startPosY = 0;
let moved = false;

const bubbleLabel = computed(() => {
  if (props.processing) return 'AI 整理中…';
  if (dragging.value) return '移动气泡';
  if (voicePhase.value === 'starting') return '正在准备录音…';
  if (voicePhase.value === 'recording') return '正在录音 · 点按结束';
  if (voicePhase.value === 'transcribing') return '正在识别…';
  return pressing.value ? '松手点按说话' : '点按说话 · 拖动移动';
});

function pixelInset(variable: string): number {
  const style = getComputedStyle(document.documentElement);
  const value = Number.parseFloat(style.getPropertyValue(variable));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function currentViewport(): VoiceBubbleViewport {
  return {
    width: window.visualViewport?.width ?? window.innerWidth,
    height: window.visualViewport?.height ?? window.innerHeight,
    insetTop: pixelInset('--safe-top'),
    insetRight: pixelInset('--safe-right'),
    insetBottom: pixelInset('--safe-bottom'),
    insetLeft: pixelInset('--safe-left'),
  };
}

function constrain(x: number, y: number) {
  const rect = wrapRef.value?.getBoundingClientRect();
  return clampBubblePosition({ x, y }, currentViewport(), {
    width: rect?.width || 76,
    height: rect?.height || 86,
  });
}

function restorePosition() {
  let saved: { x?: number; y?: number } | null = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { saved = null; }
  const viewport = currentViewport();
  const next = saved && typeof saved.x === 'number' && typeof saved.y === 'number'
    ? { x: saved.x, y: saved.y }
    : { x: viewport.width - 56, y: viewport.height - 220 };
  Object.assign(position, constrain(next.x, next.y));
}

function savePosition() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(position)); } catch { /* ignore */ }
}

async function startVoice() {
  if (voicePhase.value !== 'idle' || props.processing) return;
  voicePhase.value = 'starting';
  try {
    const availability = await getServiceRegistry().speechInput.availability();
    if (!availability.available) throw new Error(availability.reason || '语音识别服务暂不可用。');
    await audioRecorderBridge.start({ maxDurationSeconds: availability.maxDurationSeconds });
    if (disposed) {
      await audioRecorderBridge.stop().catch(() => undefined);
      return;
    }
    voicePhase.value = 'recording';
    autoStopTimer = setTimeout(() => {
      autoStopTimer = null;
      if (voicePhase.value === 'recording') void stopVoice();
    }, availability.maxDurationSeconds * 1000 + 350);
  } catch (cause) {
    voicePhase.value = 'idle';
    emit('error', cause instanceof Error ? cause.message : '语音识别失败。');
  }
}

async function stopVoice() {
  if (voicePhase.value !== 'recording') return;
  if (autoStopTimer !== null) {
    clearTimeout(autoStopTimer);
    autoStopTimer = null;
  }
  voicePhase.value = 'transcribing';
  try {
    const recording = await audioRecorderBridge.stop();
    const text = await getServiceRegistry().speechInput.transcribe(recording);
    const clean = text.trim();
    if (!clean) throw new Error('没有识别到说话内容，请再试一次。');
    if (!disposed) emit('result', clean);
  } catch (cause) {
    if (!disposed) emit('error', cause instanceof Error ? cause.message : '语音识别失败。');
  } finally {
    voicePhase.value = 'idle';
  }
}

function toggleVoice() {
  if (props.processing) return;
  if (voicePhase.value === 'recording') void stopVoice();
  else if (voicePhase.value === 'idle') void startVoice();
}

function onPointerDown(event: PointerEvent) {
  if (pointerId !== -1) return;
  pointerId = event.pointerId;
  moved = false;
  dragging.value = false;
  pressing.value = true;
  startPointerX = event.clientX;
  startPointerY = event.clientY;
  startPosX = position.x;
  startPosY = position.y;
  try { (event.currentTarget as HTMLElement).setPointerCapture(pointerId); } catch { /* ignore */ }
}

function onPointerMove(event: PointerEvent) {
  if (pointerId !== event.pointerId) return;
  const dx = event.clientX - startPointerX;
  const dy = event.clientY - startPointerY;
  if (!moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
    moved = true;
    dragging.value = true;
  }
  if (dragging.value) {
    event.preventDefault();
    Object.assign(position, constrain(startPosX + dx, startPosY + dy));
  }
}

function finishPointer(event: PointerEvent, cancelled: boolean) {
  if (pointerId !== event.pointerId) return;
  const wasTap = !moved && !cancelled;
  if (dragging.value) savePosition();
  dragging.value = false;
  pressing.value = false;
  try { (event.currentTarget as HTMLElement).releasePointerCapture(pointerId); } catch { /* ignore */ }
  pointerId = -1;
  moved = false;
  if (wasTap) toggleVoice();
}

function onPointerUp(event: PointerEvent) { finishPointer(event, false); }
function onPointerCancel(event: PointerEvent) { finishPointer(event, true); }
function onLostPointerCapture(event: PointerEvent) {
  if (pointerId !== event.pointerId) return;
  if (dragging.value) savePosition();
  dragging.value = false;
  pressing.value = false;
  pointerId = -1;
  moved = false;
}

function onViewportResize() {
  Object.assign(position, constrain(position.x, position.y));
}

onMounted(() => {
  restorePosition();
  window.addEventListener('resize', onViewportResize);
  window.visualViewport?.addEventListener('resize', onViewportResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', onViewportResize);
  window.visualViewport?.removeEventListener('resize', onViewportResize);
  disposed = true;
  if (autoStopTimer !== null) clearTimeout(autoStopTimer);
  if (voicePhase.value === 'recording') {
    voicePhase.value = 'idle';
    void audioRecorderBridge.stop().catch(() => undefined);
  }
});
</script>

<template>
  <div
    ref="wrapRef"
    class="voice-bubble-wrap"
    :class="{ dragging, listening: voicePhase === 'recording', preparing: voicePhase === 'starting' || voicePhase === 'transcribing', processing: props.processing }"
    :style="{ left: `${position.x}px`, top: `${position.y}px` }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @lostpointercapture="onLostPointerCapture"
    @contextmenu.prevent
  >
    <span class="voice-ring"></span>
    <button
      type="button"
      class="voice-bubble"
      :aria-label="bubbleLabel"
      :aria-pressed="voicePhase === 'recording' || voicePhase === 'starting'"
      @keydown.enter.space.prevent.stop="toggleVoice"
    >
      <svg v-if="!props.processing" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" /></svg>
      <span v-else class="processing-dots"><i></i><i></i><i></i></span>
    </button>
    <span class="voice-label">{{ bubbleLabel }}</span>
  </div>
</template>

<style scoped>
.voice-bubble-wrap { position: fixed; z-index: 90; display: flex; flex-direction: column; align-items: center; gap: 4px; transform: translate(-50%, -50%); touch-action: none; user-select: none; transition: left .16s ease, top .16s ease; }
.voice-bubble-wrap.dragging { transition: none; cursor: grabbing; }
.voice-ring { position: absolute; top: 29px; left: 50%; width: 62px; height: 62px; border-radius: 50%; transform: translate(-50%, -50%); background: rgba(79,140,255,.22); opacity: 0; pointer-events: none; }
.voice-bubble-wrap.listening .voice-ring { opacity: 1; animation: voicePulse 1.35s ease-out infinite; }
.voice-bubble { position: relative; display: grid; place-items: center; width: 60px; height: 60px; padding: 0; border: 1px solid rgba(255,255,255,.82); border-radius: 50%; background: linear-gradient(145deg, rgba(111,156,255,.95), rgba(79,105,245,.96)); color: #fff; box-shadow: 0 12px 28px rgba(65,96,210,.38); cursor: grab; backdrop-filter: blur(18px); }
.voice-bubble:active { cursor: grabbing; }
.voice-bubble-wrap.dragging .voice-bubble { transform: scale(1.04); }
.voice-bubble svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.voice-bubble-wrap.listening .voice-bubble { background: linear-gradient(145deg, #8d9cff, #5d6cf0); }
.voice-bubble-wrap.preparing .voice-bubble { background: linear-gradient(145deg, #8c9af3, #6b79e2); }
.voice-bubble-wrap.processing .voice-bubble { background: linear-gradient(145deg, #7f8df4, #6675df); cursor: default; }
.voice-label { max-width: min(220px, calc(100vw - 16px)); overflow: hidden; padding: 3px 9px; border-radius: 999px; background: rgba(27,38,62,.76); color: #fff; font-size: 10px; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; backdrop-filter: blur(10px); pointer-events: none; }
.voice-bubble-wrap.listening .voice-label { background: rgba(53,77,171,.9); }
.processing-dots { display: flex; gap: 4px; }
.processing-dots i { width: 5px; height: 5px; border-radius: 50%; background: #fff; animation: dotBounce 1.1s infinite ease-in-out; }
.processing-dots i:nth-child(2) { animation-delay: .16s; }
.processing-dots i:nth-child(3) { animation-delay: .32s; }
@keyframes voicePulse { 0% { transform: translate(-50%, -50%) scale(.9); opacity: .55; } 100% { transform: translate(-50%, -50%) scale(1.75); opacity: 0; } }
@keyframes dotBounce { 0%, 80%, 100% { transform: scale(.7); opacity: .55; } 40% { transform: scale(1.15); opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .voice-bubble-wrap { transition: none; }
  .voice-bubble-wrap.listening .voice-ring { animation: none; }
  .processing-dots i { animation: none; }
}
</style>
