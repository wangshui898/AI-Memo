<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { setBackHandler } from '@/utils/backHandler';
import {
  buildCalendarDays, closestIndexToValue, dateKey, formatChineseDate, formatLocalDateTimeValue,
  exactMinutePreset, padDateTimePart, parseLocalDateTimeValue, shouldIgnoreWheelScroll, wheelScrollTarget,
} from '@/utils/localDateTimePicker';

const props = withDefaults(defineProps<{
  modelValue: string;
  title?: string;
  placeholder?: string;
  disabled?: boolean;
  allowClear?: boolean;
  compact?: boolean;
}>(), { title: '选择计划执行时间', placeholder: '未设置', disabled: false, allowClear: false, compact: false });
const emit = defineEmits<{ (event: 'update:modelValue', value: string): void }>();
const open = ref(false);
const draft = ref(new Date());
const viewYear = ref(draft.value.getFullYear());
const viewMonth = ref(draft.value.getMonth());
const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
const minutePresets = [0, 15, 30, 45];
const hourOptions = Array.from({ length: 24 }, (_, index) => index);
const minuteOptions = Array.from({ length: 60 }, (_, index) => index);
const hourListRef = ref<HTMLElement | null>(null);
const minuteListRef = ref<HTMLElement | null>(null);
let disposeBack: (() => void) | null = null;
let wheelActive = true;
let wheelToken = 0;
let wheelOpening = false;
let wheelOpenSession = 0;
const wheelTargets = new WeakMap<HTMLElement, { token: number; locked: boolean }>();

const triggerText = computed(() => props.modelValue ? formatChineseDate(parseLocalDateTimeValue(props.modelValue)) : props.placeholder);
const calendarDays = computed(() => buildCalendarDays(viewYear.value, viewMonth.value, new Date()));
const selectedKey = computed(() => dateKey(draft.value));
const monthTitle = computed(() => `${viewYear.value}年${viewMonth.value + 1}月`);
const activeMinutePreset = computed(() => exactMinutePreset(draft.value.getMinutes()));
async function openPicker() {
  if (props.disabled) return;
  const session = ++wheelOpenSession;
  wheelOpening = true;
  const now = new Date();
  const initial = props.modelValue ? parseLocalDateTimeValue(props.modelValue, now) : now;
  if (!props.modelValue) initial.setSeconds(0, 0);
  draft.value = initial;
  viewYear.value = initial.getFullYear();
  viewMonth.value = initial.getMonth();
  open.value = true;
  disposeBack?.();
  disposeBack = setBackHandler(() => { close(); return true; });
  await nextTick();
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  if (!wheelActive || !open.value || session !== wheelOpenSession) return;
  centerWheel(hourListRef.value, initial.getHours());
  centerWheel(minuteListRef.value, initial.getMinutes());
  wheelOpening = false;
}

function close() {
  wheelOpenSession += 1;
  wheelOpening = false;
  open.value = false;
  disposeBack?.();
  disposeBack = null;
}

function setDate(year: number, month: number, day: number) {
  draft.value = new Date(year, month, day, draft.value.getHours(), draft.value.getMinutes(), 0, 0);
}

function selectDay(day: ReturnType<typeof buildCalendarDays>[number]) {
  setDate(day.date.getFullYear(), day.date.getMonth(), day.date.getDate());
  if (!day.inMonth) {
    viewYear.value = day.date.getFullYear();
    viewMonth.value = day.date.getMonth();
  }
}

function shiftMonth(delta: number) {
  const next = new Date(viewYear.value, viewMonth.value + delta, 15);
  viewYear.value = next.getFullYear();
  viewMonth.value = next.getMonth();
}

function quickDay(offset: number) {
  const target = new Date();
  target.setDate(target.getDate() + offset);
  setDate(target.getFullYear(), target.getMonth(), target.getDate());
  viewYear.value = target.getFullYear();
  viewMonth.value = target.getMonth();
}

function centerWheel(element: HTMLElement | null, index: number) {
  if (!element || element.clientHeight <= 0) return;
  const token = ++wheelToken;
  const option = element.children[index] as HTMLElement | undefined;
  if (!option) return;
  // 打开动画含 scale(.97)，矩形测量会把滚动目标整体缩小一格；布局偏移不受变换影响。
  const target = wheelScrollTarget(option.offsetTop, option.offsetHeight, element.clientHeight);
  wheelTargets.set(element, { token, locked: true });
  const pin = () => {
    const targetState = wheelTargets.get(element);
    if (!wheelActive || targetState?.token !== token || !targetState.locked) return;
    if (typeof element.scrollTo === 'function') element.scrollTo({ top: target, left: 0 });
    else element.scrollTop = target;
  };
  pin();
  window.requestAnimationFrame(pin);
  window.setTimeout(pin, 50);
  window.setTimeout(pin, 130);
  window.setTimeout(pin, 220);
}

