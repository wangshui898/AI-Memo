<script setup lang="ts">
import { computed, onMounted } from 'vue';
import CategoryNav from '@/components/CategoryNav.vue';
import MemoCard from '@/components/MemoCard.vue';
import { useAppStore } from '@/stores/app';
import { useMemoStore } from '@/stores/memo';
import { usePreferencesStore } from '@/stores/preferences';

const appStore = useAppStore();
const memoStore = useMemoStore();
const preferences = usePreferencesStore();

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
  { label: '全部待办', value: memoStore.stats.allPending, tone: 'navy' },
  { label: '今日待办', value: memoStore.stats.todayPending, tone: 'teal' },
  { label: '即将提醒', value: memoStore.stats.upcomingReminders, tone: 'amber' },
  { label: '已完成', value: memoStore.stats.completed, tone: 'gray' },
]);

const emptyText = computed(() => {
  if (memoStore.search.trim()) return '没有找到匹配的备忘录，换个关键词试试。';
  if (appStore.categoryFilter !== 'all') return '这个分类下还没有备忘录。';
  return '还没有备忘录，点击右下角按钮记下第一件事。';
});

function onSearch(event: Event) {
  void memoStore.setSearch((event.target as HTMLInputElement).value);
}

onMounted(() => {
  void memoStore.initialize();
});
</script>

<template>
  <section class="page memo-home">
    <div class="search-box glass-surface">
      <span class="search-icon" aria-hidden="true">⌕</span>
      <input :value="memoStore.search" type="search" placeholder="搜索标题、正文或分类" aria-label="搜索备忘录" @input="onSearch" />
      <button v-if="memoStore.search" type="button" class="clear-search" aria-label="清空搜索" @click="memoStore.setSearch('')">×</button>
    </div>

    <CategoryNav :categories="visibleCategories" :selected="appStore.categoryFilter" @select="memoStore.setFilter" />

    <div v-if="appStore.databaseError" class="error-banner glass-surface">数据库初始化失败：{{ appStore.databaseError }}</div>
    <div v-else-if="memoStore.error" class="error-banner glass-surface">
      {{ memoStore.error }}
      <button type="button" class="text-button" @click="memoStore.refreshAll()">重试</button>
    </div>

    <div class="stats-grid" aria-label="全局统计">
      <div v-for="item in statCards" :key="item.label" class="stat-card glass-surface" :class="`tone-${item.tone}`">
        <span class="stat-value">{{ item.value }}</span>
        <span class="stat-label">{{ item.label }}</span>
      </div>
    </div>

    <div class="list-heading">
      <span>{{ memoStore.memos.length }} 条备忘录</span>
      <span v-if="memoStore.loading" class="loading-text">同步中…</span>
    </div>

    <div v-if="memoStore.memos.length > 0" class="memo-list">
      <MemoCard v-for="memo in memoStore.memos" :key="memo.id" :memo="memo" />
    </div>
    <div v-else-if="!appStore.databaseError" class="empty-state glass-surface">
      <div class="empty-icon">📝</div>
      <p>{{ emptyText }}</p>
    </div>

    <RouterLink :to="{ name: 'memo-create' }" class="fab" aria-label="新增备忘录">＋</RouterLink>
  </section>
</template>

<style scoped>
.memo-home { padding-top: 14px; padding-bottom: calc(108px + var(--safe-bottom)); }
.search-box { display: flex; align-items: center; gap: 9px; margin-bottom: 10px; padding: 0 15px; border-radius: 22px; }
.search-box:focus-within { box-shadow: 0 10px 28px rgba(79,140,255,.18); }
.search-icon { color: var(--color-muted); font-size: 24px; line-height: 1; }
.search-box input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; padding: 13px 0; color: var(--color-ink); font-size: 15px; }
.clear-search { border: 0; background: transparent; color: var(--color-muted); font-size: 21px; cursor: pointer; }
.error-banner { margin-bottom: 10px; padding: 10px 13px; border-radius: 16px; color: #b42318; font-size: 13px; }
.text-button { border: 0; background: none; color: inherit; text-decoration: underline; cursor: pointer; }
.stats-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 4px 0 14px; }
.stat-card { display: flex; flex-direction: column; justify-content: center; gap: 2px; min-height: 58px; padding: 8px 11px; border-radius: 20px; }
.stat-value { color: var(--color-ink); font-size: 22px; font-weight: 750; line-height: 1.05; }
.stat-label { color: var(--color-muted); font-size: 10.5px; }
.tone-teal .stat-value { color: #32908a; }
.tone-amber .stat-value { color: #d18a2d; }
.tone-gray .stat-value { color: #7c8997; }
.list-heading { display: flex; justify-content: space-between; margin: 0 4px 8px; color: var(--color-muted); font-size: 12px; }
.loading-text { color: var(--accent); }
.memo-list { display: flex; flex-direction: column; gap: 10px; }
.empty-state { padding: 36px 20px; border-radius: 24px; color: var(--color-muted); text-align: center; }
.empty-icon { margin-bottom: 6px; font-size: 30px; }
.empty-state p { margin: 0; font-size: 13px; }
.fab { position: fixed; right: max(20px, calc((100vw - 760px) / 2 + 20px)); bottom: calc(92px + var(--safe-bottom)); z-index: 20; display: grid; place-items: center; width: 56px; height: 56px; border-radius: 20px; background: linear-gradient(135deg, var(--accent), #7c6cff); color: #fff; font-size: 30px; line-height: 1; text-decoration: none; box-shadow: 0 12px 28px rgba(79,140,255,.36); }
@media (max-width: 420px) { .stat-card { padding: 7px 8px; min-height: 54px; } .stat-value { font-size: 20px; } .stat-label { font-size: 10px; } }
</style>