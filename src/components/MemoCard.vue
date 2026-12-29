<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { MemoListItem } from '@/services';
import type { Category } from '@/types/models';
import { formatDateTime, priorityLabel } from '@/utils/format';
import { memoTimeState, memoTimeUrgency } from '@/utils/memoTimeState';
import { reminderTriggerAt } from '@/utils/reminderTime';
import { REMINDER_REPEAT_OPTIONS, normalizeReminderRepeatRule, reminderRepeatLabel, type ReminderRepeatRule } from '@/utils/reminderRepeat';
import { setBackHandler } from '@/utils/backHandler';

const props = defineProps<{ memo: MemoListItem; categories: Category[]; now?: number; completing?: boolean; alarmBusy?: boolean; categoryBusy?: boolean; repeatBusy?: boolean; selectable?: boolean; selected?: boolean; reorderDisabled?: boolean }>();
const emit = defineEmits<{
  (event: 'toggle-pin', id: string): void;
  (event: 'toggle-complete', id: string): void;
  (event: 'toggle-reminder', id: string): void;
  (event: 'set-category', id: string, categoryId: string | null): void;
  (event: 'set-repeat-rule', id: string, repeatRule: ReminderRepeatRule): void;
  (event: 'delete', id: string): void;
  (event: 'restore', id: string): void;
  (event: 'select', id: string): void;
}>();

const timeState = computed(() => memoTimeState(props.memo.status, props.memo.scheduledAt, props.now ?? Date.now()));
const urgency = computed(() => memoTimeUrgency(props.memo.status, props.memo.scheduledAt, props.now ?? Date.now()));
const upcoming = computed(() => timeState.value === 'upcoming');
const slowPulse = computed(() => urgency.value === 'two-hour');
const fastPulse = computed(() => urgency.value === 'one-hour');
const imminent = computed(() => urgency.value === 'imminent');
const dueNow = computed(() => timeState.value === 'due');
const overdue = computed(() => timeState.value === 'overdue');
const alarmOn = computed(() => props.memo.reminderStatus === 'scheduled');
const alarmVisualOn = computed(() => alarmOn.value && !overdue.value);
const currentRepeatRule = computed(() => normalizeReminderRepeatRule(props.memo.reminderRepeatRule));
const currentRepeatLabel = computed(() => reminderRepeatLabel(currentRepeatRule.value));
const reminderClosed = computed(() => props.memo.reminderStatus === 'cancelled');
const showRepeatControl = computed(() => props.memo.status === 'active' && props.memo.scheduledAt !== null && props.memo.reminderStatus !== null);
const repeatDisabled = computed(() => !alarmVisualOn.value || Boolean(props.repeatBusy));
const speakerLockedOff = computed(() => reminderClosed.value && currentRepeatRule.value === null);
const reminderTime = computed(() => {
  const memo = props.memo;
  if (!memo.scheduledAt || !memo.reminderStatus) return null;
  return memo.reminderAt ?? reminderTriggerAt(memo.scheduledAt, memo.remindBeforeMinutes, memo.remindAfterMinutes);
});
const reminderDiffers = computed(() => reminderTime.value !== null && props.memo.scheduledAt !== null && reminderTime.value !== props.memo.scheduledAt);
const reminderHighlighted = computed(() => alarmOn.value && reminderDiffers.value);
const reminderLeadText = computed(() => {
  if (!alarmOn.value) return '';
  if (props.memo.remindBeforeMinutes > 0) return `提前 ${props.memo.remindBeforeMinutes} 分钟提醒`;
  if (props.memo.remindAfterMinutes > 0) return `延后 ${props.memo.remindAfterMinutes} 分钟提醒`;
  return '';
});
const categoryMenuOpen = ref(false);
const repeatMenuOpen = ref(false);
let disposeMenuBack: (() => void) | null = null;

function chooseCategory(categoryId: string | null) {
  categoryMenuOpen.value = false;
  repeatMenuOpen.value = false;
  emit('set-category', props.memo.id, categoryId);
}

function toggleCategoryMenu() {
  repeatMenuOpen.value = false;
  categoryMenuOpen.value = !categoryMenuOpen.value;
}

