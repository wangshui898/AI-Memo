<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useLongPressReorder } from '@/composables/useLongPressReorder';
import CategoryNav from '@/components/CategoryNav.vue';
import MemoCard from '@/components/MemoCard.vue';
import TopBar from '@/components/TopBar.vue';
import { useAppStore } from '@/stores/app';
import { useMemoStore } from '@/stores/memo';
import { usePreferencesStore } from '@/stores/preferences';
import { useUiStore } from '@/stores/ui';
import { crossedMemoTimeBoundary } from '@/utils/memoTimeState';

const appStore = useAppStore();
const memoStore = useMemoStore();
const preferences = usePreferencesStore();
const ui = useUiStore();
const listRef = ref<HTMLElement | null>(null);
const completingId = ref<string | null>(null);
const alarmBusyId = ref<string | null>(null);
const categoryBusyId = ref<string | null>(null);
const currentTime = ref(Date.now());
let clockTimer: number | null = null;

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
  { label: '今日待办', value: memoStore.stats.todayPending, tone: 'yellow', view: 'today' as const },
  { label: '即将提醒', value: memoStore.stats.upcomingReminders, tone: 'coral', view: 'upcoming' as const },
  { label: '已过期', value: memoStore.stats.overdue, tone: 'brown', view: 'overdue' as const },
  { label: '已完成', value: memoStore.stats.completed, tone: 'gray', view: 'completed' as const },
  { label: '已删除', value: memoStore.stats.deleted, tone: 'red', view: 'deleted' as const },
]);

const listTitle = computed(() => {
  const labels: Record<string, string> = { pending: '全部', today: '今日待办', upcoming: '2 小时内即将提醒', overdue: '已过期', completed: '已完成' };
  return labels[memoStore.smartFilter] ?? '全部';
});

const emptyText = computed(() => {
  if (memoStore.search.trim()) return '没有找到匹配的备忘录，换个关键词试试。';
  if (appStore.categoryFilter !== 'all') return '这个分类下还没有备忘录。';
  return '还没有备忘录，点击右下角按钮记下第一件事。';
});


const { draggingIndex, dropIndex, dragOffsetY, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClickCapture } = useLongPressReorder(
  listRef,
  '.memo-card',
  async (from, to) => {
    const ids = memoStore.memos.map((item) => item.id);
    const [moved] = ids.splice(from, 1);
    if (!moved) return;
    ids.splice(to, 0, moved);
    await memoStore.reorderMemos(ids);
  },
);

async function deleteMemo(id: string) {
  const memo = memoStore.memos.find((item) => item.id === id);
  if (!memo) return;
  if (!(await ui.confirm({ title: '删除备忘录', message: `确定删除“${memo.title}”吗？删除后无法恢复。`, confirmText: '删除', danger: true }))) return;
  await memoStore.deleteMemo(id);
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
  alarmBusyId.value = id;
  memoStore.error = null;
  try { await memoStore.toggleMemoAlarm(id); }
  catch (cause) { memoStore.error = cause instanceof Error ? cause.message : '切换闹钟失败。'; }
  finally { alarmBusyId.value = null; }
}