function wheelIsProgrammatic(element: HTMLElement): boolean {
  return shouldIgnoreWheelScroll(wheelTargets.get(element)?.locked === true, wheelOpening);
}

function releaseWheelLock(element: HTMLElement | null) {
  if (wheelOpening) return;
  const target = element ? wheelTargets.get(element) : undefined;
  if (target) target.locked = false;
}

function releaseHourWheelLock() {
  releaseWheelLock(hourListRef.value);
}

function releaseMinuteWheelLock() {
  releaseWheelLock(minuteListRef.value);
}

function closestWheelIndex(element: HTMLElement): number {
  const center = element.scrollTop + element.clientHeight / 2;
  const centers = Array.from(element.children).map((child) => {
    const option = child as HTMLElement;
    return option.offsetTop + option.offsetHeight / 2;
  });
  return closestIndexToValue(centers, center);
}

function setHour(hour: number, center = true) {
  const next = new Date(draft.value.getFullYear(), draft.value.getMonth(), draft.value.getDate(), hour, draft.value.getMinutes(), 0, 0);
  draft.value = next;
  if (center) centerWheel(hourListRef.value, hour);
}

function setMinute(minute: number, center = true) {
  const next = new Date(draft.value.getFullYear(), draft.value.getMonth(), draft.value.getDate(), draft.value.getHours(), minute, 0, 0);
  draft.value = next;
  if (center) centerWheel(minuteListRef.value, minute);
}

function syncHourWheel() {
  const element = hourListRef.value;
  if (!element || wheelIsProgrammatic(element)) return;
  const hour = closestWheelIndex(element);
  if (hour !== draft.value.getHours()) setHour(hour, false);
}

function syncMinuteWheel() {
  const element = minuteListRef.value;
  if (!element || wheelIsProgrammatic(element)) return;
  const minute = closestWheelIndex(element);
  if (minute !== draft.value.getMinutes()) setMinute(minute, false);
}

function confirm() {
  emit('update:modelValue', formatLocalDateTimeValue(draft.value));
  close();
}

function clear() {
  emit('update:modelValue', '');
  close();
}

watch(() => props.disabled, (disabled) => { if (disabled) close(); });
onBeforeUnmount(() => {
  wheelActive = false;
  wheelToken += 1;
  disposeBack?.();
});
</script>

