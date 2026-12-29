<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useLongPressReorder } from '@/composables/useLongPressReorder';
import CategoryNav from '@/components/CategoryNav.vue';
import MemoCard from '@/components/MemoCard.vue';
import TopBar from '@/components/TopBar.vue';
import { useAppStore } from '@/stores/app';
import { useMemoStore } from '@/stores/memo';
import { usePreferencesStore } from '@/stores/preferences';
import { useUiStore } from '@/stores/ui';
import { setBackHandler } from '@/utils/backHandler';
import { crossedMemoTimeBoundary } from '@/utils/memoTimeState';
import {
  DEFAULT_MEMO_SORT,
  nextMemoSort,
  sortMemos,
  type MemoSortDirection,
  type MemoSortField,
  type MemoSortState,
} from '@/utils/memoSort';
import { normalizeReminderRepeatRule, type ReminderRepeatRule } from '@/utils/reminderRepeat';

const appStore = useAppStore();
const memoStore = useMemoStore();
const preferences = usePreferencesStore();
const ui = useUiStore();
const listRef = ref<HTMLElement | null>(null);
const completingId = ref<string | null>(null);
const alarmBusyId = ref<string | null>(null);
const categoryBusyId = ref<string | null>(null);
const repeatBusyId = ref<string | null>(null);
const currentTime = ref(Date.now());
const batchMode = ref(false);
const selectedIds = ref<string[]>([]);
const bulkBusy = ref(false);
const sortMenuOpen = ref(false);
const alarmToast = ref('');
const memoSort = ref<MemoSortState>({ ...DEFAULT_MEMO_SORT });
const PAST_ALARM_MESSAGE = '这个备忘录已经过期，闹钟不可再开启，请先调整计划时间。';
let clockTimer: number | null = null;
let disposeBack: (() => void) | null = null;
let alarmToastTimer: number | null = null;

const visibleCategories = computed(() => {
  const all = memoStore.enabledCategories;
  const ordered = preferences.categoryOrder.length
    ? [...all].sort((a, b) => {
        const ai = preferences.categoryOrder.indexOf(a.id);
        const bi = preferences.categoryOrder.indexOf(b.id);
        return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
      })
    : all;
  return ordered.filter((category) => !preferences.hiddenCategories.includes(category.id));
});

const statCards = computed(() => [
  { label: '全部', value: memoStore.stats.allPending, tone: 'all', view: 'pending' as const },
  { label: '今日待办', value: memoStore.stats.todayPending, tone: 'yellow', view: 'today' as const },
  { label: '即将提醒', value: memoStore.stats.upcomingReminders, tone: 'coral', view: 'upcoming' as const },
  { label: '已过期', value: memoStore.stats.overdue, tone: 'brown', view: 'overdue' as const },
  { label: '已完成', value: memoStore.stats.completed, tone: 'gray', view: 'completed' as const },
  { label: '已删除', value: memoStore.stats.deleted, tone: 'red', view: 'deleted' as const },
]);

const listTitle = computed(() => {
  const labels: Record<string, string> = { pending: '全部', today: '今日待办', upcoming: '2 小时内即将提醒', overdue: '已过期', completed: '已完成', deleted: '已删除' };
  return labels[memoStore.smartFilter] ?? '全部';
});

const emptyText = computed(() => {
  if (memoStore.search.trim()) return '没有找到匹配的备忘录，换个关键词试试。';
  if (appStore.categoryFilter !== 'all') return '这个分类下还没有备忘录。';
  return '还没有备忘录，点击右下角按钮记下第一件事。';
});

const allDeletedSelected = computed(() => memoStore.memos.length > 0 && memoStore.memos.every((memo) => selectedIds.value.includes(memo.id)));
const displayedMemos = computed(() => sortMemos(memoStore.memos, memoSort.value));
const sortActive = computed(() => memoSort.value.field !== null);
const sortOptions: Array<{ field: MemoSortField; label: string }> = [
  { field: 'due', label: '到期时间' },
  { field: 'priority', label: '优先级' },
];
const canClearCurrentView = computed(() => {
  if (memoStore.smartFilter === 'overdue') return memoStore.stats.overdue > 0;
  if (memoStore.smartFilter === 'completed') return memoStore.stats.completed > 0;
  return false;
});