function toggleRepeatMenu() {
  if (repeatDisabled.value) return;
  categoryMenuOpen.value = false;
  repeatMenuOpen.value = !repeatMenuOpen.value;
}

function chooseRepeatRule(repeatRule: ReminderRepeatRule) {
  repeatMenuOpen.value = false;
  categoryMenuOpen.value = false;
  emit('set-repeat-rule', props.memo.id, repeatRule);
}

function closeCardMenus() {
  categoryMenuOpen.value = false;
  repeatMenuOpen.value = false;
}

function onRootClickCapture(event: MouseEvent) {
  if (categoryMenuOpen.value || repeatMenuOpen.value) {
    const target = event.target instanceof Element ? event.target : null;
    const allowed = categoryMenuOpen.value ? '.category-menu, .category-trigger' : '.repeat-menu, .repeat-trigger';
    if (!target?.closest(allowed)) {
      event.preventDefault();
      event.stopPropagation();
      closeCardMenus();
      return;
    }
  }
  if (!props.selectable) return;
  event.preventDefault();
  event.stopPropagation();
  emit('select', props.memo.id);
}

function onRootKeydown(event: KeyboardEvent) {
  if (!props.selectable || event.key !== ' ') return;
  event.preventDefault();
  event.stopPropagation();
  emit('select', props.memo.id);
}

watch(() => categoryMenuOpen.value || repeatMenuOpen.value, (open) => {
  disposeMenuBack?.();
  disposeMenuBack = null;
  if (open) disposeMenuBack = setBackHandler(() => { closeCardMenus(); return true; });
});
watch(alarmVisualOn, (active) => { if (!active) repeatMenuOpen.value = false; });
onBeforeUnmount(() => disposeMenuBack?.());

const statusText = computed(() => {
  if (props.memo.deletedAt) return '已删除';
  if (props.memo.status === 'completed') return '已完成';
  if (dueNow.value) return '到点提醒';
  if (upcoming.value) return '即将提醒';
  if (overdue.value) return '已过期';
  if (props.memo.reminderStatus === 'scheduled') return '待提醒';
  if (props.memo.reminderStatus === 'triggered') return '已触发';
  if (props.memo.reminderStatus === 'cancelled') return '提醒已取消';
  if (props.memo.reminderStatus === 'failed') return '提醒失败';
  return '待办';
});
</script>

