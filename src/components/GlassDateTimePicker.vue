<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { setBackHandler } from '@/utils/backHandler';
import {
  buildCalendarDays, dateKey, formatChineseDate, formatLocalDateTimeValue,
  padDateTimePart, parseLocalDateTimeValue,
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
let disposeBack: (() => void) | null = null;

const triggerText = computed(() => props.modelValue ? formatChineseDate(parseLocalDateTimeValue(props.modelValue)) : props.placeholder);
const calendarDays = computed(() => buildCalendarDays(viewYear.value, viewMonth.value, new Date()));
const selectedKey = computed(() => dateKey(draft.value));
const monthTitle = computed(() => `${viewYear.value}年${viewMonth.value + 1}月`);
const hourText = computed(() => padDateTimePart(draft.value.getHours()));
const minuteText = computed(() => padDateTimePart(draft.value.getMinutes()));

function openPicker() {
  if (props.disabled) return;
  const now = new Date();
  const initial = props.modelValue ? parseLocalDateTimeValue(props.modelValue, now) : now;
  if (!props.modelValue) initial.setSeconds(0, 0);
  draft.value = initial;
  viewYear.value = initial.getFullYear();
  viewMonth.value = initial.getMonth();
  open.value = true;
  disposeBack?.();
  disposeBack = setBackHandler(() => { close(); return true; });
}

function close() {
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

function stepHour(delta: number) {
  draft.value = new Date(draft.value.getFullYear(), draft.value.getMonth(), draft.value.getDate(), draft.value.getHours() + delta, draft.value.getMinutes());
  viewYear.value = draft.value.getFullYear();
  viewMonth.value = draft.value.getMonth();
}

function stepMinute(delta: number) {
  draft.value = new Date(draft.value.getFullYear(), draft.value.getMonth(), draft.value.getDate(), draft.value.getHours(), draft.value.getMinutes() + delta);
  viewYear.value = draft.value.getFullYear();
  viewMonth.value = draft.value.getMonth();
}

function setMinute(minute: number) {
  draft.value = new Date(draft.value.getFullYear(), draft.value.getMonth(), draft.value.getDate(), draft.value.getHours(), minute);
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
onBeforeUnmount(() => disposeBack?.());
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
            <div class="time-stepper"><span>小时</span><div><button type="button" aria-label="上一小时" @click="stepHour(-1)">−</button><strong>{{ hourText }}</strong><button type="button" aria-label="下一小时" @click="stepHour(1)">＋</button></div></div>
            <div class="time-separator">:</div>
            <div class="time-stepper"><span>分钟</span><div><button type="button" aria-label="上一分钟" @click="stepMinute(-1)">−</button><strong>{{ minuteText }}</strong><button type="button" aria-label="下一分钟" @click="stepMinute(1)">＋</button></div></div>
            <div class="minute-presets"><button v-for="minute in minutePresets" :key="minute" type="button" :class="{ active: draft.getMinutes() === minute }" @click="setMinute(minute)">{{ padDateTimePart(minute) }}</button></div>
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
.glass-date-trigger { display: flex; align-items: center; gap: 7px; width: 100%; min-width: 0; min-height: 38px; border: 1px solid var(--glass-border); border-radius: 14px; background: var(--field-bg); padding: 8px 10px; color: var(--color-ink); font: inherit; font-size: 13px; font-weight: 550; text-align: left; cursor: pointer; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .16); transition: border-color .15s ease, box-shadow .15s ease; }
.glass-date-trigger.compact { min-height: 31px; border-radius: 999px; padding: 4px 10px; font-size: 12px; }
.glass-date-trigger:focus-visible { outline: 0; border-color: rgba(79, 140, 255, .58); box-shadow: 0 0 0 3px rgba(79, 140, 255, .12); }
.glass-date-trigger:disabled { opacity: .52; cursor: wait; }
.glass-date-trigger.empty .glass-date-text { color: var(--color-muted); }
.glass-date-icon { flex: none; font-size: 14px; line-height: 1; }
.glass-date-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.glass-date-trigger svg { flex: none; width: 15px; height: 15px; fill: none; stroke: var(--color-muted); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.glass-date-layer { position: fixed; inset: 0; z-index: 116; display: flex; align-items: center; justify-content: center; padding: 15px; background: rgba(15, 23, 42, .34); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
.glass-date-sheet { display: flex; flex-direction: column; gap: 10px; width: min(100%, 440px); max-height: 92vh; overflow-y: auto; padding: 15px; }
.glass-date-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.glass-date-head > div { display: flex; align-items: center; gap: 8px; min-width: 0; }
.glass-date-head > div > span { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 10px; background: rgba(79, 140, 255, .13); font-size: 15px; }
.glass-date-head h2 { margin: 0 !important; font-size: 17px !important; line-height: 1.3; }
.glass-date-close { display: grid; place-items: center; flex: none; width: 31px; height: 31px; border: 0; border-radius: 10px; background: var(--control-bg); color: var(--color-muted); font-size: 21px; line-height: 1; cursor: pointer; }
.glass-date-summary { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 11px; border: 1px solid var(--glass-border); border-radius: 13px; background: var(--surface-tint); }
.glass-date-summary span { color: var(--color-muted); font-size: 10.5px; }
.glass-date-summary strong { color: var(--accent); font-size: 12px; text-align: right; }
.calendar-panel { padding: 10px; border: 1px solid var(--glass-border); border-radius: 17px; background: var(--surface-tint); }
.calendar-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 7px; }
.calendar-head strong { color: var(--color-ink); font-size: 13px; }
.calendar-head button { display: grid; place-items: center; width: 29px; height: 29px; border: 1px solid var(--glass-border); border-radius: 9px; background: var(--control-bg); color: var(--color-ink); font-size: 20px; line-height: 1; cursor: pointer; }
.weekday-row { display: grid; grid-template-columns: repeat(7, 1fr); margin-bottom: 3px; color: var(--color-muted); font-size: 9.5px; text-align: center; }
.calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; }
.calendar-day { display: grid; place-items: center; aspect-ratio: 1; min-width: 0; border: 1px solid transparent; border-radius: 10px; background: transparent; color: var(--color-ink); font-size: 11.5px; cursor: pointer; }
.calendar-day.outside { color: var(--color-muted); opacity: .42; }
.calendar-day.today { border-color: rgba(79, 140, 255, .28); color: var(--accent); font-weight: 700; }
.calendar-day.selected { border-color: transparent; background: var(--accent); color: #fff; font-weight: 700; box-shadow: 0 4px 11px rgba(79, 110, 247, .24); opacity: 1; }
.quick-days { display: flex; gap: 6px; margin-top: 8px; }
.quick-days button { flex: 1; min-height: 28px; border: 1px solid var(--glass-border); border-radius: 9px; background: var(--control-bg); color: var(--color-ink); font-size: 10.5px; font-weight: 600; cursor: pointer; }
.time-panel { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 7px; padding: 10px; border: 1px solid var(--glass-border); border-radius: 17px; background: var(--surface-tint); }
.time-stepper > span { display: block; margin-bottom: 4px; color: var(--color-muted); font-size: 9.5px; text-align: center; }
.time-stepper > div { display: grid; grid-template-columns: 30px 1fr 30px; align-items: center; gap: 5px; }
.time-stepper button { display: grid; place-items: center; width: 30px; height: 32px; border: 1px solid var(--glass-border); border-radius: 10px; background: var(--control-bg); color: var(--accent); font-size: 17px; line-height: 1; cursor: pointer; }
.time-stepper strong { color: var(--color-ink); font-size: 21px; font-variant-numeric: tabular-nums; line-height: 1; text-align: center; }
.time-separator { padding-top: 13px; color: var(--color-muted); font-size: 20px; font-weight: 700; }
.minute-presets { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }
.minute-presets button { min-height: 27px; border: 1px solid var(--glass-border); border-radius: 9px; background: var(--control-bg); color: var(--color-muted); font-size: 10.5px; cursor: pointer; }
.minute-presets button.active { border-color: rgba(79, 140, 255, .32); background: rgba(79, 140, 255, .12); color: var(--accent); font-weight: 700; }
.glass-date-actions { display: flex; align-items: center; gap: 7px; margin-top: 1px; }
.action-spacer { flex: 1; }
.glass-date-actions .modal-button { flex: 0 0 82px; min-height: 37px; font-size: 12px; cursor: pointer; }
.glass-date-clear { border: 0; background: transparent; color: var(--danger); padding: 7px 4px; font-size: 11px; font-weight: 600; cursor: pointer; }
.glass-date-pop-enter-active, .glass-date-pop-leave-active { transition: opacity .16s ease, transform .18s cubic-bezier(.2, .8, .2, 1); }
.glass-date-pop-enter-from, .glass-date-pop-leave-to { opacity: 0; transform: translateY(7px) scale(.97); }
@media (max-width: 480px) { .glass-date-layer { align-items: flex-end; padding: 12px 10px calc(var(--safe-bottom) + 12px); } .glass-date-sheet { width: 100%; max-height: 90vh; border-radius: 24px !important; } }
</style>