watch(() => memoStore.smartFilter, (value) => {
  if (value !== 'deleted' && batchMode.value) exitBatchMode();
  if (value !== 'deleted') selectedIds.value = [];
});
watch(() => memoStore.memos.map((memo) => memo.id), (ids) => {
  if (!batchMode.value) return;
  selectedIds.value = selectedIds.value.filter((id) => ids.includes(id));
});


const { draggingIndex, armedIndex, dropIndex, dragOffsetY, itemOffsets, onPointerDown, onClickCapture } = useLongPressReorder(
  listRef,
  '.memo-card',
  async (from, to) => {
    const ids = memoStore.memos.map((item) => item.id);
    const [moved] = ids.splice(from, 1);
    if (!moved) return;
    ids.splice(to, 0, moved);
    await memoStore.reorderMemos(ids);
  },
  { delay: 600 },
);

async function deleteMemo(id: string) {
  const memo = memoStore.memos.find((item) => item.id === id);
  if (!memo) return;
  if (!(await ui.confirm({ title: '删除备忘录', message: `确定删除“${memo.title}”吗？删除后无法恢复。`, confirmText: '删除', danger: true }))) return;
  await memoStore.deleteMemo(id);
}

function handleReorderPointerDown(event: PointerEvent, index: number) {
  if (batchMode.value || sortActive.value) return;
  onPointerDown(event, index);
}

function cycleMemoSort(field: MemoSortField) {
  memoSort.value = nextMemoSort(memoSort.value, field);
}

function resetMemoSort() {
  memoSort.value = { ...DEFAULT_MEMO_SORT };
}

function sortArrow(field: MemoSortField): string {
  if (memoSort.value.field !== field) return '';
  return memoSort.value.direction === 'asc' ? '↑' : '↓';
}

function sortDirectionLabel(): string {
  const field = memoSort.value.field;
  if (!field) return '';
  const label = sortOptions.find((item) => item.field === field)?.label ?? '';
  const direction: MemoSortDirection = memoSort.value.direction;
  return `${label}${direction === 'asc' ? '升序' : '降序'}`;
}

async function toggleComplete(id: string) {
  if (completingId.value) return;
  const memo = memoStore.memos.find((item) => item.id === id);
  if (!memo || memo.deletedAt) return;
  completingId.value = id;
  memoStore.error = null;
  try {
    if (memo.status === 'completed') await memoStore.reopenMemo(id);
    else await memoStore.completeMemo(id);
  } catch (cause) {
    memoStore.error = cause instanceof Error ? cause.message : '更新完成状态失败。';
  } finally {
    completingId.value = null;
  }
}

async function toggleAlarm(id: string) {
  if (alarmBusyId.value) return;
  const memo = memoStore.memos.find((item) => item.id === id);
  memoStore.error = null;
  const scheduledAt = memo?.scheduledAt ?? null;
  const isPast = scheduledAt !== null && scheduledAt <= Date.now();
  const repeatRule = normalizeReminderRepeatRule(memo?.reminderRepeatRule);
  // 旧版本遗留的过期 scheduled 提醒先真正取消，再给瞬时反馈；不能只提示却留下原生旧任务。
  if (isPast && memo?.reminderStatus === 'scheduled') {
    alarmBusyId.value = id;
    try { await memoStore.toggleMemoAlarm(id); }
    catch { /* 界面仍告知已过期，底层失败由下次恢复流程兜底 */ }
    finally { alarmBusyId.value = null; }
    showAlarmToast(PAST_ALARM_MESSAGE);
    return;
  }
  if (isPast && repeatRule === null) {
    showAlarmToast(PAST_ALARM_MESSAGE);
    return;
  }
  alarmBusyId.value = id;
  try { await memoStore.toggleMemoAlarm(id); }
  catch (cause) {
    const message = cause instanceof Error ? cause.message : '切换闹钟失败。';
    showAlarmToast(message);
  }
  finally { alarmBusyId.value = null; }
}

function showAlarmToast(message: string) {
  alarmToast.value = message;
  if (alarmToastTimer !== null) window.clearTimeout(alarmToastTimer);
  alarmToastTimer = window.setTimeout(() => {
    alarmToast.value = '';
    alarmToastTimer = null;
  }, 2600);
}

