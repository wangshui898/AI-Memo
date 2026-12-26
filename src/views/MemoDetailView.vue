<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getServiceRegistry } from '@/services/runtime';
import { useMemoStore } from '@/stores/memo';
import { useUiStore } from '@/stores/ui';
import type { Memo } from '@/types/models';
import { formatDateTime, priorityLabel } from '@/utils/format';

const route = useRoute();
const router = useRouter();
const memoStore = useMemoStore();
const ui = useUiStore();
const memo = ref<Memo | null>(null);
const loading = ref(true);
const busy = ref(false);
const error = ref('');
const reminderWarning = computed(() => typeof route.query.reminderWarning === 'string' ? route.query.reminderWarning : '');

const memoId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''));
const category = computed(() => memoStore.categories.find((item) => item.id === memo.value?.categoryId) ?? null);

async function loadMemo() {
  loading.value = true;
  try {
    await memoStore.initialize();
    memo.value = await getServiceRegistry().memo.findById(memoId.value);
    if (!memo.value) {
      error.value = '备忘录不存在或已被删除。';
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载失败。';
  } finally {
    loading.value = false;
  }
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
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '操作失败。';
  } finally {
    busy.value = false;
  }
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

onMounted(loadMemo);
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
          <h2>{{ memo.title }}</h2>
          <span class="status-badge" :class="{ done: memo.status === 'completed' }">{{ memo.status === 'completed' ? '已完成' : '待办' }}</span>
        </div>

        <p v-if="memo.content" class="content">{{ memo.content }}</p>
        <p v-else class="content empty">暂无正文内容</p>

        <dl class="detail-list">
          <div class="detail-item">
            <dt>分类</dt>
            <dd>
              <span v-if="category" class="category-chip">
                <span :style="{ color: category.color }">{{ category.icon }}</span>{{ category.name }}
              </span>
              <span v-else class="muted">未分类</span>
            </dd>
          </div>
          <div class="detail-item">
            <dt>计划执行时间</dt>
            <dd>{{ formatDateTime(memo.scheduledAt) }}</dd>
          </div>
          <div class="detail-item">
            <dt>优先级</dt>
            <dd>{{ priorityLabel(memo.priority) }}</dd>
          </div>
          <div class="detail-item">
            <dt>创建时间</dt>
            <dd>{{ formatDateTime(memo.createdAt) }}</dd>
          </div>
          <div class="detail-item">
            <dt>完成时间</dt>
            <dd>{{ formatDateTime(memo.completedAt) }}</dd>
          </div>
          <div v-if="memo.timezone" class="detail-item">
            <dt>时区</dt>
            <dd>{{ memo.timezone }}</dd>
          </div>
        </dl>

        <div v-if="memo.remarks" class="remarks">
          <div class="remarks-label">备注</div>
          <p>{{ memo.remarks }}</p>
        </div>
      </article>

      <div class="action-grid">
        <button type="button" class="button button-primary" :disabled="busy" @click="toggleStatus">
          {{ memo.status === 'completed' ? '重新打开' : '标记完成' }}
        </button>
        <RouterLink :to="{ name: 'memo-edit', params: { id: memo.id } }" class="button button-secondary">编辑</RouterLink>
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
  margin: 0;
  color: var(--color-navy);
  font-size: 21px;
  line-height: 1.4;
}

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

.category-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--color-bg);
}

.muted {
  color: var(--color-muted);
}

.remarks {
  margin-top: 15px;
  padding: 12px;
  border-radius: 10px;
  background: var(--color-bg);
}

.remarks-label {
  margin-bottom: 4px;
  color: var(--color-muted);
  font-size: 12px;
}

.remarks p {
  margin: 0;
  white-space: pre-wrap;
  font-size: 13px;
  line-height: 1.6;
}

.action-grid {
  display: grid;
  grid-template-columns: 1.3fr 1fr 0.8fr;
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
  padding: 9px 10px;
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
