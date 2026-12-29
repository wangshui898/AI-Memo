<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import GlassDateTimePicker from '@/components/GlassDateTimePicker.vue';
import { getServiceRegistry } from '@/services/runtime';
import { useMemoStore } from '@/stores/memo';
import { useUiStore } from '@/stores/ui';
import type { ReminderListItem } from '@/services';
import type { Category, Memo, MemoPriority } from '@/types/models';
import { formatDateTime, fromDateTimeLocal, resolveTimezone, toDateTimeLocal } from '@/utils/format';
import { firstFutureReminderOccurrence, normalizeReminderRepeatRule, type ReminderRepeatRule } from '@/utils/reminderRepeat';
import { reminderTriggerAt, shiftReminderOffset } from '@/utils/reminderTime';
import { setBackHandler } from '@/utils/backHandler';

const PRIORITY_OPTIONS: Array<{ value: MemoPriority; label: string; hint: string }> = [
  { value: 'normal', label: '普通', hint: '按默认顺序处理' },
  { value: 'important', label: '重要', hint: '优先显示' },
  { value: 'urgent', label: '紧急', hint: '最优先显示' },
];

const route = useRoute();
const router = useRouter();
const memoStore = useMemoStore();
const ui = useUiStore();
const memo = ref<Memo | null>(null);
const reminder = ref<ReminderListItem | null>(null);
const loading = ref(true);
const busy = ref(false);
const error = ref('');
const categoryMenuOpen = ref(false);
const priorityMenuOpen = ref(false);
const titleEditing = ref(false);
const editTitle = ref('');
const titleInputRef = ref<HTMLInputElement | null>(null);
const contentEditing = ref(false);
const editContent = ref('');
const contentInputRef = ref<HTMLTextAreaElement | null>(null);
const titleViewportRef = ref<HTMLElement | null>(null);
const titleTextRef = ref<HTMLElement | null>(null);
const titleScrolling = ref(false);
const titleScrollDistance = ref(0);
const titleScrollDuration = ref(8);
const reminderWarning = computed(() => typeof route.query.reminderWarning === 'string' ? route.query.reminderWarning : '');
const schedulePickerValue = computed(() => memo.value?.scheduledAt ? toDateTimeLocal(memo.value.scheduledAt) : '');
let disposeBack: (() => void) | null = null;

const memoId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''));
const category = computed(() => memoStore.categories.find((item) => item.id === memo.value?.categoryId) ?? null);
const reminderTime = computed(() => {
  if (!memo.value?.scheduledAt) return null;
  return reminder.value?.remindAt ?? null;
});
const reminderDiffers = computed(() => reminderTime.value !== null && memo.value?.scheduledAt != null && reminderTime.value !== memo.value.scheduledAt);
const alarmActive = computed(() => reminder.value?.status === 'scheduled');
const reminderHighlighted = computed(() => alarmActive.value && reminderDiffers.value);
const reminderOffsetText = computed(() => {
  if (!alarmActive.value || !memo.value) return '';
  if (memo.value.remindBeforeMinutes > 0) return `提前 ${memo.value.remindBeforeMinutes} 分钟`;
  if (memo.value.remindAfterMinutes > 0) return `延后 ${memo.value.remindAfterMinutes} 分钟`;
  return '准点提醒';
});
const reminderStateText = computed(() => {
  if (reminder.value?.status === 'cancelled') return '已关闭';
  if (reminder.value?.status === 'failed') return '未注册';
  if (reminder.value?.status === 'triggered') return '已提醒';
  if (reminder.value?.status === 'completed') return '已完成';
  return '';
});
const categoryOptions = computed<Category[]>(() => {
  const options = [...memoStore.enabledCategories];
  const current = category.value;
  if (current && !options.some((item) => item.id === current.id)) options.unshift(current);
  return options;
});
const activePriority = computed(() => PRIORITY_OPTIONS.find((item) => item.value === memo.value?.priority) ?? { value: 'normal' as MemoPriority, label: '普通', hint: '按默认顺序处理' });

const titleTrackStyle = computed<Record<string, string>>(() => {
  const style: Record<string, string> = {};
  if (!titleScrolling.value) return style;
  style['--title-scroll'] = `-${titleScrollDistance.value}px`;
  style['--title-duration'] = `${titleScrollDuration.value}s`;
  return style;
});

async function refreshTitleOverflow(): Promise<void> {
  await nextTick();
  const viewport = titleViewportRef.value;
  const text = titleTextRef.value;
  if (titleEditing.value || !viewport || !text) {
    titleScrolling.value = false;
    return;
  }
  const textWidth = text.getBoundingClientRect().width;
  const overflow = textWidth > viewport.clientWidth + 1;
  titleScrolling.value = overflow;
  if (overflow) {
    const distance = Math.ceil(textWidth + 32);
    titleScrollDistance.value = distance;
    titleScrollDuration.value = Math.max(6, Math.min(26, Math.round(distance / 24)));
  }
}