async function setCategory(id: string, categoryId: string | null) {
  if (categoryBusyId.value) return;
  categoryBusyId.value = id;
  memoStore.error = null;
  try { await memoStore.updateMemo(id, { categoryId }); }
  catch (cause) { memoStore.error = cause instanceof Error ? cause.message : '修改分类失败。'; }
  finally { categoryBusyId.value = null; }
}

async function setRepeatRule(id: string, repeatRule: ReminderRepeatRule) {
  if (repeatBusyId.value) return;
  repeatBusyId.value = id;
  memoStore.error = null;
  try { await memoStore.setMemoRepeatRule(id, repeatRule); }
  catch (cause) { memoStore.error = cause instanceof Error ? cause.message : '修改提醒频率失败。'; }
  finally { repeatBusyId.value = null; }
}

async function clearCurrentView() {
  if (bulkBusy.value || !canClearCurrentView.value) return;
  const view = memoStore.smartFilter;
  if (view !== 'overdue' && view !== 'completed') return;
  const count = view === 'overdue' ? memoStore.stats.overdue : memoStore.stats.completed;
  const label = view === 'overdue' ? '已过期' : '已完成';
  if (!(await ui.confirm({
    title: `清空${label}`,
    message: `确定将${label}中的 ${count} 条备忘录全部移入已删除吗？之后可以在已删除中恢复或批量永久删除。`,
    confirmText: '一键清空',
    danger: true,
  }))) return;
  bulkBusy.value = true;
  memoStore.error = null;
  try { await memoStore.clearMemosInView(view); }
  catch (cause) { memoStore.error = cause instanceof Error ? cause.message : '清空失败，请重试。'; }
  finally { bulkBusy.value = false; }
}

function enterBatchMode() {
  if (memoStore.smartFilter !== 'deleted' || bulkBusy.value) return;
  batchMode.value = true;
  selectedIds.value = [];
}

function exitBatchMode() {
  batchMode.value = false;
  selectedIds.value = [];
}

function toggleSelection(id: string) {
  if (!batchMode.value) return;
  selectedIds.value = selectedIds.value.includes(id)
    ? selectedIds.value.filter((item) => item !== id)
    : [...selectedIds.value, id];
}

function toggleSelectAll() {
  selectedIds.value = allDeletedSelected.value ? [] : memoStore.memos.map((memo) => memo.id);
}

async function purgeSelected() {
  const ids = [...selectedIds.value];
  if (bulkBusy.value || !ids.length) return;
  if (!(await ui.confirm({
    title: '批量删除',
    message: `将永久删除选中的 ${ids.length} 条备忘录，删除后无法恢复。`,
    confirmText: '永久删除',
    danger: true,
  }))) return;
  bulkBusy.value = true;
  memoStore.error = null;
  try {
    await memoStore.purgeDeletedMemos(ids);
    exitBatchMode();
  } catch (cause) {
    memoStore.error = cause instanceof Error ? cause.message : '批量删除失败，请重试。';
  } finally {
    bulkBusy.value = false;
  }
}

function tickMemoClock() {
  const previous = currentTime.value;
  const current = Date.now();
  currentTime.value = current;
  if (crossedMemoTimeBoundary(previous, current, memoStore.timeWatchlist)) {
    void memoStore.refreshTimeState(current);
  }
}
onMounted(() => {
  disposeBack = setBackHandler(() => {
    if (sortMenuOpen.value) { sortMenuOpen.value = false; return true; }
    if (batchMode.value) { exitBatchMode(); return true; }
    return false;
  });
  clockTimer = window.setInterval(tickMemoClock, 1000);
  void memoStore.resetSmartFilter(false).then(() => memoStore.initialize());
});
onBeforeUnmount(() => {
  disposeBack?.();
  if (clockTimer !== null) window.clearInterval(clockTimer);
  if (alarmToastTimer !== null) window.clearTimeout(alarmToastTimer);
});
</script>