async function setCategory(id: string, categoryId: string) {
  if (categoryBusyId.value) return;
  categoryBusyId.value = id;
  memoStore.error = null;
  try { await memoStore.updateMemo(id, { categoryId }); }
  catch (cause) { memoStore.error = cause instanceof Error ? cause.message : '修改分类失败。'; }
  finally { categoryBusyId.value = null; }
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
  clockTimer = window.setInterval(tickMemoClock, 1000);
  void memoStore.resetSmartFilter(false).then(() => memoStore.initialize());
});
onBeforeUnmount(() => {
  if (clockTimer !== null) window.clearInterval(clockTimer);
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

    <div class="stats-grid" aria-label="全局统计">
      <button v-for="item in statCards" :key="item.label" type="button" class="stat-card glass-surface" :class="[`tone-${item.tone}`, { selected: memoStore.smartFilter === item.view }]" @click="memoStore.setSmartFilter(item.view)">
        <span class="stat-value">{{ item.value }}</span>
        <span class="stat-label">{{ item.label }}</span>
      </button>
    </div>

    <div class="list-heading">
      <span>{{ listTitle }} · {{ memoStore.memos.length }} 条</span>
      <span v-if="memoStore.loading" class="loading-text">同步中…</span>
    </div>

    <div v-if="memoStore.memos.length > 0" ref="listRef" class="memo-list" @click.capture="onClickCapture">
      <MemoCard
        v-for="(memo, index) in memoStore.memos"
        :key="memo.id"
        :memo="memo"
        :now="currentTime"
        :categories="memoStore.enabledCategories"
        :completing="completingId === memo.id"
        :alarm-busy="alarmBusyId === memo.id"
        :category-busy="categoryBusyId === memo.id"
        :class="{ dragging: draggingIndex === index, 'drop-target': dropIndex === index && draggingIndex !== null && dropIndex !== draggingIndex }"
        :style="draggingIndex === index ? { transform: `translateY(${dragOffsetY}px) scale(1.015)` } : undefined"
        @toggle-pin="memoStore.togglePin"
        @toggle-complete="toggleComplete"
        @toggle-reminder="toggleAlarm"
        @set-category="setCategory"
        @restore="memoStore.restoreMemo"
        @delete="deleteMemo"
        @pointerdown="onPointerDown($event, index)"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
      />
    </div>
    <div v-else-if="!appStore.databaseError" class="empty-state glass-surface">
      <div class="empty-icon">📝</div>
      <p>{{ emptyText }}</p>
    </div>

    <RouterLink :to="{ name: 'memo-create' }" class="fab" aria-label="新增备忘录">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13" /></svg>
    </RouterLink>
  </section>
</template>

<style scoped>
.memo-home { padding-top: calc(var(--safe-top) + 14px); padding-bottom: var(--floating-bottom-space); }
.search-box { display: flex; align-items: center; gap: 9px; margin-bottom: 10px; padding: 0 15px; border-radius: 22px; }
.search-box:focus-within { box-shadow: 0 10px 28px rgba(79,140,255,.18); }
.search-icon { color: var(--color-muted); font-size: 24px; line-height: 1; }
.search-box input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; padding: 13px 0; color: var(--color-ink); font-size: 15px; }
.clear-search { border: 0; background: transparent; color: var(--color-muted); font-size: 21px; cursor: pointer; }
.error-banner { margin-bottom: 10px; padding: 10px 13px; border-radius: 16px; color: #b42318; font-size: 13px; }
.text-button { border: 0; background: none; color: inherit; text-decoration: underline; cursor: pointer; }
.stats-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; margin: 4px 0 15px; }
.stat-card { display: flex; flex-direction: column; justify-content: center; gap: 3px; min-height: 60px; padding: 8px 11px; border-radius: 20px; }
.stat-value { font-size: 22px; font-weight: 700; line-height: 1.05; letter-spacing: -.2px; }
.stat-label { color: var(--color-muted); font-size: 10.5px; }
.stat-card { border: 1px solid var(--glass-border); cursor: pointer; transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }
.stat-card:active { transform: scale(.97); }
.stat-card.selected { box-shadow: 0 0 0 2px rgba(79,140,255,.35), var(--glass-shadow); transform: translateY(-1px); }
.tone-yellow .stat-value { color: #d6a600; }
.tone-coral .stat-value { color: var(--upcoming-accent); }
.tone-brown .stat-value { color: #a9825d; }
.tone-gray .stat-value { color: #94a0ac; }
.tone-red .stat-value { color: #d9534f; }
.list-heading { display: flex; justify-content: space-between; margin: 0 4px 9px; color: var(--color-muted); font-size: 12px; font-weight: 500; }
.loading-text { color: var(--accent); }
.memo-list { display: flex; flex-direction: column; gap: 11px; }
.empty-state { padding: 36px 20px; border-radius: 24px; color: var(--color-muted); text-align: center; }
.empty-icon { margin-bottom: 6px; font-size: 30px; }
.empty-state p { margin: 0; font-size: 13px; }
.fab { position: fixed; right: max(18px, calc((100vw - 760px) / 2 + 18px)); bottom: var(--fab-bottom); z-index: 20; display: grid; place-items: center; width: var(--fab-size); height: var(--fab-size); border: 1px solid var(--glass-border); border-radius: 50%; background: var(--glass-bg-strong); color: var(--accent); text-decoration: none; box-shadow: var(--glass-shadow-float), 0 10px 24px rgba(79,110,247,.16); backdrop-filter: blur(var(--glass-blur)) saturate(150%); -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(150%); transition: transform .16s ease, filter .16s ease; }
.fab svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
.fab:active { transform: scale(.92); }
[data-theme="dark"] .tone-yellow .stat-value { color: #f0c75e; }
[data-theme="dark"] .tone-coral .stat-value { color: var(--upcoming-accent); }
[data-theme="dark"] .tone-brown .stat-value { color: #c9a27e; }
[data-theme="dark"] .tone-gray .stat-value { color: #aab6c7; }
[data-theme="dark"] .tone-red .stat-value { color: #f08b8f; }
@media (max-width: 420px) { .stat-card { padding: 7px 8px; min-height: 54px; } .stat-value { font-size: 20px; } .stat-label { font-size: 10px; } }
</style>