function nextTriggerAt(scheduledAt: number, beforeMinutes: number, afterMinutes: number, repeatRule: ReminderRepeatRule, now = Date.now()): number | null {
  const raw = reminderTriggerAt(scheduledAt, beforeMinutes, afterMinutes);
  if (!repeatRule) return raw > now ? raw : null;
  return firstFutureReminderOccurrence(raw, repeatRule, now);
}

async function refreshReminder(): Promise<void> {
  reminder.value = memo.value ? await getServiceRegistry().reminder.findByMemoId(memo.value.id).catch(() => null) : null;
}

async function loadMemo() {
  loading.value = true;
  try {
    await memoStore.initialize();
    memo.value = await getServiceRegistry().memo.findById(memoId.value);
    await refreshReminder();
    if (!memo.value) error.value = '备忘录不存在或已被删除。';
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载失败。';
  } finally {
    loading.value = false;
  }
  if (memo.value) await refreshTitleOverflow();
}

async function rescheduleAfterEdit(updated: Memo, previous: ReminderListItem | null): Promise<void> {
  if (previous?.status !== 'scheduled') return;
  if (updated.scheduledAt === null) {
    await getServiceRegistry().reminder.cancelByMemoId(updated.id);
    return;
  }
  const triggerAt = nextTriggerAt(updated.scheduledAt, updated.remindBeforeMinutes, updated.remindAfterMinutes, normalizeReminderRepeatRule(previous.repeatRule));
  if (triggerAt === null) {
    await getServiceRegistry().reminder.cancelByMemoId(updated.id);
    error.value = '修改已保存，但新的提醒时间已经过去，原闹钟已关闭。';
    return;
  }
  await getServiceRegistry().reminder.schedule(updated.id, triggerAt, previous.repeatRule);
}

async function persistMemoPatch(patch: { title?: string; content?: string; categoryId?: string | null; scheduledAt?: number | null; timezone?: string | null; remindBeforeMinutes?: number; remindAfterMinutes?: number; priority?: MemoPriority }, reschedule = false): Promise<boolean> {
  if (!memo.value || busy.value) return false;
  busy.value = true;
  error.value = '';
  const previousReminder = reminder.value;
  let saved = false;
  try {
    const updated = await memoStore.updateMemo(memo.value.id, patch);
    if (!updated) throw new Error('备忘录不存在或已被删除。');
    memo.value = updated;
    saved = true;
    if (reschedule) await rescheduleAfterEdit(updated, previousReminder);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '保存失败。';
    error.value = saved ? `内容已保存，但提醒重排失败：${message}` : message;
  } finally {
    busy.value = false;
    await refreshReminder();
    await refreshTitleOverflow();
  }
  return saved;
}

function closeMenus() {
  categoryMenuOpen.value = false;
  priorityMenuOpen.value = false;
}

async function startTitleEdit() {
  if (!memo.value || busy.value || titleEditing.value) return;
  closeMenus();
  editTitle.value = memo.value.title;
  titleScrolling.value = false;
  titleEditing.value = true;
  await nextTick();
  titleInputRef.value?.focus();
  titleInputRef.value?.select();
}

function isInsideEditor(target: EventTarget | null, selector: string): boolean {
  return target instanceof Element && Boolean(target.closest(selector));
}

function cancelEditOnOutsidePointer(event: PointerEvent) {
  if (titleEditing.value && !isInsideEditor(event.target, '.title-editor')) cancelTitleEdit();
  if (contentEditing.value && !isInsideEditor(event.target, '.content-editor')) cancelContentEdit();
}

function cancelTitleEdit() {
  titleEditing.value = false;
  void refreshTitleOverflow();
}

async function saveTitle() {
  if (!memo.value || busy.value) return;
  const title = editTitle.value.trim();
  if (!title) { error.value = '备忘录标题不能为空。'; return; }
  if (title === memo.value.title) { cancelTitleEdit(); return; }
  if (await persistMemoPatch({ title }, true)) titleEditing.value = false;
}

async function startContentEdit() {
  if (!memo.value || busy.value || contentEditing.value) return;
  closeMenus();
  editContent.value = memo.value.content;
  contentEditing.value = true;
  await nextTick();
  contentInputRef.value?.focus();
}

function cancelContentEdit() {
  contentEditing.value = false;
}

async function saveContent() {
  if (!memo.value || busy.value) return;
  if (editContent.value === memo.value.content) { cancelContentEdit(); return; }
  if (await persistMemoPatch({ content: editContent.value }, true)) contentEditing.value = false;
}

async function toggleStatus() {
  if (!memo.value || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    memo.value = memo.value.status === 'completed'
      ? await memoStore.reopenMemo(memo.value.id)
      : await memoStore.completeMemo(memo.value.id);
    await refreshReminder();
    await refreshTitleOverflow();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '操作失败。';
  } finally {
    busy.value = false;
  }
}

async function toggleReminder() {
  if (!memo.value || memo.value.status !== 'active' || busy.value) return;
  const id = memo.value.id;
  busy.value = true;
  error.value = '';
  try {
    await memoStore.toggleMemoAlarm(id);
    const updated = await getServiceRegistry().memo.findById(id);
    if (updated) memo.value = updated;
    await refreshReminder();
    await refreshTitleOverflow();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '切换闹钟失败。';
  } finally {
    busy.value = false;
  }
}