<template>
  <section class="page memo-home">
    <TopBar compact :model-value="memoStore.search" placeholder="搜索标题、正文或分类" @update:model-value="memoStore.setSearch" />

    <CategoryNav :categories="visibleCategories" :selected="appStore.categoryFilter" @select="memoStore.setFilter" />

    <div v-if="appStore.databaseError" class="error-banner glass-surface">数据库初始化失败：{{ appStore.databaseError }}</div>
    <div v-else-if="memoStore.error" class="error-banner glass-surface">
      {{ memoStore.error }}
      <button type="button" class="text-button" @click="memoStore.refreshAll()">重试</button>
    </div>

    <div class="stats-grid" aria-label="当前分类统计">
      <button v-for="item in statCards" :key="item.label" type="button" class="stat-card glass-surface" :class="[`tone-${item.tone}`, { selected: memoStore.smartFilter === item.view }]" @click="memoStore.setSmartFilter(item.view)">
        <span class="stat-value">{{ item.value }}</span>
        <span class="stat-label">{{ item.label }}</span>
      </button>
    </div>

    <div class="list-heading">
      <span class="heading-copy">{{ listTitle }} · {{ memoStore.memos.length }} 条<span v-if="memoStore.loading && !memoStore.initialized" class="loading-text">加载中…</span></span>
      <div class="heading-tools">
        <button
          v-if="canClearCurrentView"
          type="button"
          class="heading-action danger"
          :disabled="bulkBusy"
          @click="clearCurrentView"
        >
          {{ bulkBusy ? '处理中…' : '一键清空' }}
        </button>

        <div v-if="memoStore.smartFilter === 'deleted'" class="heading-actions">
          <button
            v-if="!batchMode"
            type="button"
            class="heading-action"
            :disabled="bulkBusy || memoStore.memos.length === 0"
            @click="enterBatchMode"
          >
            批量处理
          </button>
          <template v-else>
            <button type="button" class="heading-action" :disabled="bulkBusy" @click="toggleSelectAll">
              {{ allDeletedSelected ? '取消全选' : '全选' }}
            </button>
            <button
              type="button"
              class="heading-action danger"
              :disabled="bulkBusy || selectedIds.length === 0"
              @click="purgeSelected"
            >
              {{ bulkBusy ? '处理中…' : `删除（${selectedIds.length}）` }}
            </button>
            <button type="button" class="heading-action" :disabled="bulkBusy" @click="exitBatchMode">完成</button>
          </template>
        </div>

        <div class="sort-control" :class="{ open: sortMenuOpen }">
          <button type="button" class="sort-trigger" :class="{ active: sortActive }" :aria-expanded="sortMenuOpen" aria-haspopup="menu" :aria-label="sortActive ? `筛选和排序，当前：${sortDirectionLabel()}` : '筛选和排序备忘录'" title="筛选和排序" @click.stop="sortMenuOpen = !sortMenuOpen">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4" /><circle cx="8" cy="7" r="2" /><circle cx="15" cy="12" r="2" /></svg>
            <span v-if="sortActive" class="sort-active-dot" aria-hidden="true"></span>
          </button>
          <Teleport to="body">
            <div v-if="sortMenuOpen" class="sort-dismiss" aria-hidden="true" @pointerdown.stop @click.prevent.stop="sortMenuOpen = false"></div>
          </Teleport>
          <Transition name="sort-pop">
            <div v-if="sortMenuOpen" class="sort-menu glass-surface" role="menu" aria-label="排序方式" @click.stop>
              <div class="sort-menu-head"><strong>筛选排序</strong><button v-if="sortActive" type="button" @click="resetMemoSort">恢复默认</button></div>
              <button v-for="option in sortOptions" :key="option.field" type="button" class="sort-option" :class="{ active: memoSort.field === option.field }" role="menuitemradio" :aria-checked="memoSort.field === option.field" @click="cycleMemoSort(option.field)">
                <span class="sort-arrow" :class="{ active: memoSort.field === option.field }">{{ sortArrow(option.field) }}</span>
                <span class="sort-option-copy"><strong>{{ option.label }}</strong></span>
              </button>
              <p class="sort-tip">再点换方向，三次恢复默认</p>
            </div>
          </Transition>
        </div>
      </div>
    </div>

    <div v-if="displayedMemos.length > 0" ref="listRef" class="memo-list" @click.capture="onClickCapture">
      <MemoCard
        v-for="(memo, index) in displayedMemos"
        :key="memo.id"
        :memo="memo"
        :now="currentTime"
        :categories="memoStore.enabledCategories"
        :completing="completingId === memo.id"
        :alarm-busy="alarmBusyId === memo.id"
        :category-busy="categoryBusyId === memo.id"
        :repeat-busy="repeatBusyId === memo.id"
        :reorder-disabled="sortActive"
        :selectable="batchMode && memo.deletedAt !== null"
        :selected="selectedIds.includes(memo.id)"
        :class="{ dragging: draggingIndex === index, 'drag-ready': armedIndex === index, 'drop-target': dropIndex === index && draggingIndex !== null && dropIndex !== draggingIndex }"
        :style="draggingIndex === index ? { transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)` } : itemOffsets[index] !== undefined ? { transform: `translate3d(0, ${itemOffsets[index]}px, 0)` } : undefined"
        @toggle-pin="memoStore.togglePin"
        @toggle-complete="toggleComplete"
        @toggle-reminder="toggleAlarm"
        @set-category="setCategory"
        @set-repeat-rule="setRepeatRule"
        @restore="memoStore.restoreMemo"
        @delete="deleteMemo"
        @select="toggleSelection"
        @pointerdown="handleReorderPointerDown($event, index)"
      />
    </div>
    <div v-else-if="!appStore.databaseError" class="empty-state glass-surface">
      <div class="empty-icon">📝</div>
      <p>{{ emptyText }}</p>
    </div>

    <RouterLink :to="{ name: 'memo-create' }" class="fab" aria-label="新增备忘录">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13" /></svg>
    </RouterLink>
    <!-- 轻提示必须脱离页面节点。Android WebView 中页面级定位上下文可能接管 fixed，导致浮层重新参与排版。 -->
    <Teleport to="body">
      <Transition name="alarm-toast">
        <div v-if="alarmToast" class="alarm-toast" role="status" aria-live="polite">{{ alarmToast }}</div>
      </Transition>
    </Teleport>
  </section>