<template>
  <RouterLink
    :to="{ name: 'memo-detail', params: { id: memo.id } }"
    draggable="false"
    class="memo-card"
    :class="{ completed: memo.status === 'completed', deleted: memo.deletedAt !== null, selectable: props.selectable, selected: props.selected, upcoming, 'pulse-slow': slowPulse, 'pulse-fast': fastPulse, imminent, 'due-now': dueNow, overdue, pinned: memo.pinnedAt !== null, 'category-open': categoryMenuOpen, 'repeat-open': repeatMenuOpen }"
    :role="props.selectable ? 'checkbox' : undefined"
    :aria-checked="props.selectable ? Boolean(props.selected) : undefined"
    :aria-label="props.selectable ? `${props.selected ? '取消选择' : '选择'}备忘录：${memo.title}` : undefined"
    @dragstart.prevent
    @contextmenu.prevent
    @click.capture="onRootClickCapture"
    @keydown="onRootKeydown"
  >
    <div class="memo-card-top">
      <div class="card-title-wrap">
        <span v-if="props.selectable" class="select-check" :class="{ active: props.selected }" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12 4 4 10-10" /></svg></span>
        <h3 class="memo-title">{{ memo.title }}</h3>
      </div>
      <div class="card-tools">
        <span v-if="!props.selectable && !props.reorderDisabled" class="reorder-handle" data-reorder-handle draggable="false" aria-hidden="true" title="按住四点拖动" @dragstart.prevent @contextmenu.prevent @click.prevent.stop>
          <svg viewBox="0 0 24 24"><circle cx="9" cy="9" r="2" /><circle cx="15" cy="9" r="2" /><circle cx="9" cy="15" r="2" /><circle cx="15" cy="15" r="2" /></svg>
        </span>
        <button v-if="!props.selectable && memo.deletedAt" type="button" class="pin-button restore" aria-label="恢复备忘录" @click.prevent.stop="emit('restore', memo.id)">恢复</button>
        <button v-else-if="!props.selectable && memo.status === 'completed'" type="button" class="pin-button reopen" :disabled="props.completing" :aria-label="props.completing ? '正在重启备忘录' : '重启并重新打开备忘录'" @pointerdown.stop @click.prevent.stop="emit('toggle-complete', memo.id)">{{ props.completing ? '重启中…' : '重启' }}</button>
        <button v-else-if="!props.selectable" type="button" class="pin-button" :class="{ active: memo.pinnedAt !== null }" :aria-label="memo.pinnedAt !== null ? '取消置顶' : '置顶'" @click.prevent.stop="emit('toggle-pin', memo.id)">
          {{ memo.pinnedAt !== null ? '已置顶' : '置顶' }}
        </button>
        <span class="status-badge" :class="{ done: memo.status === 'completed', deleted: memo.deletedAt !== null, hot: upcoming || dueNow, brown: overdue }">{{ statusText }}</span>
        <button v-if="!props.selectable && !memo.deletedAt" type="button" class="delete-button" aria-label="删除备忘录" title="删除备忘录" @pointerdown.stop @click.prevent.stop="emit('delete', memo.id)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M7 7l.8 12.5h8.4L17 7M10 10.5v6M14 10.5v6" /></svg>
        </button>
      </div>
    </div>

    <p v-if="reminderLeadText" class="memo-reminder-lead">{{ reminderLeadText }}</p>

    <div v-if="memo.scheduledAt" class="memo-time-block">
      <div class="memo-time-row">
        <span class="memo-time-label">计划时间</span>
        <span class="memo-time-value">{{ formatDateTime(memo.scheduledAt) }}</span>
      </div>
      <div class="memo-time-row reminder" :class="{ emphasized: reminderHighlighted, inactive: reminderTime === null }">
        <span class="memo-time-label">提醒时间</span>
        <span class="memo-time-value">{{ reminderTime !== null ? formatDateTime(reminderTime) : '未开启' }}</span>
      </div>
    </div>

    <div class="memo-footer" :class="{ passive: props.selectable || Boolean(memo.deletedAt) }">
      <div class="memo-footer-meta">
        <div v-if="!props.selectable" class="category-picker">
          <button type="button" class="category-tag category-trigger" :class="{ muted: !memo.categoryName }" :disabled="props.categoryBusy" :aria-expanded="categoryMenuOpen" aria-haspopup="listbox" :aria-label="`选择备忘录分类，当前：${memo.categoryName ?? '未分类'}`" @pointerdown.stop @click.prevent.stop="toggleCategoryMenu">
            <template v-if="props.categoryBusy"><span class="category-name">保存中…</span></template>
            <template v-else-if="memo.categoryName"><span :style="{ color: memo.categoryColor || undefined }">{{ memo.categoryIcon }}</span><span class="category-name">{{ memo.categoryName }}</span></template>
            <span v-else class="category-name">未分类</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
          </button>
          <Teleport to="body">
            <div v-if="categoryMenuOpen" class="category-dismiss" aria-hidden="true" @pointerdown.stop @click.prevent.stop="categoryMenuOpen = false"></div>
          </Teleport>
          <Transition name="category-pop">
            <div v-if="categoryMenuOpen" class="category-menu" role="listbox" aria-label="选择分类" @pointerdown.stop @click.stop>
              <strong>选择分类</strong>
              <button type="button" class="category-option" :class="{ active: !memo.categoryId }" role="option" :aria-selected="!memo.categoryId" @click.prevent.stop="chooseCategory(null)">
                <span class="category-option-icon">📁</span>
                <span class="category-option-name">未分类</span>
                <svg v-if="!memo.categoryId" class="category-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>
              </button>
              <button v-for="category in props.categories" :key="category.id" type="button" class="category-option" :class="{ active: memo.categoryId === category.id }" role="option" :aria-selected="memo.categoryId === category.id" @click.prevent.stop="chooseCategory(category.id)">
                <span class="category-option-icon" :style="{ color: category.color }">{{ category.icon }}</span>
                <span class="category-option-name">{{ category.name }}</span>
                <svg v-if="memo.categoryId === category.id" class="category-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>
              </button>
              <span v-if="props.categories.length === 0" class="category-empty">暂无可用分类</span>
            </div>
          </Transition>
        </div>
        <span v-else-if="memo.categoryName" class="category-tag"><span :style="{ color: memo.categoryColor || undefined }">{{ memo.categoryIcon }}</span>{{ memo.categoryName }}</span>
        <span v-else class="category-tag muted">未分类</span>
        <span v-if="memo.priority !== 'normal'" class="priority-text">{{ priorityLabel(memo.priority) }}</span>
      </div>

      <div v-if="!props.selectable && !memo.deletedAt" class="memo-actions">
        <div v-if="showRepeatControl" class="repeat-control" :class="{ open: repeatMenuOpen, inactive: !alarmVisualOn }">
          <button type="button" class="repeat-trigger" :class="{ inactive: !alarmVisualOn }" :disabled="repeatDisabled" :aria-expanded="alarmVisualOn && repeatMenuOpen" aria-haspopup="listbox" :aria-label="alarmVisualOn ? `提醒频率：${currentRepeatLabel}` : `闹钟已关闭，提醒频率：${currentRepeatLabel}`" @pointerdown.stop @click.prevent.stop="toggleRepeatMenu">
            <span>{{ props.repeatBusy ? '保存中…' : currentRepeatLabel }}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
          </button>
          <Teleport to="body">
            <div v-if="repeatMenuOpen" class="repeat-dismiss" aria-hidden="true" @pointerdown.stop @click.prevent.stop="repeatMenuOpen = false"></div>
          </Teleport>
          <Transition name="repeat-pop">
            <div v-if="repeatMenuOpen" class="repeat-menu" role="listbox" aria-label="选择提醒频率" @pointerdown.stop @click.stop>
              <button v-for="option in REMINDER_REPEAT_OPTIONS" :key="String(option.value)" type="button" class="repeat-option" :class="{ active: currentRepeatRule === option.value }" role="option" :aria-selected="currentRepeatRule === option.value" @click.prevent.stop="chooseRepeatRule(option.value)">
                <span>{{ option.label }}</span>
                <svg v-if="currentRepeatRule === option.value" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>
              </button>
            </div>
          </Transition>
        </div>
        <button
          v-if="memo.status === 'active'"
          type="button"
          class="alarm-button"
          :class="{ active: alarmVisualOn, locked: speakerLockedOff }"
          :disabled="props.alarmBusy || speakerLockedOff"
          :aria-pressed="alarmVisualOn"
          :aria-label="overdue ? '已过期，闹钟已自动关闭' : speakerLockedOff ? '不重复闹钟已关闭' : alarmVisualOn ? '关闭闹钟' : '开启闹钟'"
          :title="speakerLockedOff ? '不重复闹钟关闭后不可在此重新开启' : overdue ? '备忘录已过期，闹钟不可开启' : alarmVisualOn ? '关闭闹钟' : '开启闹钟'"
          @pointerdown.stop
          @click.prevent.stop="emit('toggle-reminder', memo.id)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3l4-3.5v12l-4-3.5H4z" /><path v-if="alarmVisualOn" d="M14.8 9.2a4.4 4.4 0 0 1 0 5.6M17.4 6.8a7.7 7.7 0 0 1 0 10.4" /><path v-else d="m15 9 5.2 6M20.2 9 15 15" /></svg>
        </button>
        <button
          type="button"
          class="complete-button"
          :class="{ completed: memo.status === 'completed' }"
          :disabled="props.completing"
          :aria-pressed="memo.status === 'completed'"
          :aria-label="memo.status === 'completed' ? '重新打开备忘录' : '标记为已完成'"
          :title="memo.status === 'completed' ? '重新打开' : '标记为已完成'"
          @pointerdown.stop
          @click.prevent.stop="emit('toggle-complete', memo.id)"
        >
          {{ props.completing ? (memo.status === 'completed' ? '重启中…' : '完成中…') : (memo.status === 'completed' ? '重启' : '完成') }}
        </button>
      </div>
    </div>
  </RouterLink>
