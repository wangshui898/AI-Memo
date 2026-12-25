<script setup lang="ts">
import { computed } from 'vue';
import type { MemoListItem } from '@/services';
import { formatCreatedAt, formatDateTime, priorityLabel } from '@/utils/format';

const props = defineProps<{ memo: MemoListItem }>();

const statusText = computed(() => {
  if (props.memo.status === 'completed') {
    return '已完成';
  }
  if (props.memo.reminderStatus === 'scheduled') {
    return '待提醒';
  }
  if (props.memo.reminderStatus === 'triggered') {
    return '已触发';
  }
  if (props.memo.reminderStatus === 'cancelled') {
    return '提醒已取消';
  }
  if (props.memo.reminderStatus === 'failed') {
    return '提醒失败';
  }
  return '待办';
});

const priorityClass = computed(() => `priority-${props.memo.priority}`);
</script>

<template>
  <RouterLink :to="{ name: 'memo-detail', params: { id: memo.id } }" class="memo-card" :class="{ completed: memo.status === 'completed' }">
    <div class="memo-card-top">
      <h3 class="memo-title">{{ memo.title }}</h3>
      <span class="status-badge" :class="[priorityClass, { done: memo.status === 'completed' }]">{{ statusText }}</span>
    </div>

    <p v-if="memo.content" class="memo-summary">{{ memo.content }}</p>

    <div class="memo-meta">
      <span v-if="memo.categoryName" class="category-tag">
        <span :style="{ color: memo.categoryColor || undefined }">{{ memo.categoryIcon }}</span>
        {{ memo.categoryName }}
      </span>
      <span v-else class="category-tag muted">未分类</span>
      <span v-if="memo.scheduledAt" class="meta-item">计划 {{ formatDateTime(memo.scheduledAt) }}</span>
      <span class="meta-item">创建 {{ formatCreatedAt(memo.createdAt) }}</span>
      <span v-if="memo.priority !== 'normal'" class="meta-item priority-text">{{ priorityLabel(memo.priority) }}</span>
    </div>
  </RouterLink>
</template>

<style scoped>
.memo-card {
  display: block;
  padding: 15px 16px;
  color: inherit;
  text-decoration: none;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 14px;
  box-shadow: 0 1px 2px rgb(23 50 77 / 4%);
}

.memo-card + .memo-card {
  margin-top: 10px;
}

.memo-card.completed {
  opacity: 0.72;
}

.memo-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.memo-title {
  margin: 0;
  font-size: 16px;
  line-height: 1.4;
  color: var(--color-navy);
}

.completed .memo-title {
  text-decoration: line-through;
}

.memo-summary {
  display: -webkit-box;
  margin: 7px 0 10px;
  overflow: hidden;
  color: var(--color-muted);
  font-size: 13px;
  line-height: 1.55;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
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

.status-badge.priority-important:not(.done) {
  background: #fff4dd;
  color: #a16207;
}

.status-badge.priority-urgent:not(.done) {
  background: #fee9e7;
  color: #b42318;
}

.memo-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  color: var(--color-muted);
  font-size: 12px;
}

.category-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--color-bg);
  color: var(--color-ink);
}

.category-tag.muted {
  color: var(--color-muted);
}

.priority-text {
  color: #b45309;
  font-weight: 600;
}
</style>