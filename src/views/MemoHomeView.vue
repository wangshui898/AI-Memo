<script setup lang="ts">
import { computed, onMounted } from 'vue';
import CategoryNav from '@/components/CategoryNav.vue';
import MemoCard from '@/components/MemoCard.vue';
import { useAppStore } from '@/stores/app';
import { useMemoStore } from '@/stores/memo';

const appStore = useAppStore();
const memoStore = useMemoStore();

const statCards = computed(() => [
  { label: '全部待办', value: memoStore.stats.allPending, tone: 'navy' },
  { label: '今日待办', value: memoStore.stats.todayPending, tone: 'teal' },
  { label: '即将提醒', value: memoStore.stats.upcomingReminders, tone: 'amber' },
  { label: '已完成', value: memoStore.stats.completed, tone: 'gray' },
]);

const emptyText = computed(() => {
  if (memoStore.search.trim()) {
    return '没有找到匹配的备忘录，换个关键词试试。';
  }
  if (appStore.categoryFilter !== 'all') {
    return '这个分类下还没有备忘录。';
  }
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
    <header class="home-header">
      <div>
        <h1 class="page-title">备忘录</h1>
        <p class="page-subtitle">把要做的事记下来，本地 SQLite 自动保存。</p>
      </div>
      <span class="local-badge">本地优先</span>
    </header>

    <div v-if="appStore.databaseError" class="error-banner">
      数据库初始化失败：{{ appStore.databaseError }}
    </div>
    <div v-else-if="memoStore.error" class="error-banner">
      {{ memoStore.error }}
      <button type="button" class="text-button" @click="memoStore.refreshAll()">重试</button>
    </div>

    <div class="stats-grid" aria-label="全局统计">
      <div v-for="item in statCards" :key="item.label" class="stat-card" :class="`tone-${item.tone}`">
        <span class="stat-value">{{ item.value }}</span>
        <span class="stat-label">{{ item.label }}</span>
      </div>
    </div>

    <div class="search-box">
      <span class="search-icon" aria-hidden="true">⌕</span>
      <input
        :value="memoStore.search"
        type="search"
        placeholder="搜索标题、正文或分类名称"
        aria-label="搜索备忘录"
        @input="onSearch"
      />
      <button v-if="memoStore.search" type="button" class="clear-search" aria-label="清空搜索" @click="memoStore.setSearch('')">×</button>
    </div>

    <CategoryNav
      :categories="memoStore.enabledCategories"
      :selected="appStore.categoryFilter"
      @select="memoStore.setFilter"
    />

    <div class="list-heading">
      <span>{{ memoStore.memos.length }} 条备忘录</span>
      <span v-if="memoStore.loading" class="loading-text">同步中…</span>
    </div>

    <div v-if="memoStore.memos.length > 0" class="memo-list">
      <MemoCard v-for="memo in memoStore.memos" :key="memo.id" :memo="memo" />
    </div>
    <div v-else-if="!appStore.databaseError" class="empty-state">
      <div class="empty-icon">🗒️</div>
      <p>{{ emptyText }}</p>
    </div>

    <RouterLink :to="{ name: 'memo-create' }" class="fab" aria-label="新增备忘录">＋</RouterLink>
  </section>
</template>

<style scoped>
.memo-home {
  padding-bottom: calc(96px + var(--safe-bottom));
}

.home-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.local-badge {
  margin-top: 5px;
  padding: 4px 9px;
  border-radius: 999px;
  background: #e8f3f1;
  color: var(--color-brand);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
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

.text-button {
  border: 0;
  background: none;
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 14px;
}

.stat-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 11px 10px;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  background: var(--color-surface);
}

.stat-value {
  color: var(--color-navy);
  font-size: 21px;
  font-weight: 700;
  line-height: 1.1;
}

.stat-label {
  color: var(--color-muted);
  font-size: 11px;
}

.tone-teal .stat-value {
  color: var(--color-brand);
}

.tone-amber .stat-value {
  color: #b45309;
}

.tone-gray .stat-value {
  color: var(--color-muted);
}

.search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding: 0 12px;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  background: var(--color-surface);
}

.search-box:focus-within {
  border-color: var(--color-brand);
  box-shadow: 0 0 0 3px rgb(15 118 110 / 10%);
}

.search-icon {
  color: var(--color-muted);
  font-size: 21px;
  line-height: 1;
}

.search-box input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  padding: 11px 0;
  color: var(--color-ink);
}

.clear-search {
  border: 0;
  background: transparent;
  color: var(--color-muted);
  font-size: 20px;
  cursor: pointer;
}

.list-heading {
  display: flex;
  justify-content: space-between;
  margin: 2px 2px 8px;
  color: var(--color-muted);
  font-size: 12px;
}

.loading-text {
  color: var(--color-brand);
}

.memo-list {
  display: flex;
  flex-direction: column;
}

.memo-list :deep(.memo-card + .memo-card) {
  margin-top: 10px;
}

.empty-state {
  padding: 38px 20px;
  border: 1px dashed var(--color-line);
  border-radius: 14px;
  background: rgb(255 255 255 / 55%);
  color: var(--color-muted);
  text-align: center;
}

.empty-icon {
  margin-bottom: 6px;
  font-size: 30px;
}

.empty-state p {
  margin: 0;
  font-size: 13px;
}

.fab {
  position: fixed;
  right: max(20px, calc((100vw - 760px) / 2 + 20px));
  bottom: calc(76px + var(--safe-bottom));
  z-index: 15;
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  border-radius: 50%;
  background: var(--color-brand);
  color: #fff;
  font-size: 30px;
  line-height: 1;
  text-decoration: none;
  box-shadow: 0 8px 20px rgb(15 118 110 / 30%);
}

@media (max-width: 420px) {
  .stat-card {
    padding: 10px 7px;
  }

  .stat-label {
    font-size: 10px;
  }
}
</style>