async function chooseCategory(categoryId: string | null) {
  closeMenus();
  if (!memo.value || busy.value || (memo.value.categoryId ?? null) === categoryId) return;
  await persistMemoPatch({ categoryId });
}

async function choosePriority(priority: MemoPriority) {
  closeMenus();
  if (!memo.value || busy.value || memo.value.priority === priority) return;
  await persistMemoPatch({ priority });
}

async function applySchedule(nextScheduledAt: number | null) {
  if (!memo.value || busy.value || nextScheduledAt === memo.value.scheduledAt) return;
  await persistMemoPatch({
    scheduledAt: nextScheduledAt,
    timezone: nextScheduledAt ? resolveTimezone() : null,
  }, true);
}

async function changeSchedule(value: string) {
  await applySchedule(fromDateTimeLocal(value));
}

async function shiftSchedule(deltaMinutes: number) {
  if (!memo.value?.scheduledAt) return;
  await applySchedule(memo.value.scheduledAt + deltaMinutes * 60_000);
}

async function shiftReminder(deltaMinutes: number) {
  if (!memo.value?.scheduledAt || !alarmActive.value || busy.value) return;
  const repeatRule = normalizeReminderRepeatRule(reminder.value?.repeatRule);
  const { remindBeforeMinutes: beforeMinutes, remindAfterMinutes: afterMinutes } = shiftReminderOffset(
    memo.value.remindBeforeMinutes,
    memo.value.remindAfterMinutes,
    deltaMinutes,
  );
  if (nextTriggerAt(memo.value.scheduledAt, beforeMinutes, afterMinutes, repeatRule) === null) {
    error.value = '调整后的提醒时间已经过去，已保留原来的提醒。';
    return;
  }
  await persistMemoPatch({ remindBeforeMinutes: beforeMinutes, remindAfterMinutes: afterMinutes }, true);
}

async function removeMemo() {
  if (!memo.value || busy.value) return;
  if (!(await ui.confirm({ title: '删除备忘录', message: `确定删除“${memo.value.title}”吗？删除后可在已删除中恢复。`, confirmText: '删除', danger: true }))) return;
  busy.value = true;
  error.value = '';
  try {
    await memoStore.deleteMemo(memo.value.id);
    await router.replace({ name: 'memo' });
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除失败。';
    busy.value = false;
  }
}

onMounted(() => {
  disposeBack = setBackHandler(() => {
    if (categoryMenuOpen.value || priorityMenuOpen.value) { closeMenus(); return true; }
    if (titleEditing.value) { cancelTitleEdit(); return true; }
    if (contentEditing.value) { cancelContentEdit(); return true; }
    return false;
  });
  document.addEventListener('pointerdown', cancelEditOnOutsidePointer, true);
  window.addEventListener('resize', refreshTitleOverflow);
  void loadMemo();
});
onBeforeUnmount(() => {
  disposeBack?.();
  document.removeEventListener('pointerdown', cancelEditOnOutsidePointer, true);
  window.removeEventListener('resize', refreshTitleOverflow);
});
</script>

