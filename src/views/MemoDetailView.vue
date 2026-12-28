<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getServiceRegistry } from '@/services/runtime';
import { useMemoStore } from '@/stores/memo';
import { useUiStore } from '@/stores/ui';
import GlassDateTimePicker from '@/components/GlassDateTimePicker.vue';
import type { Category, Memo } from '@/types/models';
import type { ReminderListItem } from '@/services';
import { formatDateTime, fromDateTimeLocal, priorityLabel, resolveTimezone, toDateTimeLocal } from '@/utils/format';
import { reminderTriggerAt } from '@/utils/reminderTime';
import { setBackHandler } from '@/utils/backHandler';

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
const reminderHighlighted = computed(() => reminder.value?.status === 'scheduled' && reminderDiffers.value);
const reminderOffsetText = computed(() => {
  if (reminder.value?.status !== 'scheduled' || !memo.value) return '';
  if (memo.value.remindBeforeMinutes > 0) return `提前 ${memo.value.remindBeforeMinutes} 分钟提醒`;
  if (memo.value.remindAfterMinutes > 0) return `延后 ${memo.value.remindAfterMinutes} 分钟提醒`;
  return '';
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
  if (current && !options.some((item) => item.id === current.id)) {
    options.unshift(current);
  }
  return options;
});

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
  if (!viewport || !text) {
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

async function loadMemo() {
  loading.value = true;
  try {
    await memoStore.initialize();
    memo.value = await getServiceRegistry().memo.findById(memoId.value);
    reminder.value = memo.value ? await getServiceRegistry().reminder.findByMemoId(memo.value.id).catch(() => null) : null;
    if (!memo.value) {
      error.value = '备忘录不存在或已被删除。';
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载失败。';
  } finally {
    loading.value = false;
  }
  if (memo.value) await refreshTitleOverflow();
}

async function toggleStatus() {
  if (!memo.value || busy.value) {
    return;
  }
  busy.value = true;
  error.value = '';
  try {
    memo.value = memo.value.status === 'completed'
      ? await memoStore.reopenMemo(memo.value.id)
      : await memoStore.completeMemo(memo.value.id);
    reminder.value = memo.value ? await getServiceRegistry().reminder.findByMemoId(memo.value.id).catch(() => null) : null;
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
    const [updated, nextReminder] = await Promise.all([
      getServiceRegistry().memo.findById(id),
      getServiceRegistry().reminder.findByMemoId(id).catch(() => null),
    ]);
    if (updated) memo.value = updated;
    reminder.value = nextReminder;
    await refreshTitleOverflow();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '切换闹钟失败。';
  } finally {
    busy.value = false;
  }
}

async function chooseCategory(categoryId: string | null) {
  categoryMenuOpen.value = false;
  if (!memo.value || busy.value || (memo.value.categoryId ?? null) === categoryId) return;
  busy.value = true;
  error.value = '';
  try {
    const updated = await memoStore.updateMemo(memo.value.id, { categoryId });
    if (!updated) throw new Error('备忘录不存在或已被删除。');
    memo.value = updated;
    await refreshTitleOverflow();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '修改分类失败。';
  } finally {
    busy.value = false;
  }
}

async function changeSchedule(value: string) {
  if (!memo.value || busy.value) return;
  const nextScheduledAt = fromDateTimeLocal(value);
  if (nextScheduledAt === memo.value.scheduledAt) return;
  busy.value = true;
  error.value = '';
  const previousReminder = await getServiceRegistry().reminder.findByMemoId(memo.value.id).catch(() => null);
  let updated: Memo | null = null;
  try {
    updated = await memoStore.updateMemo(memo.value.id, {
      scheduledAt: nextScheduledAt,
      timezone: nextScheduledAt ? resolveTimezone() : null,
    });
    if (!updated) throw new Error('备忘录不存在或已被删除。');
    memo.value = updated;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '修改计划时间失败。';
    busy.value = false;
    return;
  }
  if (previousReminder?.status === 'scheduled') {
    try {
      const triggerAt = nextScheduledAt === null ? 0 : reminderTriggerAt(nextScheduledAt, updated.remindBeforeMinutes, updated.remindAfterMinutes);
      if (nextScheduledAt !== null && triggerAt > Date.now()) {
        await getServiceRegistry().reminder.schedule(updated.id, triggerAt, previousReminder.repeatRule);
      } else {
        await getServiceRegistry().reminder.cancelByMemoId(updated.id);
        if (nextScheduledAt !== null) error.value = '计划时间已更新，但按当前提前提醒计算触发时间已过，原闹钟已关闭。';
      }
    } catch (cause) {
      error.value = `计划时间已更新，但提醒重排失败：${cause instanceof Error ? cause.message : '未知错误'}`;
    }
    await memoStore.refreshAll();
  }
  reminder.value = await getServiceRegistry().reminder.findByMemoId(updated.id).catch(() => null);
  busy.value = false;
}

async function removeMemo() {
  if (!memo.value || busy.value) {
    return;
  }
  if (!(await ui.confirm({ title: '删除备忘录', message: `确定删除“${memo.value.title}”吗？删除后无法恢复。`, confirmText: '删除', danger: true }))) {
    return;
  }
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
    if (categoryMenuOpen.value) { categoryMenuOpen.value = false; return true; }
    return false;
  });
  window.addEventListener('resize', refreshTitleOverflow);
  void loadMemo();
});
onBeforeUnmount(() => {
  disposeBack?.();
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
    <div v-if="reminderWarning" class="reminder-warning">{{ reminderWarning }}。备忘录已保存，可开启权限后重新编辑保存以注册提醒。</div>
    <div v-if="loading" class="card">正在加载…</div>

    <template v-else-if="memo">
      <article class="detail-card" :class="{ completed: memo.status === 'completed' }">
        <div class="title-row">
          <h2 ref="titleViewportRef" class="detail-title-viewport" :aria-label="memo.title">
            <span class="detail-title-track" :class="{ scrolling: titleScrolling }" :style="titleTrackStyle">
              <span ref="titleTextRef" class="detail-title-text">{{ memo.title }}</span>
              <span v-if="titleScrolling" class="detail-title-text" aria-hidden="true">{{ memo.title }}</span>
            </span>
          </h2>
          <div class="title-row-actions">
            <div class="category-picker" :class="{ open: categoryMenuOpen }">
              <button type="button" class="category-trigger" :disabled="busy" :aria-expanded="categoryMenuOpen" aria-haspopup="listbox" aria-label="选择备忘录分类" @click="categoryMenuOpen = !categoryMenuOpen">
                <span class="category-value">
                  <template v-if="category"><span :style="{ color: category.color }">{{ category.icon }}</span>{{ category.name }}</template>
                  <span v-else class="muted">未分类</span>
                </span>
                <svg class="category-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
              </button>
              <div v-if="categoryMenuOpen" class="category-dismiss" @click="categoryMenuOpen = false"></div>
              <Transition name="category-pop">
                <div v-if="categoryMenuOpen" class="category-menu" role="listbox" aria-label="选择分类">
                  <strong>选择分类</strong>
                  <button type="button" class="category-option" :class="{ active: !memo.categoryId }" role="option" :aria-selected="!memo.categoryId" @click="chooseCategory(null)">
                    <span class="category-option-icon">📁</span>
                    <span class="category-option-name">未分类</span>
                    <svg v-if="!memo.categoryId" class="category-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>
                  </button>
                  <button v-for="option in categoryOptions" :key="option.id" type="button" class="category-option" :class="{ active: memo.categoryId === option.id }" role="option" :aria-selected="memo.categoryId === option.id" @click="chooseCategory(option.id)">
                    <span class="category-option-icon" :style="{ color: option.color }">{{ option.icon }}</span>
                    <span class="category-option-name">{{ option.name }}</span>
                    <svg v-if="memo.categoryId === option.id" class="category-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>
                  </button>
                  <span v-if="categoryOptions.length === 0" class="category-empty">暂无其他可用分类</span>
                </div>
              </Transition>
            </div>
            <span class="status-badge" :class="{ done: memo.status === 'completed' }">{{ memo.status === 'completed' ? '已完成' : '待办' }}</span>
            <button v-if="memo.status === 'active'" type="button" class="detail-alarm-button" :class="{ active: alarmActive }" :disabled="busy" :aria-pressed="alarmActive" :aria-label="alarmActive ? '关闭闹钟' : '开启闹钟'" :title="alarmActive ? '关闭闹钟' : '开启闹钟'" @click="toggleReminder">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3l4-3.5v12l-4-3.5H4z" /><path v-if="alarmActive" d="M14.8 9.2a4.4 4.4 0 0 1 0 5.6M17.4 6.8a7.7 7.7 0 0 1 0 10.4" /><path v-else d="m15 9 5.2 6M20.2 9 15 15" /></svg>
            </button>
          </div>
        </div>

        <p v-if="memo.content" class="content">{{ memo.content }}</p>
        <p v-else class="content empty">暂无正文内容</p>

        <dl class="detail-list">
          <template v-if="alarmActive">
            <div class="detail-item time-item">
              <dt>计划时间</dt>
              <dd class="schedule-control">
                <GlassDateTimePicker :model-value="schedulePickerValue" title="修改计划时间" placeholder="未设置" allow-clear compact :disabled="busy" @update:model-value="changeSchedule" />
              </dd>
            </div>
            <div class="detail-item time-item reminder-time-item" :class="{ emphasized: reminderHighlighted, inactive: reminderTime === null }">
              <dt>提醒时间</dt>
              <dd class="reminder-detail-value">
                <span v-if="reminderTime !== null" class="reminder-detail-time">{{ formatDateTime(reminderTime) }}</span>
                <span v-else class="reminder-off">未开启</span>
                <span v-if="reminderOffsetText" class="reminder-lead">{{ reminderOffsetText }}</span>
                <span v-if="reminderTime !== null && reminderStateText" class="reminder-state">{{ reminderStateText }}</span>
              </dd>
            </div>
          </template>
          <div class="detail-item">
            <dt>优先级</dt>
            <dd>{{ priorityLabel(memo.priority) }}</dd>
          </div>
          <div class="detail-item">
            <dt>完成时间</dt>
            <dd>{{ formatDateTime(memo.completedAt) }}</dd>
          </div>
          <div class="detail-item created-time-item">
            <dt>创建时间</dt>
            <dd>{{ formatDateTime(memo.createdAt) }}</dd>
          </div>
        </dl>

      </article>

      <div class="action-grid">
        <button type="button" class="button button-primary" :disabled="busy" @click="toggleStatus">
          {{ memo.status === 'completed' ? '重新打开' : '标记完成' }}
        </button>
        <RouterLink :to="{ name: 'memo-edit', params: { id: memo.id } }" class="button button-secondary">编辑</RouterLink>
        <button type="button" class="button button-secondary" @click="router.push({ name: 'memo' })">返回列表</button>
        <button type="button" class="button button-danger" :disabled="busy" @click="removeMemo">删除</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.detail-page {
  padding-bottom: calc(var(--nav-clearance) + 24px);
}

.detail-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 13px;
}

.detail-header .page-title {
  margin: 0;
}

.back-button {
  width: 36px;
  height: 36px;
  border: 1px solid var(--color-line);
  border-radius: 10px;
  background: var(--color-surface);
  color: var(--color-navy);
  font-size: 28px;
  line-height: 1;
  cursor: pointer;
}

.error-banner {
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px solid #f3c1bc;
  border-radius: 10px;
  background: #fff3f2;
  color: #b42318;
  font-size: 13px;
}

.reminder-warning {
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px solid rgba(217, 119, 6, .24);
  border-radius: 14px;
  background: rgba(255, 247, 224, .78);
  color: #9a5b08;
  font-size: 12px;
  line-height: 1.6;
}

[data-theme="dark"] .reminder-warning {
  border-color: rgba(251, 191, 36, .22);
  background: rgba(180, 83, 9, .18);
  color: #f5cc7a;
}

.detail-card {
  padding: 18px;
  border: 1px solid var(--color-line);
  border-radius: 16px;
  background: var(--color-surface);
}

.detail-card.completed .title-row h2,
.detail-card.completed .content {
  opacity: 0.68;
}

.title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.title-row h2 {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  color: var(--color-navy);
  font-size: 21px;
  line-height: 1.4;
  white-space: nowrap;
}

.detail-title-track { display: inline-flex; align-items: center; max-width: none; vertical-align: top; }
.detail-title-text { display: inline-block; flex: none; white-space: nowrap; }
.detail-title-track.scrolling { animation: detailTitleMarquee var(--title-duration, 8s) linear infinite; will-change: transform; }
.detail-title-track.scrolling .detail-title-text { margin-right: 32px; }
@keyframes detailTitleMarquee {
  0%, 10% { transform: translateX(0); }
  90%, 100% { transform: translateX(var(--title-scroll, 0px)); }
}

.title-row-actions { position: relative; z-index: 2; display: flex; flex: none; align-items: center; gap: 6px; }
.detail-alarm-button { display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 1px solid var(--glass-border); border-radius: 50%; background: var(--control-bg); color: var(--color-muted); cursor: pointer; transition: transform .15s ease, color .15s ease, background .15s ease, border-color .15s ease; }
.detail-alarm-button svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.detail-alarm-button.active { border-color: rgba(217, 119, 6, .26); background: rgba(245, 158, 11, .15); color: #d97706; }
.detail-alarm-button:active:not(:disabled) { transform: scale(.9); }
.detail-alarm-button:disabled { opacity: .5; cursor: wait; }
[data-theme="dark"] .detail-alarm-button.active { color: #fbbf24; background: rgba(245, 158, 11, .18); }

.status-badge {
  flex: 0 0 auto;
  padding: 3px 9px;
  border-radius: 999px;
  background: #e8f3f1;
  color: var(--color-brand);
  font-size: 12px;
  font-weight: 600;
}

.status-badge.done {
  background: #e9edf1;
  color: var(--color-muted);
}

.content {
  margin: 15px 0 0;
  white-space: pre-wrap;
  line-height: 1.75;
}

.content.empty {
  color: var(--color-muted);
  font-size: 13px;
}

.detail-list {
  display: grid;
  gap: 0;
  margin: 18px 0 0;
  border-top: 1px solid var(--color-line);
}

.detail-item {
  display: grid;
  grid-template-columns: 112px 1fr;
  gap: 10px;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--color-line);
  font-size: 13px;
}

.detail-item dt {
  color: var(--color-muted);
}

.detail-item dd {
  margin: 0;
}

.reminder-detail-value { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 8px; min-height: 32px; }
.reminder-detail-time { color: var(--color-ink); font-weight: 650; font-variant-numeric: tabular-nums; }
.reminder-time-item.emphasized .reminder-detail-value { padding: 5px 8px; border-radius: 10px; border: 1px solid rgba(79, 140, 255, .16); background: rgba(79, 140, 255, .075); box-shadow: inset 3px 0 0 rgba(79, 140, 255, .4); }
.reminder-time-item.emphasized .reminder-detail-time { color: #4f78c9; font-weight: 750; }
.reminder-time-item.inactive .reminder-detail-time, .reminder-off { color: var(--color-muted); font-weight: 500; }
.reminder-lead { color: var(--upcoming-accent); font-size: 11.5px; font-weight: 700; }
.reminder-state { padding: 2px 6px; border-radius: 999px; background: var(--control-bg); color: var(--color-muted); font-size: 10px; font-weight: 650; }
.created-time-item { color: var(--color-muted); }
[data-theme="dark"] .reminder-time-item.emphasized .reminder-detail-value { border-color: rgba(127, 166, 255, .18); background: rgba(96, 142, 255, .1); box-shadow: inset 3px 0 0 rgba(127, 166, 255, .32); }
[data-theme="dark"] .reminder-time-item.emphasized .reminder-detail-time { color: #a9c4f5; }

.category-picker {
  position: relative;
  display: inline-flex;
  max-width: 112px;
}

.category-picker.open { z-index: 32; }

.category-trigger {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  height: 27px;
  min-height: 27px;
  padding: 0 8px;
  border: 1px solid rgba(79, 110, 247, .2);
  border-radius: 999px;
  background: rgba(255, 255, 255, .44);
  color: var(--color-ink);
  font: inherit;
  font-size: 10.5px;
  font-weight: 650;
  line-height: 1;
  cursor: pointer;
}

.category-trigger:disabled { cursor: wait; opacity: .65; }
.category-value { display: inline-flex; align-items: center; gap: 4px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.saving-label { flex: none; color: var(--color-muted); font-size: 10.5px; }
.category-chevron { flex: none; width: 13px; height: 13px; fill: none; stroke: var(--color-muted); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform .15s ease; }
.category-trigger[aria-expanded="true"] .category-chevron { transform: rotate(180deg); }
[data-theme="dark"] .category-trigger { border-color: rgba(127, 166, 255, .2); background: rgba(255, 255, 255, .07); }
.category-dismiss { position: fixed; inset: 0; z-index: 1; background: transparent; }
.category-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: max-content;
  min-width: 168px;
  max-width: min(76vw, 236px);
  max-height: 216px;
  padding: 6px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 52%, #eaf8f7 100%);
  box-shadow: 0 12px 28px rgba(38, 52, 96, .2);
}

[data-theme="dark"] .category-menu { background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%); }
.category-menu > strong { padding: 3px 6px 4px; color: var(--color-muted); font-size: 10px; font-weight: 600; }
.category-option { display: flex; align-items: center; gap: 7px; min-height: 32px; padding: 5px 7px; border: 0; border-radius: 9px; background: transparent; color: var(--color-ink); font-size: 12px; text-align: left; cursor: pointer; }
.category-option:hover, .category-option.active { background: rgba(79, 110, 247, .11); }
.category-option.active { color: var(--accent); font-weight: 600; }
.category-option-icon { display: grid; place-items: center; flex: none; width: 20px; height: 20px; border-radius: 6px; background: var(--control-bg); font-size: 13px; }
.category-option-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.category-check { flex: none; width: 14px; height: 14px; fill: none; stroke: var(--accent); stroke-width: 2.1; stroke-linecap: round; stroke-linejoin: round; }
.category-empty { padding: 10px 7px; color: var(--color-muted); font-size: 11px; white-space: nowrap; }
.category-pop-enter-active, .category-pop-leave-active { transition: opacity .12s ease, transform .14s ease; transform-origin: top right; }
.category-pop-enter-from, .category-pop-leave-to { opacity: 0; transform: translateY(-4px) scale(.97); }

@media (prefers-reduced-motion: reduce) {
  .category-chevron, .category-pop-enter-active, .category-pop-leave-active { transition: none; }
  .detail-title-track.scrolling { animation: none; }
}

.muted {
  color: var(--color-muted);
}

.action-grid {
  display: grid;
  grid-template-columns: 1.15fr 0.8fr 1fr 0.72fr;
  gap: 9px;
  margin-top: 14px;
}

.button {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 42px;
  border: 1px solid transparent;
  border-radius: 10px;
  padding: 9px 8px;
  font-size: 13px;
  text-decoration: none;
  cursor: pointer;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.button-primary {
  background: var(--color-brand);
  color: #fff;
}

.button-secondary {
  border-color: var(--color-line);
  background: #fff;
  color: var(--color-ink);
}

.button-danger {
  border-color: #f3c1bc;
  background: #fff5f4;
  color: #b42318;
}
</style>