</template>

<style scoped>
.memo-card { position: relative; display: block; padding: 15px 17px; color: inherit; text-decoration: none; border-radius: 22px; transition: box-shadow .22s ease, border-color .22s ease, transform .22s cubic-bezier(.2, .8, .2, 1); touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; -webkit-user-drag: none; }
.memo-card.drag-ready { border-color: rgba(79, 140, 255, .46) !important; box-shadow: 0 14px 34px rgba(79, 140, 255, .22); transform: translateY(-2px) scale(1.012); }
.memo-card.drag-ready, .memo-card.dragging { touch-action: none; }
.memo-card.category-open, .memo-card.repeat-open { z-index: 45; }
.complete-button { display: inline-flex; align-items: center; justify-content: center; min-width: 42px; min-height: 27px; height: auto; padding: 0 9px; border: 1px solid rgba(16, 155, 128, .32); border-radius: 999px; background: rgba(16, 155, 128, .1); color: #0f9b82; font-size: calc(11px * var(--font-scale-caption)); font-weight: 650; line-height: 1; cursor: pointer; white-space: nowrap; transition: transform .15s ease, background .15s ease, color .15s ease, opacity .15s ease; }
.complete-button.completed { border-color: #169b7f; background: #169b7f; color: #fff; box-shadow: 0 4px 10px rgba(16, 155, 128, .24); }
.complete-button:active { transform: scale(.9); }
.complete-button:disabled { opacity: .55; cursor: wait; }
.alarm-button { display: grid; place-items: center; width: 27px; height: 27px; padding: 0; border: 1px solid transparent; border-radius: 999px; background: var(--control-bg); color: var(--color-muted); cursor: pointer; transition: transform .15s ease, background .15s ease, color .15s ease, opacity .15s ease; }
.alarm-button svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.alarm-button.active { border-color: rgba(217, 119, 6, .24); background: rgba(245, 158, 11, .14); color: #d97706; }
.alarm-button:active { transform: scale(.9); }
.alarm-button:disabled { opacity: .55; cursor: wait; }
.alarm-button.locked:disabled { background: var(--control-bg); color: var(--color-muted); opacity: .5; cursor: not-allowed; }
.delete-button { display: grid; place-items: center; width: 27px; height: 27px; border: 0; border-radius: 10px; background: var(--danger-surface); color: var(--danger); cursor: pointer; transition: transform .15s ease, filter .15s ease; }
.delete-button:active { transform: scale(.9); }
.delete-button svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.memo-card.dragging { z-index: 38; opacity: .94; box-shadow: 0 16px 36px rgba(79,140,255,.28); transition: none; will-change: transform; }
.memo-card.drop-target:not(.dragging) { border-color: rgba(79, 110, 247, .48) !important; box-shadow: 0 0 0 2px rgba(79, 110, 247, .12), var(--glass-shadow); }
.memo-card.completed { opacity: .72; }
.memo-card.pinned { border-color: rgba(79,140,255,.35) !important; }
.memo-card.selectable { cursor: pointer; }
.memo-card.selected { border-color: rgba(79, 110, 247, .62) !important; box-shadow: 0 0 0 2px rgba(79, 110, 247, .16), var(--glass-shadow); }
.memo-card.upcoming, .memo-card.due-now { isolation: isolate; background: var(--upcoming-surface) !important; border-color: var(--upcoming-border) !important; }
.memo-card.upcoming::after { position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: radial-gradient(circle at 18% 22%, rgba(255, 72, 90, .9), rgba(216, 48, 68, .62) 58%, rgba(190, 38, 58, .45)); content: ""; opacity: .06; pointer-events: none; }
.memo-card.pulse-slow { --urgency-pulse-duration: 2s; animation: upcomingPulse var(--urgency-pulse-duration) ease-in-out infinite; }
.memo-card.pulse-slow::after { animation: upcomingSurfacePulse var(--urgency-pulse-duration) ease-in-out infinite; }
.memo-card.pulse-fast { --urgency-pulse-duration: 1s; animation: upcomingPulse var(--urgency-pulse-duration) ease-in-out infinite; }
.memo-card.pulse-fast::after { animation: upcomingSurfacePulse var(--urgency-pulse-duration) ease-in-out infinite; }
.memo-card.imminent { box-shadow: 0 14px 38px var(--upcoming-glow), 0 0 0 2px rgba(214, 66, 79, .16); }
.memo-card.imminent::after, .memo-card.due-now::after { position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: radial-gradient(circle at 18% 22%, rgba(255, 72, 90, .9), rgba(216, 48, 68, .62) 58%, rgba(190, 38, 58, .45)); content: ""; opacity: .42; pointer-events: none; }
.memo-card.due-now { box-shadow: 0 14px 38px var(--upcoming-glow), 0 0 0 2px rgba(214, 66, 79, .16); }
.memo-card.overdue { border-color: rgba(180, 138, 96, .32) !important; }
[data-theme="dark"] .memo-card.overdue { border-color: rgba(201, 162, 126, .3) !important; }
@keyframes upcomingPulse {
  0%, 100% { box-shadow: 0 6px 18px rgba(214, 66, 79, .10); }
  50% { box-shadow: 0 14px 38px var(--upcoming-glow), 0 0 0 2px rgba(214, 66, 79, .16); }
}
@keyframes upcomingSurfacePulse {
  0%, 100% { opacity: .05; }
  50% { opacity: .38; }
}
.memo-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.card-title-wrap { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
.select-check { display: grid; place-items: center; flex: 0 0 auto; width: 21px; height: 21px; border: 1.5px solid rgba(100, 116, 139, .42); border-radius: 7px; background: var(--control-bg); color: transparent; transition: background .15s ease, border-color .15s ease, color .15s ease; }
.select-check.active { border-color: var(--accent); background: var(--accent); color: #fff; }
.select-check svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.3; stroke-linecap: round; stroke-linejoin: round; }
.card-tools { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.pin-button { border: 1px solid var(--glass-border); border-radius: 999px; padding: 3px 9px; background: var(--control-bg); color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); font-weight: 500; cursor: pointer; transition: transform .15s ease, background .15s ease; }
.pin-button:active { transform: scale(.94); }
.pin-button:disabled { opacity: .58; cursor: wait; }
.pin-button.active { background: rgba(79,140,255,.16); color: var(--accent); font-weight: 650; }
.pin-button.restore, .pin-button.reopen { background: rgba(16,155,128,.14); color: #0f9b82; font-weight: 650; }
[data-theme="dark"] .pin-button.restore, [data-theme="dark"] .pin-button.reopen { color: #6fd8c4; }
.memo-title { margin: 0; font-size: calc(15px * var(--font-scale-heading)); line-height: 1.4; color: var(--color-ink); }
.completed .memo-title { text-decoration: line-through; }
.memo-reminder-lead { margin: 6px 0 0; color: var(--upcoming-accent); font-size: calc(12px * var(--font-scale-control)); font-weight: 650; line-height: 1.45; }
.memo-time-block { display: flex; flex-direction: column; gap: 3px; margin: 8px 0 0; padding: 7px 10px; border: 1px solid rgba(79, 140, 255, .16); border-radius: 13px; background: rgba(79, 140, 255, .075); box-shadow: inset 3px 0 0 rgba(79, 140, 255, .4); }
.memo-time-row { display: grid; grid-template-columns: 54px minmax(0, 1fr); align-items: center; gap: 8px; min-height: 23px; }
.memo-time-label { color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); font-weight: 600; }
.memo-time-value { color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); font-weight: 650; line-height: 1.4; font-variant-numeric: tabular-nums; }
.memo-time-row.reminder.emphasized .memo-time-label, .memo-time-row.reminder.emphasized .memo-time-value { color: #4f78c9; font-weight: 750; }
.memo-time-row.reminder.inactive .memo-time-value { color: var(--color-muted); font-weight: 500; }
.status-badge { flex: 0 0 auto; padding: 3px 9px; border-radius: 999px; background: rgba(79,140,255,.13); color: var(--accent); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 600; }
.status-badge.done { background: rgba(148,163,184,.2); color: #7c8997; }
.status-badge.hot { background: rgba(214, 66, 79, .16); color: var(--upcoming-accent); }
.status-badge.brown { background: rgba(180,138,96,.16); color: #9a7049; }
.status-badge.deleted { background: rgba(229,107,111,.15); color: #d9534f; }
.memo-footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 27px; margin-top: 10px; }
.memo-footer.passive { min-height: 22px; }
.memo-footer-meta { display: flex; flex: 1 1 auto; align-items: center; gap: 8px; min-width: 0; color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); }
.memo-actions { display: flex; flex: 0 0 auto; align-items: center; gap: 6px; }
.repeat-control { position: relative; flex: none; }
.repeat-trigger { display: inline-flex; align-items: center; justify-content: center; gap: 2px; min-height: 27px; height: auto; padding: 0 9px; border: 1px solid rgba(109, 91, 208, .26); border-radius: 999px; background: linear-gradient(135deg, rgba(109, 91, 208, .15), rgba(75, 151, 225, .11)); color: #6554bf; font-size: calc(10.5px * var(--font-scale-caption)); font-weight: 700; line-height: 1; white-space: nowrap; box-shadow: inset 0 1px 0 rgba(255,255,255,.42); cursor: pointer; transition: transform .15s ease, opacity .15s ease, background .15s ease, box-shadow .15s ease; }
.repeat-trigger:active:not(:disabled) { transform: scale(.94); }
.repeat-trigger:disabled { opacity: .5; cursor: wait; }
.repeat-trigger.inactive:disabled { border-color: rgba(100,116,139,.18); background: rgba(148,163,184,.12); color: var(--color-muted); box-shadow: none; filter: grayscale(.75); opacity: .66; cursor: not-allowed; }
.repeat-trigger svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform .15s ease; }
.repeat-control.open .repeat-trigger { border-color: rgba(109, 91, 208, .36); background: rgba(109, 91, 208, .16); }
.repeat-control.open .repeat-trigger svg { transform: rotate(180deg); }
.repeat-dismiss { position: fixed; inset: 0; z-index: 44; background: transparent; touch-action: none; }
.repeat-menu { position: absolute; right: 0; bottom: calc(100% + 6px); z-index: 46; display: flex; flex-direction: column; gap: 2px; width: 92px; padding: 4px; border: 1px solid rgba(255, 255, 255, .72); border-radius: 12px; background: linear-gradient(145deg, rgba(238, 244, 255, .985), rgba(246, 242, 255, .985) 52%, rgba(234, 248, 247, .985)); box-shadow: 0 12px 28px rgba(38, 52, 96, .22); }
[data-theme="dark"] .repeat-menu { border-color: rgba(255, 255, 255, .14); background: linear-gradient(145deg, rgba(15, 23, 42, .985), rgba(21, 28, 50, .985) 52%, rgba(17, 33, 36, .985)); box-shadow: 0 12px 28px rgba(0, 0, 0, .45); }
.repeat-option { display: flex; align-items: center; justify-content: space-between; gap: 5px; min-height: 30px; padding: 0 7px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--color-ink); font-size: calc(11px * var(--font-scale-caption)); font-weight: 600; cursor: pointer; }
.repeat-option.active { border-color: rgba(109, 91, 208, .24); background: rgba(109, 91, 208, .12); color: #6554bf; font-weight: 750; }
.repeat-option svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.repeat-pop-enter-active, .repeat-pop-leave-active { transition: opacity .13s ease, transform .15s ease; transform-origin: bottom right; }
.repeat-pop-enter-from, .repeat-pop-leave-to { opacity: 0; transform: translateY(4px) scale(.97); }
.memo-footer-meta .category-tag, .memo-footer-meta .category-picker { min-width: 0; max-width: 100%; }
.memo-footer-meta .category-tag { overflow: hidden; white-space: nowrap; }
.category-tag { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,.38); color: var(--color-ink); }
.category-tag.muted { color: var(--color-muted); }
.category-picker { position: relative; display: inline-flex; }
.category-trigger { border: 1px solid rgba(79, 110, 247, .18); font: inherit; cursor: pointer; }
.category-trigger:disabled { opacity: .58; cursor: wait; }
.category-trigger svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform .15s ease; }
.category-trigger .category-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.category-trigger[aria-expanded="true"] svg { transform: rotate(180deg); }
.category-dismiss { position: fixed; inset: 0; z-index: 44; background: transparent; touch-action: none; }
.category-menu { position: absolute; top: calc(100% + 6px); left: 0; z-index: 3; display: flex; flex-direction: column; gap: 2px; width: max-content; min-width: 148px; max-width: min(70vw, 240px); max-height: 188px; padding: 6px; overflow-y: auto; border: 1px solid var(--glass-border); border-radius: 14px; background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 52%, #eaf8f7 100%); box-shadow: 0 12px 28px rgba(38, 52, 96, .2); }
[data-theme="dark"] .category-menu { background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%); }
.category-menu > strong { padding: 3px 6px 4px; color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); font-weight: 600; }
.category-option { display: flex; align-items: center; gap: 7px; min-height: 32px; padding: 5px 7px; border: 0; border-radius: 9px; background: transparent; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); text-align: left; cursor: pointer; }
.category-option:hover { background: rgba(79, 110, 247, .1); }
.category-option.active { background: rgba(79, 110, 247, .1); color: var(--accent); font-weight: 650; }
.category-option-icon { display: grid; place-items: center; flex: none; width: 20px; min-height: 20px; height: auto; border-radius: 6px; background: var(--control-bg); font-size: calc(13px * var(--font-scale-control)); }
.category-option-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.category-check { flex: none; width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.category-empty { padding: 10px 7px; color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); white-space: nowrap; }
.category-pop-enter-active, .category-pop-leave-active { transition: opacity .12s ease, transform .14s ease; transform-origin: top left; }
.category-pop-enter-from, .category-pop-leave-to { opacity: 0; transform: translateY(-4px) scale(.97); }
.priority-text { flex: none; color: #b45309; font-weight: 600; white-space: nowrap; }
[data-theme="dark"] .memo-time-block { border-color: rgba(127, 166, 255, .18); background: rgba(96, 142, 255, .1); box-shadow: inset 3px 0 0 rgba(127, 166, 255, .32); }
[data-theme="dark"] .memo-time-row.reminder.emphasized .memo-time-label, [data-theme="dark"] .memo-time-row.reminder.emphasized .memo-time-value { color: #a9c4f5; }
[data-theme="dark"] .status-badge.done { background: rgba(148,163,184,.18); color: #c2ccda; }
[data-theme="dark"] .status-badge.hot { background: rgba(255, 123, 134, .17); color: var(--upcoming-accent); }
[data-theme="dark"] .status-badge.brown { background: rgba(201,162,126,.15); color: #d9b591; }
[data-theme="dark"] .status-badge.deleted { background: rgba(238,107,115,.16); color: #ffabb0; }
[data-theme="dark"] .complete-button { border-color: rgba(111, 216, 196, .42); background: rgba(16, 155, 128, .16); color: #6fd8c4; }
[data-theme="dark"] .complete-button.completed { border-color: #1aa888; background: #1aa888; color: #fff; }
[data-theme="dark"] .alarm-button.active { color: #fbbf24; background: rgba(245, 158, 11, .17); }
[data-theme="dark"] .repeat-trigger { border-color: rgba(185, 173, 255, .25); background: linear-gradient(135deg, rgba(109, 91, 208, .22), rgba(75, 151, 225, .14)); color: #c9c0ff; box-shadow: inset 0 1px 0 rgba(255,255,255,.08); }
[data-theme="dark"] .repeat-option.active { color: #c8beff; }
[data-theme="dark"] .priority-text { color: #f0b66c; }
@media (prefers-reduced-motion: reduce) { .memo-card.upcoming, .memo-card.upcoming::after { animation: none; } }
</style>