<template>
  <section class="page detail-page">
    <header class="detail-header">
      <button type="button" class="back-button" aria-label="返回备忘录列表" @click="router.push({ name: 'memo' })">‹</button>
      <h1 class="page-title">备忘录详情</h1>
    </header>

    <div v-if="error" class="error-banner">{{ error }}</div>
    <div v-if="reminderWarning" class="reminder-warning">{{ reminderWarning }}。备忘录已保存，可开启权限后重新注册提醒。</div>
    <div v-if="loading" class="card">正在加载…</div>

    <template v-else-if="memo">
      <article class="detail-card" :class="{ completed: memo.status === 'completed' }">
        <div class="title-row" :class="{ editing: titleEditing }">
          <div v-if="titleEditing" class="title-editor">
            <input ref="titleInputRef" v-model="editTitle" class="inline-edit-field title-input" type="text" maxlength="100" placeholder="输入备忘录标题" :disabled="busy" @keydown.enter.prevent="saveTitle" @keydown.esc.prevent="cancelTitleEdit" />
            <button type="button" class="inline-cancel" :disabled="busy" @click="cancelTitleEdit">取消</button>
            <button type="button" class="inline-save" :disabled="busy" @click="saveTitle">{{ busy ? '保存中…' : '保存' }}</button>
          </div>
          <h2 v-else ref="titleViewportRef" class="detail-title-viewport editable-title" role="button" tabindex="0" :aria-label="`${memo.title}，点击编辑标题`" @click="startTitleEdit" @keydown.enter.self="startTitleEdit">
            <span class="detail-title-track" :class="{ scrolling: titleScrolling }" :style="titleTrackStyle">
              <span ref="titleTextRef" class="detail-title-text">{{ memo.title }}</span>
              <span v-if="titleScrolling" class="detail-title-text" aria-hidden="true">{{ memo.title }}</span>
            </span>
          </h2>
          <div class="title-row-actions">
            <div class="category-picker" :class="{ open: categoryMenuOpen }">
              <button type="button" class="category-trigger" :disabled="busy" :aria-expanded="categoryMenuOpen" aria-haspopup="listbox" aria-label="选择备忘录分类" @click="priorityMenuOpen = false; categoryMenuOpen = !categoryMenuOpen">
                <span class="category-value"><template v-if="category"><span :style="{ color: category.color }">{{ category.icon }}</span>{{ category.name }}</template><span v-else class="muted">未分类</span></span>
                <svg class="category-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
              </button>
              <Transition name="category-pop">
                <div v-if="categoryMenuOpen" class="category-menu" role="listbox" aria-label="选择分类">
                  <strong>选择分类</strong>
                  <button type="button" class="category-option" :class="{ active: !memo.categoryId }" role="option" :aria-selected="!memo.categoryId" @click="chooseCategory(null)"><span class="category-option-icon">📁</span><span class="category-option-name">未分类</span><svg v-if="!memo.categoryId" class="category-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg></button>
                  <button v-for="option in categoryOptions" :key="option.id" type="button" class="category-option" :class="{ active: memo.categoryId === option.id }" role="option" :aria-selected="memo.categoryId === option.id" @click="chooseCategory(option.id)"><span class="category-option-icon" :style="{ color: option.color }">{{ option.icon }}</span><span class="category-option-name">{{ option.name }}</span><svg v-if="memo.categoryId === option.id" class="category-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg></button>
                </div>
              </Transition>
            </div>
            <button v-if="memo.status === 'active'" type="button" class="detail-alarm-button" :class="{ active: alarmActive }" :disabled="busy" :aria-pressed="alarmActive" :aria-label="alarmActive ? '关闭闹钟' : '开启闹钟'" :title="alarmActive ? '关闭闹钟' : '开启闹钟'" @click="toggleReminder">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3l4-3.5v12l-4-3.5H4z" /><path v-if="alarmActive" d="M14.8 9.2a4.4 4.4 0 0 1 0 5.6M17.4 6.8a7.7 7.7 0 0 1 0 10.4" /><path v-else d="m15 9 5.2 6M20.2 9 15 15" /></svg>
            </button>
            <span class="status-badge" :class="{ done: memo.status === 'completed' }">{{ memo.status === 'completed' ? '已完成' : '待办' }}</span>
          </div>
        </div>

        <div v-if="contentEditing" class="content-editor">
          <textarea ref="contentInputRef" v-model="editContent" class="inline-edit-field content-input" rows="6" maxlength="4000" placeholder="写下正文内容…" :disabled="busy" @keydown.esc.prevent="cancelContentEdit" />
          <div class="inline-edit-actions"><button type="button" class="inline-cancel" :disabled="busy" @click="cancelContentEdit">取消</button><button type="button" class="inline-save" :disabled="busy" @click="saveContent">{{ busy ? '保存中…' : '保存' }}</button></div>
        </div>
        <div v-else class="content-view" role="button" tabindex="0" :aria-label="memo.content ? '点击编辑正文' : '暂无正文，点击添加'" @click="startContentEdit" @keydown.enter.self="startContentEdit">
          <p class="content" :class="{ empty: !memo.content }">{{ memo.content || '暂无正文内容，点击添加' }}</p>
          <svg class="content-edit-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 16.5-.8 3.3 3.3-.8L18.8 7.7l-2.5-2.5zM14.8 6.7l2.5 2.5" /></svg>
        </div>

        <div v-if="alarmActive" class="time-card-stack">
          <section class="time-control-card plan-time-card">
            <header class="time-card-head"><span><span class="time-card-icon" aria-hidden="true">🕒</span>计划时间</span><small>每次调整 15 分钟</small></header>
            <div class="time-adjust-row">
              <button type="button" class="time-step" :disabled="busy || !memo.scheduledAt" aria-label="计划时间提前 15 分钟" title="提前 15 分钟" @click="shiftSchedule(-15)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6" /></svg></button>
              <div class="time-value-shell"><GlassDateTimePicker :model-value="schedulePickerValue" title="修改计划时间" placeholder="未设置" :disabled="busy" @update:model-value="changeSchedule" /></div>
              <button type="button" class="time-step" :disabled="busy || !memo.scheduledAt" aria-label="计划时间延后 15 分钟" title="延后 15 分钟" @click="shiftSchedule(15)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6" /></svg></button>
            </div>
          </section>
          <section class="time-control-card reminder-time-card" :class="{ emphasized: reminderHighlighted }">
            <header class="time-card-head"><span><span class="time-card-icon" aria-hidden="true">⏰</span>提醒时间</span><small class="reminder-offset">{{ reminderOffsetText }}</small></header>
            <div class="time-adjust-row">
              <button type="button" class="time-step" :disabled="busy" aria-label="提醒时间提前 15 分钟" title="提前 15 分钟" @click="shiftReminder(-15)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6" /></svg></button>
              <div class="time-value-shell reminder-value-shell"><span class="reminder-detail-time">{{ reminderTime !== null ? formatDateTime(reminderTime) : '未开启' }}</span><span v-if="reminderStateText" class="reminder-state">{{ reminderStateText }}</span></div>
              <button type="button" class="time-step" :disabled="busy" aria-label="提醒时间延后 15 分钟" title="延后 15 分钟" @click="shiftReminder(15)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6" /></svg></button>
            </div>
          </section>
        </div>

        <dl class="detail-list">
          <div class="detail-item priority-item">
            <dt>优先级</dt>
            <dd>
              <div class="priority-picker" :class="{ open: priorityMenuOpen }">
                <button type="button" class="priority-trigger" :class="memo.priority" :disabled="busy" :aria-expanded="priorityMenuOpen" aria-haspopup="listbox" aria-label="选择优先级" @click="categoryMenuOpen = false; priorityMenuOpen = !priorityMenuOpen"><span>{{ activePriority.label }}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg></button>
                <Transition name="category-pop">
                  <div v-if="priorityMenuOpen" class="priority-menu" role="listbox" aria-label="选择优先级">
                    <strong>选择优先级</strong>
                    <button v-for="option in PRIORITY_OPTIONS" :key="option.value" type="button" class="priority-option" :class="[option.value, { active: memo.priority === option.value }]" role="option" :aria-selected="memo.priority === option.value" @click="choosePriority(option.value)"><span class="priority-dot" aria-hidden="true"></span><span><b>{{ option.label }}</b><small>{{ option.hint }}</small></span><svg v-if="memo.priority === option.value" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg></button>
                  </div>
                </Transition>
              </div>
            </dd>
          </div>
          <div class="detail-item"><dt>完成时间</dt><dd>{{ formatDateTime(memo.completedAt) }}</dd></div>
          <div class="detail-item created-time-item"><dt>创建时间</dt><dd>{{ formatDateTime(memo.createdAt) }}</dd></div>
        </dl>
      </article>

      <div class="action-grid">
        <button type="button" class="button button-primary" :disabled="busy" @click="toggleStatus">{{ memo.status === 'completed' ? '重新打开' : '标记完成' }}</button>
        <button type="button" class="button button-secondary" @click="router.push({ name: 'memo' })">返回列表</button>
        <button type="button" class="button button-danger" :disabled="busy" @click="removeMemo">删除</button>
      </div>
    </template>

    <Teleport to="body"><div v-if="categoryMenuOpen || priorityMenuOpen" class="detail-menu-dismiss" aria-hidden="true" @pointerdown.stop @click.prevent.stop="closeMenus"></div></Teleport>
  </section>