<template>
  <button type="button" class="glass-date-trigger" :class="{ compact, empty: !modelValue }" :disabled="disabled" :aria-expanded="open" aria-haspopup="dialog" @click="openPicker">
    <span class="glass-date-icon" aria-hidden="true">🕒</span>
    <span class="glass-date-text">{{ triggerText }}</span>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5v3M17 3.5v3M4.5 9h15M6 5.5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z" /></svg>
  </button>
  <Teleport to="body">
    <Transition name="glass-date-pop">
      <div v-if="open" class="glass-date-layer" @click.self="close">
        <section class="glass-modal glass-date-sheet" role="dialog" aria-modal="true" :aria-label="title">
          <header class="glass-date-head"><div><span>🗓️</span><h2>{{ title }}</h2></div><button type="button" class="glass-date-close" aria-label="关闭时间选择" @click="close">×</button></header>
          <div class="glass-date-summary"><span>当前选择</span><strong>{{ formatChineseDate(draft) }}</strong></div>
          <div class="calendar-panel">
            <div class="calendar-head">
              <button type="button" aria-label="上个月" @click="shiftMonth(-1)">‹</button>
              <strong>{{ monthTitle }}</strong>
              <button type="button" aria-label="下个月" @click="shiftMonth(1)">›</button>
            </div>
            <div class="weekday-row"><span v-for="weekday in weekdays" :key="weekday">{{ weekday }}</span></div>
            <div class="calendar-grid">
              <button v-for="day in calendarDays" :key="day.key" type="button" class="calendar-day" :class="{ outside: !day.inMonth, today: day.isToday, selected: selectedKey === day.key }" @click="selectDay(day)">{{ day.day }}</button>
            </div>
            <div class="quick-days"><button type="button" @click="quickDay(0)">今天</button><button type="button" @click="quickDay(1)">明天</button><button type="button" @click="quickDay(2)">后天</button></div>
          </div>
          <div class="time-panel">
            <div class="wheel-pickers">
              <span class="wheel-selection-band" aria-hidden="true"></span>
              <div ref="hourListRef" class="wheel-column" role="listbox" aria-label="选择小时" @pointerdown.passive="releaseHourWheelLock" @wheel.passive="releaseHourWheelLock" @scroll.passive="syncHourWheel">
                <button v-for="hour in hourOptions" :key="hour" type="button" class="wheel-option" :class="{ selected: draft.getHours() === hour }" role="option" :aria-selected="draft.getHours() === hour" @click="setHour(hour)">{{ padDateTimePart(hour) }}</button>
              </div>
              <span class="wheel-colon" aria-hidden="true">:</span>
              <div ref="minuteListRef" class="wheel-column" role="listbox" aria-label="选择分钟" @pointerdown.passive="releaseMinuteWheelLock" @wheel.passive="releaseMinuteWheelLock" @scroll.passive="syncMinuteWheel">
                <button v-for="minute in minuteOptions" :key="minute" type="button" class="wheel-option" :class="{ selected: draft.getMinutes() === minute }" role="option" :aria-selected="draft.getMinutes() === minute" @click="setMinute(minute)">{{ padDateTimePart(minute) }}</button>
              </div>
            </div>
            <div class="minute-presets"><button v-for="minute in minutePresets" :key="minute" type="button" :class="{ active: activeMinutePreset === minute }" :aria-pressed="activeMinutePreset === minute" @click="setMinute(minute)">{{ padDateTimePart(minute) }}</button></div>
          </div>
          <footer class="glass-date-actions">
            <button v-if="allowClear && modelValue" type="button" class="glass-date-clear" @click="clear">清除时间</button>
            <span class="action-spacer" />
            <button type="button" class="modal-button" @click="close">取消</button>
            <button type="button" class="modal-button primary" @click="confirm">确定</button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.glass-date-trigger { display: flex; align-items: center; gap: 7px; width: 100%; min-width: 0; min-height: 38px; border: 1px solid var(--glass-border); border-radius: 14px; background: var(--field-bg); padding: 8px 10px; color: var(--color-ink); font: inherit; font-size: calc(13px * var(--font-scale-control)); font-weight: 550; text-align: left; cursor: pointer; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .16); transition: border-color .15s ease, box-shadow .15s ease; }