</template>

<style scoped>
.memo-home { padding-top: calc(var(--safe-top) + 14px); padding-bottom: var(--floating-bottom-space); }
.search-box { display: flex; align-items: center; gap: 9px; margin-bottom: 10px; padding: 0 15px; border-radius: 22px; }
.search-box:focus-within { box-shadow: 0 10px 28px rgba(79,140,255,.18); }
.search-icon { color: var(--color-muted); font-size: calc(24px * var(--font-scale-title)); line-height: 1; }
.search-box input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; padding: 13px 0; color: var(--color-ink); font-size: calc(15px * var(--font-scale-body)); }
.clear-search { border: 0; background: transparent; color: var(--color-muted); font-size: calc(21px * var(--font-scale-title)); cursor: pointer; }
.error-banner { margin-bottom: 10px; padding: 10px 13px; border-radius: 16px; color: #b42318; font-size: calc(13px * var(--font-scale-control)); }
.alarm-toast { position: fixed; top: calc(var(--safe-top) + 72px); left: 50%; z-index: 72; width: max-content; max-width: calc(100vw - 32px); padding: 9px 15px; border: 1px solid rgba(255,255,255,.82); border-radius: 999px; background: linear-gradient(145deg, rgba(238,244,255,.985), rgba(246,242,255,.985) 52%, rgba(234,248,247,.985)); box-shadow: 0 12px 30px rgba(38,52,96,.22); color: #8a5a0a; font-size: calc(12px * var(--font-scale-control)); font-weight: 650; line-height: 1.45; text-align: center; pointer-events: none; transform: translateX(-50%); isolation: isolate; }
[data-theme="dark"] .alarm-toast { border-color: rgba(255,255,255,.14); background: linear-gradient(145deg, rgba(15,23,42,.985), rgba(21,28,50,.985) 52%, rgba(17,33,36,.985)); box-shadow: 0 12px 30px rgba(0,0,0,.42); color: #f5cc7a; }
.alarm-toast-enter-active, .alarm-toast-leave-active { transition: opacity .18s ease, transform .2s cubic-bezier(.2,.8,.2,1); }
.alarm-toast-enter-from, .alarm-toast-leave-to { opacity: 0; transform: translate(-50%, -8px) scale(.96); }
.text-button { border: 0; background: none; color: inherit; text-decoration: underline; cursor: pointer; }
.stats-grid { display: flex; gap: 8px; margin: 0 0 13px; padding: 2px 1px 3px; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
.stats-grid::-webkit-scrollbar { display: none; }
.stat-card { display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: center; gap: 6px; width: auto; min-width: 100px; min-height: 36px; height: auto; padding: 6px 10px; border-radius: 14px !important; }
.stat-value { font-size: calc(17px * var(--font-scale-heading)); font-weight: 750; line-height: 1; letter-spacing: -.2px; }
.stat-label { overflow: hidden; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1; text-overflow: ellipsis; white-space: nowrap; }
.stat-card { border: 1px solid var(--glass-border); cursor: pointer; transition: transform .16s ease, box-shadow .16s ease, border-color .16s ease, background .16s ease; }
.stat-card:active { transform: scale(.97); }
.stat-card.selected { box-shadow: 0 0 0 2px rgba(79,140,255,.35), var(--glass-shadow); transform: translateY(-1px); }
.tone-all .stat-value { color: #182033; }
.tone-all.selected { border-color: #182033 !important; background: #182033 !important; box-shadow: 0 8px 20px rgba(24, 32, 51, .24); }
.tone-all.selected .stat-value, .tone-all.selected .stat-label { color: #fff; }
.tone-yellow .stat-value { color: #d6a600; }
.tone-coral .stat-value { color: var(--upcoming-accent); }
.tone-brown .stat-value { color: #a9825d; }
.tone-gray .stat-value { color: #94a0ac; }
.tone-red .stat-value { color: #d9534f; }
.list-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 8px; min-height: 30px; margin: 0 4px 9px; color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); font-weight: 500; }
.heading-copy { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
.heading-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px; margin-left: auto; }
.heading-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; margin-left: auto; }
.heading-tools .heading-actions { margin-left: 0; }
.heading-action { display: inline-flex; align-items: center; justify-content: center; min-height: 28px; padding: 0 11px; border: 1px solid var(--glass-border); border-radius: 999px; background: var(--glass-bg); color: var(--color-ink); font: inherit; font-size: calc(12px * var(--font-scale-control)); font-weight: 600; line-height: 1; white-space: nowrap; cursor: pointer; transition: transform .15s ease, background .15s ease, opacity .15s ease; }
.heading-action.danger { border-color: rgba(217, 83, 79, .26); background: var(--danger-surface); color: var(--danger); }
.heading-action:active:not(:disabled) { transform: scale(.95); }
.heading-action:disabled { opacity: .45; cursor: default; }
.sort-control { position: relative; flex: none; }
.sort-control.open { z-index: 46; }
.sort-trigger { position: relative; display: grid; place-items: center; width: 30px; height: 28px; padding: 0; border: 1px solid var(--glass-border); border-radius: 10px; background: var(--glass-bg); color: var(--color-muted); cursor: pointer; transition: transform .15s ease, color .15s ease, background .15s ease; }
.sort-trigger:active { transform: scale(.94); }
.sort-trigger.active { border-color: rgba(79, 140, 255, .3); background: rgba(79, 140, 255, .12); color: var(--accent); }
.sort-trigger svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.sort-active-dot { position: absolute; top: 3px; right: 3px; width: 5px; height: 5px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 2px var(--color-bg); }
.sort-dismiss { position: fixed; inset: 0; z-index: 44; background: transparent; touch-action: none; }
.sort-menu { position: absolute; top: calc(100% + 7px); right: 0; z-index: 46; width: min(39vw, 125px); padding: 5px; border: 1px solid rgba(255, 255, 255, .68); border-radius: 14px !important; background: linear-gradient(145deg, rgba(238, 244, 255, .74) 0%, rgba(246, 242, 255, .7) 52%, rgba(234, 248, 247, .74) 100%) !important; box-shadow: 0 14px 32px rgba(30, 45, 82, .2); backdrop-filter: blur(20px) saturate(145%) !important; -webkit-backdrop-filter: blur(20px) saturate(145%) !important; }
[data-theme="dark"] .sort-menu { border-color: rgba(255, 255, 255, .14); background: linear-gradient(145deg, rgba(15, 23, 42, .8) 0%, rgba(21, 28, 50, .76) 52%, rgba(17, 33, 36, .8) 100%) !important; box-shadow: 0 16px 36px rgba(0, 0, 0, .42); }
.sort-menu-head { display: flex; align-items: center; justify-content: space-between; min-height: 30px; padding: 1px 5px 4px 7px; }
.sort-menu-head strong { color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 700; }
.sort-menu-head button { border: 0; border-radius: 8px; background: transparent; padding: 4px 3px; color: var(--accent); font-size: calc(9px * var(--font-scale-caption)); font-weight: 650; cursor: pointer; }
.sort-option { display: grid; grid-template-columns: 22px minmax(0, 1fr); align-items: center; gap: 5px; width: 100%; min-height: 39px; padding: 4px 5px; border: 1px solid transparent; border-radius: 10px; background: transparent; color: var(--color-ink); text-align: left; cursor: pointer; }
.sort-option:active { transform: scale(.985); }
.sort-option.active { border-color: rgba(79, 140, 255, .2); background: rgba(79, 140, 255, .1); }
.sort-arrow { display: grid; place-items: center; width: 22px; min-height: 22px; height: auto; border-radius: 7px; background: var(--control-bg); color: var(--color-muted); font-size: calc(14px * var(--font-scale-body)); font-weight: 750; }
.sort-arrow.active { background: rgba(79, 140, 255, .15); color: var(--accent); }
.sort-option-copy { display: flex; min-width: 0; flex-direction: column; gap: 1px; }
.sort-option-copy strong { font-size: calc(11.5px * var(--font-scale-control)); font-weight: 700; }
.sort-tip { margin: 3px 2px 1px; padding: 5px 6px; border-radius: 8px; background: var(--surface-tint); color: var(--color-muted); font-size: calc(8.5px * var(--font-scale-caption)); line-height: 1.35; text-align: center; }
.sort-pop-enter-active, .sort-pop-leave-active { transition: opacity .15s ease, transform .17s ease; transform-origin: top right; }
.sort-pop-enter-from, .sort-pop-leave-to { opacity: 0; transform: translateY(-5px) scale(.98); }
.loading-text { color: var(--accent); }
.memo-list { display: flex; flex-direction: column; gap: 11px; }
.empty-state { padding: 36px 20px; border-radius: 24px; color: var(--color-muted); text-align: center; }
.empty-icon { margin-bottom: 6px; font-size: calc(30px * var(--font-scale-title)); }
.empty-state p { margin: 0; font-size: calc(13px * var(--font-scale-control)); }
.fab { position: fixed; right: max(18px, calc((100vw - 760px) / 2 + 18px)); bottom: var(--fab-bottom); z-index: 20; display: grid; place-items: center; width: var(--fab-size); height: var(--fab-size); border: 1px solid var(--glass-border); border-radius: 50%; background: var(--glass-bg-strong); color: var(--accent); text-decoration: none; box-shadow: var(--glass-shadow-float), 0 10px 24px rgba(79,110,247,.16); backdrop-filter: blur(var(--glass-blur)) saturate(150%); -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(150%); transition: transform .16s ease, filter .16s ease; }
.fab svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
.fab:active { transform: scale(.92); }
[data-theme="dark"] .tone-yellow .stat-value { color: #f0c75e; }
[data-theme="dark"] .tone-coral .stat-value { color: var(--upcoming-accent); }
[data-theme="dark"] .tone-brown .stat-value { color: #c9a27e; }
[data-theme="dark"] .tone-gray .stat-value { color: #aab6c7; }
[data-theme="dark"] .tone-red .stat-value { color: #f08b8f; }
[data-theme="dark"] .tone-all .stat-value { color: #f8fafc; }
[data-theme="dark"] .tone-all.selected { border-color: #0b1020 !important; background: #0b1020 !important; }
@media (max-width: 420px) { .stat-card { flex-basis: auto; width: auto; min-width: 98px; } }
@media (prefers-reduced-motion: reduce) { .alarm-toast-enter-active, .alarm-toast-leave-active { transition: none; } }
</style>