</template>

<style scoped>
.detail-page { padding-bottom: calc(var(--nav-clearance) + 24px); }
.detail-header { display: flex; align-items: center; gap: 10px; margin-bottom: 13px; }
.detail-header .page-title { margin: 0; }
.back-button { width: 36px; min-height: 36px; height: auto; border: 1px solid var(--glass-border); border-radius: 12px; background: var(--glass-bg); color: var(--color-navy); font-size: calc(28px * var(--font-scale-title)); line-height: 1; cursor: pointer; box-shadow: var(--glass-shadow); }
.error-banner { margin-bottom: 12px; padding: 10px 12px; border: 1px solid #f3c1bc; border-radius: 14px; background: #fff3f2; color: #b42318; font-size: calc(13px * var(--font-scale-control)); line-height: 1.55; }
[data-theme="dark"] .error-banner { border-color: rgba(238,107,115,.28); background: rgba(127,29,29,.25); color: #ffb4b9; }
.reminder-warning { margin-bottom: 12px; padding: 10px 12px; border: 1px solid rgba(217,119,6,.24); border-radius: 14px; background: rgba(255,247,224,.78); color: #9a5b08; font-size: calc(12px * var(--font-scale-control)); line-height: 1.6; }
[data-theme="dark"] .reminder-warning { border-color: rgba(251,191,36,.22); background: rgba(180,83,9,.18); color: #f5cc7a; }
.detail-card { padding: 17px 15px !important; overflow: visible; }
.detail-card.completed .content { opacity: .68; }
.title-row { display: flex; align-items: center; gap: 6px; padding: 3px 6px; border: 1px solid rgba(79,140,247,.1); border-radius: 14px; background: linear-gradient(135deg, rgba(79,140,255,.075), rgba(160,132,255,.05) 55%, rgba(76,190,177,.04)); box-shadow: inset 0 1px 0 rgba(255,255,255,.42); }
[data-theme="dark"] .title-row { border-color: rgba(127,166,255,.12); background: linear-gradient(135deg, rgba(79,140,255,.09), rgba(142,117,220,.065) 55%, rgba(63,153,145,.05)); box-shadow: inset 0 1px 0 rgba(255,255,255,.055); }
.title-row.editing { align-items: flex-start; flex-wrap: wrap; }
.title-row.editing .title-editor { flex: 1 0 100%; width: 100%; }
.title-row.editing .title-row-actions { margin-left: auto; }
.detail-title-viewport { flex: 1; min-width: 0; margin: 0; overflow: hidden; color: var(--color-navy); font-size: calc(20px * var(--font-scale-title)); font-weight: 750; line-height: 1.45; white-space: nowrap; }
.editable-title { align-self: center; border-radius: 8px; cursor: text; }
.editable-title:focus-visible { outline: 2px solid rgba(79,140,255,.42); outline-offset: 2px; }
.detail-title-track { display: inline-flex; align-items: center; max-width: none; vertical-align: top; }
.detail-title-text { display: inline-block; flex: none; white-space: nowrap; }
.detail-title-track.scrolling { animation: detailTitleMarquee var(--title-duration, 8s) linear infinite; will-change: transform; }
.detail-title-track.scrolling .detail-title-text { margin-right: 32px; }
@keyframes detailTitleMarquee { 0%, 10% { transform: translateX(0); } 90%, 100% { transform: translateX(var(--title-scroll, 0px)); } }
.title-row-actions { position: relative; z-index: 2; display: flex; flex: none; align-items: center; gap: 4px; }
.category-picker { position: relative; display: inline-flex; max-width: 91px; }
.category-trigger { display: inline-flex; align-items: center; gap: 3px; min-width: 0; max-width: 100%; min-height: 29px; height: auto; padding: 0 7px; border: 1px solid rgba(79,110,247,.2); border-radius: 999px; background: var(--control-bg); color: var(--color-ink); font: inherit; font-size: calc(10px * var(--font-scale-caption)); font-weight: 650; line-height: 1; cursor: pointer; }
.category-trigger:disabled { opacity: .55; cursor: wait; }
.category-value { display: inline-flex; align-items: center; gap: 3px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.category-chevron, .priority-trigger svg { flex: none; width: 12px; height: 12px; fill: none; stroke: var(--color-muted); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform .15s ease; }
.category-trigger[aria-expanded="true"] .category-chevron, .priority-trigger[aria-expanded="true"] svg { transform: rotate(180deg); }
.detail-alarm-button { display: grid; place-items: center; flex: none; width: 30px; height: 30px; padding: 0; border: 1px solid var(--glass-border); border-radius: 50%; background: var(--control-bg); color: var(--color-muted); cursor: pointer; transition: transform .15s ease, color .15s ease, background .15s ease, border-color .15s ease; }
.detail-alarm-button svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.detail-alarm-button.active { border-color: rgba(217,119,6,.26); background: rgba(245,158,11,.15); color: #d97706; }
.detail-alarm-button:active:not(:disabled) { transform: scale(.9); }
.detail-alarm-button:disabled { opacity: .5; cursor: wait; }
[data-theme="dark"] .detail-alarm-button.active { color: #fbbf24; background: rgba(245,158,11,.18); }
.status-badge { display: inline-flex; align-items: center; justify-content: center; flex: none; min-height: 29px; height: auto; padding: 0 7px; border-radius: 999px; background: #e8f3f1; color: var(--color-brand); font-size: calc(10.5px * var(--font-scale-caption)); font-weight: 650; white-space: nowrap; }
.status-badge.done { background: #e9edf1; color: var(--color-muted); }
.title-editor { display: flex; flex: 1; align-items: center; gap: 5px; min-width: 0; }
.inline-edit-field { width: 100%; min-width: 0; border: 1px solid rgba(79,140,255,.72); border-radius: 12px; outline: 0; background: rgba(255,255,255,.97); color: #1c2233; caret-color: var(--accent); box-shadow: 0 0 0 3px rgba(79,140,255,.13), inset 0 1px 0 rgba(255,255,255,.82); }
.inline-edit-field:focus { border-color: #4f8cff; box-shadow: 0 0 0 3px rgba(79,140,255,.18), inset 0 1px 0 #fff; }
.inline-edit-field:disabled { opacity: .7; }
.title-input { min-height: 34px; height: auto; padding: 0 9px; font-size: calc(14px * var(--font-scale-body)); font-weight: 650; }
.inline-save, .inline-cancel { display: inline-flex; align-items: center; justify-content: center; flex: none; min-width: 48px; min-height: 32px; height: auto; padding: 0 9px; border: 0; border-radius: 10px; font: inherit; font-size: calc(11px * var(--font-scale-caption)); font-weight: 700; line-height: 1; cursor: pointer; transition: transform .15s ease, opacity .15s ease; }
.inline-save { background: linear-gradient(135deg, #4f8cff, #5f7df3); color: #fff; box-shadow: 0 6px 14px rgba(79,110,247,.24); }
.inline-cancel { border: 1px solid var(--glass-border); background: var(--control-bg); color: var(--color-muted); }
.inline-save:active:not(:disabled), .inline-cancel:active:not(:disabled) { transform: scale(.94); }
.inline-save:disabled, .inline-cancel:disabled { opacity: .5; cursor: wait; }
.content-view { position: relative; min-height: 78px; margin-top: 12px; padding: 11px 34px 11px 12px; border: 1px solid rgba(79,110,247,.12); border-radius: 15px; background: linear-gradient(145deg, rgba(255,255,255,.48), rgba(244,248,255,.3)); cursor: text; transition: border-color .15s ease, background .15s ease; }
.content-view:hover, .content-view:focus-visible { border-color: rgba(79,140,255,.28); background: rgba(255,255,255,.5); outline: 0; }
.content { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; font-size: calc(14px * var(--font-scale-body)); }
.content.empty { color: var(--color-muted); font-size: calc(13px * var(--font-scale-control)); }
.content-edit-mark { position: absolute; top: 10px; right: 10px; width: 15px; height: 15px; fill: none; stroke: var(--color-muted); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; opacity: .55; }
[data-theme="dark"] .content-view { border-color: rgba(127,166,255,.12); background: linear-gradient(145deg, rgba(255,255,255,.055), rgba(127,166,255,.035)); }
.content-editor { display: flex; flex-direction: column; gap: 7px; margin-top: 13px; }
.content-input { display: block; min-height: 112px; max-height: 240px; padding: 10px 11px; resize: vertical; font-size: calc(14px * var(--font-scale-body)); line-height: 1.7; }
.inline-edit-actions { display: flex; justify-content: flex-end; gap: 6px; }
.time-card-stack { display: grid; gap: 9px; margin-top: 14px; }
.time-control-card { min-width: 0; padding: 10px; border: 1px solid rgba(79,140,255,.2); border-radius: 16px; background: linear-gradient(145deg, rgba(232,242,255,.92), rgba(241,238,255,.82) 55%, rgba(232,248,246,.82)); box-shadow: inset 3px 0 0 rgba(79,140,255,.44), 0 5px 14px rgba(38,52,96,.07); }
.time-control-card.reminder-time-card.emphasized { border-color: rgba(79,140,255,.34); background: linear-gradient(145deg, rgba(222,237,255,.96), rgba(236,233,255,.9) 55%, rgba(224,246,244,.9)); box-shadow: inset 3px 0 0 rgba(79,120,201,.66), 0 6px 16px rgba(79,110,247,.12); }
[data-theme="dark"] .time-control-card { border-color: rgba(127,166,255,.2); background: linear-gradient(145deg, rgba(43,63,106,.62), rgba(54,47,93,.56) 55%, rgba(34,71,72,.56)); box-shadow: inset 3px 0 0 rgba(127,166,255,.42), 0 5px 14px rgba(0,0,0,.16); }
.time-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 7px; padding: 0 2px; color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 700; }
.time-card-head > span { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.time-card-icon { flex: none; font-size: calc(14px * var(--font-scale-body)); line-height: 1; }
.time-card-head small { overflow: hidden; color: var(--color-muted); font-size: calc(9.5px * var(--font-scale-caption)); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.time-card-head .reminder-offset { color: var(--upcoming-accent); font-weight: 750; }
[data-theme="dark"] .time-card-head .reminder-offset { color: #ff9aa2; }
.time-adjust-row { display: grid; grid-template-columns: 31px minmax(0, 1fr) 31px; align-items: center; gap: 6px; min-width: 0; }
.time-step { display: grid; place-items: center; width: 31px; height: 38px; padding: 0; border: 1px solid rgba(79,110,247,.2); border-radius: 11px; background: rgba(255,255,255,.54); color: #5577cf; cursor: pointer; transition: transform .15s ease, background .15s ease; }
.time-step svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.time-step:active:not(:disabled) { transform: scale(.9); background: rgba(79,110,247,.16); }
.time-step:disabled { opacity: .4; cursor: wait; }
[data-theme="dark"] .time-step { border-color: rgba(127,166,255,.22); background: rgba(255,255,255,.09); color: #b9cdf7; }
.time-value-shell { display: flex; align-items: center; justify-content: center; gap: 6px; min-width: 0; height: 38px; padding: 0 7px; overflow: hidden; border: 1px solid rgba(79,110,247,.14); border-radius: 12px; background: rgba(255,255,255,.58); box-shadow: inset 0 1px 0 rgba(255,255,255,.55); }
[data-theme="dark"] .time-value-shell { border-color: rgba(127,166,255,.16); background: rgba(255,255,255,.075); box-shadow: inset 0 1px 0 rgba(255,255,255,.08); }
.time-value-shell :deep(.glass-date-trigger) { width: 100%; min-height: 36px; min-height: 36px; height: auto; padding: 0 3px; border: 0; border-radius: 10px; background: transparent; box-shadow: none; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); font-weight: 700; }
.time-value-shell :deep(.glass-date-icon) { display: none; }
.time-value-shell :deep(.glass-date-trigger svg) { width: 14px; height: 14px; }
.reminder-value-shell { justify-content: space-between; padding: 0 9px; }
.reminder-detail-time { min-width: 0; overflow: hidden; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); font-variant-numeric: tabular-nums; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.reminder-state { flex: none; padding: 2px 5px; border-radius: 999px; background: rgba(79,110,247,.1); color: var(--color-muted); font-size: calc(8.5px * var(--font-scale-caption)); font-weight: 650; }
.detail-list { margin: 13px 0 0; border-top: 1px solid var(--color-line); }
.detail-item { display: grid; grid-template-columns: 94px minmax(0, 1fr); gap: 8px; align-items: center; min-height: 43px; padding: 7px 0; border-bottom: 1px solid var(--color-line); font-size: calc(12.5px * var(--font-scale-control)); }
.detail-item dt { color: var(--color-muted); }
.detail-item dd { display: flex; align-items: center; min-width: 0; margin: 0; }
.priority-picker { position: relative; display: inline-flex; max-width: 100%; }
.priority-trigger { display: inline-flex; align-items: center; gap: 5px; min-height: 29px; height: auto; padding: 0 9px; border: 1px solid rgba(79,110,247,.2); border-radius: 999px; background: var(--control-bg); color: var(--color-ink); font: inherit; font-size: calc(11px * var(--font-scale-caption)); font-weight: 700; cursor: pointer; }
.priority-trigger.important { border-color: rgba(217,119,6,.26); background: rgba(245,158,11,.12); color: #b45309; }
.priority-trigger.urgent { border-color: rgba(217,83,79,.24); background: rgba(217,83,79,.12); color: #c2413d; }
.priority-trigger:disabled { opacity: .55; cursor: wait; }
.category-picker.open, .priority-picker.open { z-index: 46; }
.category-menu, .priority-menu { position: absolute; top: calc(100% + 6px); z-index: 2; display: flex; flex-direction: column; gap: 2px; padding: 6px; border: 1px solid var(--glass-border); border-radius: 14px; background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 52%, #eaf8f7 100%); box-shadow: 0 12px 28px rgba(38,52,96,.2); }
.category-menu { right: 0; width: max-content; min-width: 150px; max-width: min(72vw,220px); max-height: 206px; overflow-y: auto; overscroll-behavior: contain; }
.priority-menu { left: 0; width: 174px; }
[data-theme="dark"] .category-menu, [data-theme="dark"] .priority-menu { background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%); }
.category-menu > strong, .priority-menu > strong { padding: 3px 6px 4px; color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); font-weight: 600; }
.category-option { display: flex; align-items: center; gap: 7px; min-height: 32px; padding: 5px 7px; border: 0; border-radius: 9px; background: transparent; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); text-align: left; cursor: pointer; }
.category-option.active { background: rgba(79,110,247,.11); color: var(--accent); font-weight: 650; }
.category-option-icon { display: grid; place-items: center; flex: none; width: 20px; min-height: 20px; height: auto; border-radius: 6px; background: var(--control-bg); font-size: calc(13px * var(--font-scale-control)); }
.category-option-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.category-check, .priority-option > svg { flex: none; width: 13px; height: 13px; fill: none; stroke: var(--accent); stroke-width: 2.1; stroke-linecap: round; stroke-linejoin: round; }
.priority-option { display: grid; grid-template-columns: 10px minmax(0,1fr) 13px; align-items: center; gap: 7px; min-height: 39px; padding: 5px 7px; border: 0; border-radius: 9px; background: transparent; color: var(--color-ink); text-align: left; cursor: pointer; }
.priority-option.active { background: rgba(79,110,247,.11); }
.priority-option > span:nth-child(2) { display: flex; min-width: 0; flex-direction: column; }
.priority-option b { font-size: calc(11.5px * var(--font-scale-control)); }
.priority-option small { color: var(--color-muted); font-size: calc(8.5px * var(--font-scale-caption)); }
.priority-dot { width: 7px; height: 7px; border-radius: 50%; background: #94a3b8; }
.priority-option.important .priority-dot { background: #e9a23b; }
.priority-option.urgent .priority-dot { background: #e0626b; }
.detail-menu-dismiss { position: fixed; inset: 0; z-index: 44; background: transparent; touch-action: none; }
.category-pop-enter-active, .category-pop-leave-active { transition: opacity .12s ease, transform .14s ease; transform-origin: top right; }
.category-pop-enter-from, .category-pop-leave-to { opacity: 0; transform: translateY(-4px) scale(.97); }
.created-time-item { color: var(--color-muted); }
.muted { color: var(--color-muted); }
.action-grid { display: grid; grid-template-columns: 1.15fr 1fr .8fr; gap: 9px; margin-top: 14px; }
.button { display: flex; align-items: center; justify-content: center; min-height: 42px; padding: 9px 10px; border: 1px solid var(--glass-border); border-radius: 14px; font: inherit; font-size: calc(12.5px * var(--font-scale-control)); font-weight: 650; cursor: pointer; box-shadow: var(--glass-shadow); transition: transform .15s ease, opacity .15s ease; }
.button:active:not(:disabled) { transform: scale(.96); }
.button:disabled { cursor: not-allowed; opacity: .6; }
.button-primary { border-color: transparent; background: var(--color-brand); color: #fff; }
.button-secondary { background: var(--glass-bg-strong); color: var(--color-ink); }
.button-danger { border-color: rgba(224,98,107,.25); background: var(--danger-surface); color: var(--danger-ink); }
@media (max-width: 390px) { .detail-title-viewport { font-size: calc(18px * var(--font-scale-heading)); } .category-picker { max-width: 76px; } .title-row-actions { gap: 3px; } .detail-card { padding-left: 12px !important; padding-right: 12px !important; } }
@media (prefers-reduced-motion: reduce) { .category-chevron, .priority-trigger svg, .category-pop-enter-active, .category-pop-leave-active { transition: none; } .detail-title-track.scrolling { animation: none; } }
</style>