.glass-date-trigger.compact { min-height: 31px; border-radius: 999px; padding: 4px 10px; font-size: calc(12px * var(--font-scale-control)); }
.glass-date-trigger:focus-visible { outline: 0; border-color: rgba(79, 140, 255, .58); box-shadow: 0 0 0 3px rgba(79, 140, 255, .12); }
.glass-date-trigger:disabled { opacity: .52; cursor: wait; }
.glass-date-trigger.empty .glass-date-text { color: var(--color-muted); }
.glass-date-icon { flex: none; font-size: calc(14px * var(--font-scale-body)); line-height: 1; }
.glass-date-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.glass-date-trigger svg { flex: none; width: 15px; height: 15px; fill: none; stroke: var(--color-muted); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.glass-date-layer { position: fixed; inset: 0; z-index: 116; display: flex; align-items: center; justify-content: center; padding: 15px; background: rgba(15, 23, 42, .34); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
.glass-date-sheet { display: flex; flex-direction: column; gap: 10px; width: min(100%, 440px); max-height: 92vh; overflow-y: auto; padding: 15px; }
.glass-date-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.glass-date-head > div { display: flex; align-items: center; gap: 8px; min-width: 0; }
.glass-date-head > div > span { display: grid; place-items: center; width: 30px; min-height: 30px; height: auto; border-radius: 10px; background: rgba(79, 140, 255, .13); font-size: calc(15px * var(--font-scale-body)); }
.glass-date-head h2 { margin: 0 !important; font-size: calc(17px * var(--font-scale-heading)) !important; line-height: 1.3; }
.glass-date-close { display: grid; place-items: center; flex: none; width: 31px; min-height: 31px; height: auto; border: 0; border-radius: 10px; background: var(--control-bg); color: var(--color-muted); font-size: calc(21px * var(--font-scale-title)); line-height: 1; cursor: pointer; }
.glass-date-summary { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 11px; border: 1px solid var(--glass-border); border-radius: 13px; background: var(--surface-tint); }
.glass-date-summary span { color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); }
.glass-date-summary strong { color: var(--accent); font-size: calc(12px * var(--font-scale-control)); text-align: right; }
.calendar-panel { padding: 10px; border: 1px solid var(--glass-border); border-radius: 17px; background: var(--surface-tint); }
.calendar-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 7px; }
.calendar-head strong { color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); }
.calendar-head button { display: grid; place-items: center; width: 29px; min-height: 29px; height: auto; border: 1px solid var(--glass-border); border-radius: 9px; background: var(--control-bg); color: var(--color-ink); font-size: calc(20px * var(--font-scale-title)); line-height: 1; cursor: pointer; }
.weekday-row { display: grid; grid-template-columns: repeat(7, 1fr); margin-bottom: 3px; color: var(--color-muted); font-size: calc(9.5px * var(--font-scale-caption)); text-align: center; }
.calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; }
.calendar-day { display: grid; place-items: center; aspect-ratio: 1; min-width: 0; border: 1px solid transparent; border-radius: 10px; background: transparent; color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); cursor: pointer; }
.calendar-day.outside { color: var(--color-muted); opacity: .42; }
.calendar-day.today { border-color: rgba(79, 140, 255, .28); color: var(--accent); font-weight: 700; }
.calendar-day.selected { border-color: transparent; background: var(--accent); color: #fff; font-weight: 700; box-shadow: 0 4px 11px rgba(79, 110, 247, .24); opacity: 1; }
.quick-days { display: flex; gap: 6px; margin-top: 8px; }
.quick-days button { flex: 1; min-height: 28px; border: 1px solid var(--glass-border); border-radius: 9px; background: var(--control-bg); color: var(--color-ink); font-size: calc(10.5px * var(--font-scale-caption)); font-weight: 600; cursor: pointer; }
.time-panel { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px 10px; border: 1px solid var(--glass-border); border-radius: 17px; background: var(--surface-tint); }
.wheel-pickers { position: relative; display: grid; grid-template-columns: minmax(0,1fr) 14px minmax(0,1fr); align-items: center; gap: 4px; height: 102px; }
.wheel-selection-band { position: absolute; top: 34px; right: 4px; left: 4px; height: 34px; border: 1px solid rgba(79,140,255,.24); border-radius: 12px; background: rgba(79,140,255,.11); box-shadow: inset 0 1px 0 rgba(255,255,255,.55); pointer-events: none; }
[data-theme="dark"] .wheel-selection-band { border-color: rgba(127,166,255,.25); background: rgba(127,166,255,.13); box-shadow: inset 0 1px 0 rgba(255,255,255,.06); }
.wheel-column { position: relative; z-index: 1; height: 102px; padding: 34px 0; overflow-y: auto; overscroll-behavior: contain; scroll-snap-type: y mandatory; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
.wheel-column::-webkit-scrollbar { display: none; }
.wheel-option { display: grid; place-items: center; flex: none; width: 100%; min-height: 34px; height: auto; padding: 0; border: 0; outline: 0; background: transparent; color: var(--color-muted); font: inherit; font-size: calc(14px * var(--font-scale-body)); font-variant-numeric: tabular-nums; line-height: 34px; scroll-snap-align: center; cursor: pointer; transition: color .12s ease, font-size .12s ease; }
.wheel-option.selected { color: var(--accent); font-size: calc(18px * var(--font-scale-heading)); font-weight: 750; }
.wheel-option:focus-visible { box-shadow: inset 0 0 0 2px rgba(79,140,255,.35); border-radius: 10px; }
.wheel-colon { position: relative; z-index: 1; color: var(--color-muted); font-size: calc(21px * var(--font-scale-title)); font-weight: 700; line-height: 1; text-align: center; }
.minute-presets { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }
.minute-presets button { min-height: 27px; border: 1px solid var(--glass-border); border-radius: 9px; background: var(--control-bg); color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); cursor: pointer; }
.minute-presets button.active { border-color: rgba(79, 140, 255, .32); background: rgba(79, 140, 255, .12); color: var(--accent); font-weight: 700; }
.glass-date-actions { display: flex; align-items: center; gap: 7px; margin-top: 1px; }
.action-spacer { flex: 1; }
.glass-date-actions .modal-button { flex: 0 0 82px; min-height: 37px; font-size: calc(12px * var(--font-scale-control)); cursor: pointer; }
.glass-date-clear { border: 0; background: transparent; color: var(--danger); padding: 7px 4px; font-size: calc(11px * var(--font-scale-caption)); font-weight: 600; cursor: pointer; }
.glass-date-pop-enter-active, .glass-date-pop-leave-active { transition: opacity .16s ease, transform .18s cubic-bezier(.2, .8, .2, 1); }
.glass-date-pop-enter-from, .glass-date-pop-leave-to { opacity: 0; transform: translateY(7px) scale(.97); }
@media (max-width: 480px) { .glass-date-layer { align-items: flex-end; padding: 12px 10px calc(var(--safe-bottom) + 12px); } .glass-date-sheet { width: 100%; max-height: 90vh; border-radius: 24px !important; } }
</style>
