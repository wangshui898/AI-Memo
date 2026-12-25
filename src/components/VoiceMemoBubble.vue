<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { speechBridge } from '@/native/speechBridge';

const props = defineProps<{ processing?: boolean }>();
const emit = defineEmits<{ (event: 'result', text: string): void; (event: 'error', message: string): void }>();

const STORAGE_KEY = 'aimemo.voiceBubble.position.v1';
const position = reactive({ x: 0, y: 0 });
const dragging = ref(false);
const listening = ref(false);
const holdStarted = ref(false);
let holdTimer: number | null = null;
let voiceStarted = false;
let moved = false;
let pointerId = -1;
let startPointerX = 0;
let startPointerY = 0;
let startPosX = 0;
let startPosY = 0;

const bubbleLabel = computed(() => props.processing ? 'AI 整理中…' : listening.value ? '正在听…' : holdStarted.value ? '松开结束' : '按住说话');

function clampPosition(x: number, y: number) {
  const minX = 34;
  const maxX = Math.max(minX, window.innerWidth - 34);
  const minY = 70;
  const maxY = Math.max(minY, window.innerHeight - 118);
  return { x: Math.min(maxX, Math.max(minX, x)), y: Math.min(maxY, Math.max(minY, y)) };
}

function restorePosition() {
  let saved: { x?: number; y?: number } | null = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { saved = null; }
  const next = saved && typeof saved.x === 'number' && typeof saved.y === 'number'
    ? { x: saved.x, y: saved.y }
    : { x: window.innerWidth - 58, y: window.innerHeight - 210 };
  Object.assign(position, clampPosition(next.x, next.y));
}

function savePosition() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(position)); } catch { /* ignore */ }
}

function clearHoldTimer() {
  if (holdTimer !== null) { window.clearTimeout(holdTimer); holdTimer = null; }
}

async function startVoice() {
  if (listening.value || props.processing) return;
  voiceStarted = true;
  holdStarted.value = false;
  listening.value = true;
  try {
    const text = await speechBridge.listen();
    if (text.trim()) emit('result', text.trim());
    else emit('error', '没有识别到说话内容，请再试一次。');
  } catch (cause) {
    emit('error', cause instanceof Error ? cause.message : '语音识别失败。');
  } finally {
    listening.value = false;
    voiceStarted = false;
  }
}

function onPointerDown(event: PointerEvent) {
  if (props.processing || listening.value) return;
  clearHoldTimer();
  pointerId = event.pointerId;
  moved = false;
  voiceStarted = false;
  dragging.value = false;
  startPointerX = event.clientX;
  startPointerY = event.clientY;
  startPosX = position.x;
  startPosY = position.y;
  try { (event.currentTarget as HTMLElement).setPointerCapture(pointerId); } catch { /* ignore */ }
  holdStarted.value = true;
  holdTimer = window.setTimeout(() => { holdStarted.value = false; void startVoice(); }, 350);
}

function onPointerMove(event: PointerEvent) {
  if (!holdStarted.value || voiceStarted || listening.value) return;
  const dx = event.clientX - startPointerX;
  const dy = event.clientY - startPointerY;
  if (!moved && Math.hypot(dx, dy) > 7) {
    moved = true;
    dragging.value = true;
    holdStarted.value = false;
    clearHoldTimer();
  }
  if (moved) {
    event.preventDefault();
    Object.assign(position, clampPosition(startPosX + dx, startPosY + dy));
  }
}

function onPointerUp(event: PointerEvent) {
  clearHoldTimer();
  if (dragging.value) savePosition();
  else if (holdStarted.value && !voiceStarted) void startVoice();
  holdStarted.value = false;
  dragging.value = false;
  try { (event.currentTarget as HTMLElement).releasePointerCapture(pointerId); } catch { /* ignore */ }
  pointerId = -1;
}

function onPointerCancel() {
  clearHoldTimer();
  if (dragging.value) savePosition();
  holdStarted.value = false;
  dragging.value = false;
  if (listening.value) void speechBridge.stop();
  pointerId = -1;
}

function onResize() { Object.assign(position, clampPosition(position.x, position.y)); savePosition(); }

onMounted(() => { restorePosition(); window.addEventListener('resize', onResize); });
onBeforeUnmount(() => { clearHoldTimer(); window.removeEventListener('resize', onResize); });
</script>

<template>
  <div
    class="voice-bubble-wrap"
    :class="{ dragging, listening, processing: props.processing }"
    :style="{ left: `${position.x}px`, top: `${position.y}px` }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @contextmenu.prevent
  >
    <span class="voice-ring"></span>
    <button type="button" class="voice-bubble" :aria-label="bubbleLabel">
      <svg v-if="!props.processing" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" /></svg>
      <span v-else class="processing-dots"><i></i><i></i><i></i></span>
    </button>
    <span class="voice-label">{{ bubbleLabel }}</span>
  </div>
</template>

<style scoped>
.voice-bubble-wrap { position: fixed; z-index: 90; display: flex; flex-direction: column; align-items: center; gap: 4px; transform: translate(-50%, -50%); touch-action: none; user-select: none; transition: left .18s ease, top .18s ease; }
.voice-bubble-wrap.dragging { transition: none; cursor: grabbing; }
.voice-ring { position: absolute; top: 29px; left: 50%; width: 62px; height: 62px; border-radius: 50%; transform: translate(-50%, -50%); background: rgba(79,140,255,.22); opacity: 0; }
.voice-bubble-wrap.listening .voice-ring { opacity: 1; animation: voicePulse 1.35s ease-out infinite; }
.voice-bubble { position: relative; display: grid; place-items: center; width: 60px; height: 60px; padding: 0; border: 1px solid rgba(255,255,255,.82); border-radius: 50%; background: linear-gradient(145deg, rgba(111,156,255,.95), rgba(79,105,245,.96)); color: #fff; box-shadow: 0 12px 28px rgba(65,96,210,.38); cursor: pointer; backdrop-filter: blur(18px); }
.voice-bubble svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.voice-bubble-wrap.listening .voice-bubble { background: linear-gradient(145deg, #8d9cff, #5d6cf0); }
.voice-bubble-wrap.processing .voice-bubble { background: linear-gradient(145deg, #7f8df4, #6675df); }
.voice-label { padding: 2px 8px; border-radius: 999px; background: rgba(27,38,62,.72); color: #fff; font-size: 10px; white-space: nowrap; backdrop-filter: blur(10px); }
.processing-dots { display: flex; gap: 4px; }
.processing-dots i { width: 5px; height: 5px; border-radius: 50%; background: #fff; animation: dotBounce 1.1s infinite ease-in-out; }
.processing-dots i:nth-child(2) { animation-delay: .16s; }
.processing-dots i:nth-child(3) { animation-delay: .32s; }
@keyframes voicePulse { 0% { transform: translate(-50%, -50%) scale(.9); opacity: .55; } 100% { transform: translate(-50%, -50%) scale(1.75); opacity: 0; } }
@keyframes dotBounce { 0%, 80%, 100% { transform: scale(.7); opacity: .55; } 40% { transform: scale(1.15); opacity: 1; } }
</style>