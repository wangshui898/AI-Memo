<script setup lang="ts">
import { computed } from 'vue';
import type { MemoListItem } from '@/services';
import { formatCreatedAt, formatDateTime, priorityLabel } from '@/utils/format';

const props = defineProps<{ memo: MemoListItem }>();
const emit = defineEmits<{ (event: 'toggle-pin', id: string): void; (event: 'delete', id: string): void; (event: 'restore', id: string): void }>();

const now = Date.now();
const upcoming = computed(() => props.memo.status === 'active' && props.memo.scheduledAt !== null && props.memo.scheduledAt >= now && props.memo.scheduledAt <= now + 2 * 60 * 60 * 1000);
const overdue = computed(() => props.memo.status === 'active' && props.memo.scheduledAt !== null && props.memo.scheduledAt < now);

const statusText = computed(() => {
  if (props.memo.deletedAt) return '已删除';
  if (props.memo.status === 'completed') return '已完成';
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
    class="memo-card"
    :class="{ completed: memo.status === 'completed', deleted: memo.deletedAt !== null, upcoming, overdue, pinned: memo.pinnedAt !== null }"
  >
    <div class="memo-card-top">
      <h3 class="memo-title">{{ memo.title }}</h3>
      <div class="card-tools">
        <button v-if="memo.deletedAt" type="button" class="pin-button restore" aria-label="恢复备忘录" @click.prevent.stop="emit('restore', memo.id)">恢复</button>
        <button v-else type="button" class="pin-button" :class="{ active: memo.pinnedAt !== null }" :aria-label="memo.pinnedAt !== null ? '取消置顶' : '置顶'" @click.prevent.stop="emit('toggle-pin', memo.id)">
          {{ memo.pinnedAt !== null ? '已置顶' : '置顶' }}
        </button>
        <span class="status-badge" :class="{ done: memo.status === 'completed', deleted: memo.deletedAt !== null, hot: upcoming, brown: overdue }">{{ statusText }}</span>
      </div>
    </div>

    <p v-if="memo.content" class="memo-summary">{{ memo.content }}</p>

    <div class="memo-meta">
      <span v-if="memo.categoryName" class="category-tag"><span :style="{ color: memo.categoryColor || undefined }">{{ memo.categoryIcon }}</span>{{ memo.categoryName }}</span>
      <span v-else class="category-tag muted">未分类</span>
      <span v-if="memo.scheduledAt" class="meta-item">计划 {{ formatDateTime(memo.scheduledAt) }}</span>
      <span class="meta-item">创建 {{ formatCreatedAt(memo.createdAt) }}</span>
      <span v-if="memo.priority !== 'normal'" class="meta-item priority-text">{{ priorityLabel(memo.priority) }}</span>
    </div>

    <button v-if="!memo.deletedAt" type="button" class="delete-button" aria-label="删除备忘录" @click.prevent.stop="emit('delete', memo.id)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M7 7l.8 12.5h8.4L17 7M10 10.5v6M14 10.5v6" /></svg>
    </button>
  </RouterLink>
</template>

<style scoped>
.memo-card { position: relative; display: block; padding: 15px 17px; color: inherit; text-decoration: none; border-radius: 22px; transition: box-shadow .25s ease, border-color .25s ease; touch-action: none; user-select: none; }
.delete-button { position: absolute; right: 13px; bottom: 11px; display: grid; place-items: center; width: 28px; height: 28px; border: 0; border-radius: 9px; background: rgba(244,143,152,.14); color: #d9534f; cursor: pointer; }
.delete-button svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.memo-card.dragging { opacity: .55; transform: scale(.985); box-shadow: 0 12px 30px rgba(79,140,255,.24); }
.memo-card.completed { opacity: .72; }
.memo-card.pinned { border-color: rgba(79,140,255,.35) !important; }
.memo-card.upcoming { background: rgba(255, 232, 235, .68) !important; border-color: rgba(244, 143, 152, .42) !important; animation: upcomingPulse 2s ease-in-out infinite; }
.memo-card.overdue { border-color: rgba(180, 138, 96, .32) !important; }
@keyframes upcomingPulse {
  0%, 100% { box-shadow: 0 8px 24px rgba(244, 143, 152, .12); }
  50% { box-shadow: 0 10px 30px rgba(244, 143, 152, .30); }
}
.memo-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.card-tools { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.pin-button { border: 1px solid rgba(255,255,255,.7); border-radius: 999px; padding: 3px 8px; background: rgba(255,255,255,.45); color: var(--color-muted); font-size: 11px; cursor: pointer; }
.pin-button.active { background: rgba(79,140,255,.16); color: var(--accent); font-weight: 650; }
.pin-button.restore { background: rgba(16,155,128,.14); color: #0f9b82; font-weight: 650; }
.memo-title { margin: 0; font-size: 16px; line-height: 1.4; color: var(--color-ink); }
.completed .memo-title { text-decoration: line-through; }
.memo-summary { display: -webkit-box; margin: 7px 0 10px; overflow: hidden; color: var(--color-muted); font-size: 13px; line-height: 1.55; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.status-badge { flex: 0 0 auto; padding: 3px 9px; border-radius: 999px; background: rgba(79,140,255,.13); color: var(--accent); font-size: 11.5px; font-weight: 600; }
.status-badge.done { background: rgba(148,163,184,.2); color: #7c8997; }
.status-badge.hot { background: rgba(244,143,152,.18); color: #c96a73; }
.status-badge.brown { background: rgba(180,138,96,.16); color: #9a7049; }
.status-badge.deleted { background: rgba(229,107,111,.15); color: #d9534f; }
.memo-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding-right: 34px; color: var(--color-muted); font-size: 12px; }
.category-tag { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,.38); color: var(--color-ink); }
.category-tag.muted { color: var(--color-muted); }
.priority-text { color: #b45309; font-weight: 600; }
@media (prefers-reduced-motion: reduce) { .memo-card.upcoming { animation: none; } }
</style>