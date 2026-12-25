<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import type { StatisticsReport } from '@/services';

const presets = [7, 30, 90];
const days = ref(30);
const startDate = ref('');
const endDate = ref('');
const report = ref<StatisticsReport | null>(null);
const loading = ref(false);

const rangeLabel = computed(() => `${startDate.value} 至 ${endDate.value}`);

function toDateInput(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function applyPreset(value: number) {
  days.value = value;
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - value + 1);
  startDate.value = toDateInput(start);
  endDate.value = toDateInput(end);
}

async function load() {
  if (!startDate.value || !endDate.value) return;
  loading.value = true;
  try {
    const start = new Date(`${startDate.value}T00:00:00`).getTime();
    const end = new Date(`${endDate.value}T23:59:59.999`).getTime() + 1;
    report.value = await getServiceRegistry().statistics.report(start, end);
  } finally { loading.value = false; }
}

watch([startDate, endDate], load);
onMounted(() => { applyPreset(30); void load(); });
</script>

<template>
  <section class="statistics-panel">
    <div class="range-buttons">
      <button v-for="value in presets" :key="value" type="button" :class="{ active: days === value }" @click="applyPreset(value)">{{ value }} 天</button>
    </div>
    <div class="date-row">
      <input v-model="startDate" type="date" aria-label="开始日期" />
      <span>至</span>
      <input v-model="endDate" type="date" aria-label="结束日期" />
    </div>
    <p class="range-label">{{ rangeLabel }}</p>
    <div v-if="loading" class="empty">正在统计…</div>
    <template v-else-if="report">
      <div class="summary-grid">
        <div><strong>{{ report.memosCreated }}</strong><span>新建备忘录</span></div>
        <div><strong>{{ report.memosCompleted.length }}</strong><span>完成事项</span></div>
        <div><strong>{{ report.notesCreated.length }}</strong><span>新建便签</span></div>
        <div><strong>{{ report.conversationsCreated }}</strong><span>AI 对话</span></div>
        <div><strong>{{ report.messagesSent }}</strong><span>AI 消息</span></div>
        <div><strong>{{ report.remindersScheduled }}</strong><span>设置提醒</span></div>
      </div>

      <div class="detail-block"><h3>已完成事项</h3><p v-if="!report.memosCompleted.length" class="muted">暂无</p><span v-for="item in report.memosCompleted" :key="item.id" class="line-item">✓ {{ item.title }}</span></div>
      <div class="detail-block"><h3>未完成事项</h3><p v-if="!report.memosPending.length" class="muted">暂无</p><span v-for="item in report.memosPending" :key="item.id" class="line-item">○ {{ item.title }}</span></div>
      <div class="detail-block"><h3>新建便签</h3><p v-if="!report.notesCreated.length" class="muted">暂无</p><span v-for="item in report.notesCreated" :key="item.id" class="line-item">📝 {{ item.title }}</span></div>
      <div class="detail-block"><h3>模型请求次数</h3><p v-if="!report.modelRequests.length" class="muted">暂无记录</p><div v-for="item in report.modelRequests" :key="item.name" class="usage-row"><span>{{ item.name }}</span><strong>{{ item.count }} 次</strong></div></div>
      <div class="detail-block"><h3>智能体路由次数</h3><p v-if="!report.agentRoutes.length" class="muted">暂无记录</p><div v-for="item in report.agentRoutes" :key="item.name" class="usage-row"><span>{{ item.name }}</span><strong>{{ item.count }} 次</strong></div></div>
    </template>
  </section>
</template>

<style scoped>
.range-buttons { display: flex; gap: 8px; margin-bottom: 10px; }
.range-buttons button { border: 1px solid var(--color-line); border-radius: 12px; padding: 7px 13px; background: transparent; color: var(--color-muted); cursor: pointer; }
.range-buttons button.active { border-color: var(--accent); background: var(--accent); color: #fff; }
.date-row { display: flex; align-items: center; gap: 8px; }
.date-row input { flex: 1; min-width: 0; border: 1px solid var(--color-line); border-radius: 10px; padding: 9px 10px; background: transparent; color: var(--color-ink); }
.range-label { margin: 7px 0 13px; color: var(--color-muted); font-size: 11px; }
.empty { padding: 24px; color: var(--color-muted); text-align: center; }
.summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; margin-bottom: 16px; }
.summary-grid div { display: flex; flex-direction: column; gap: 3px; padding: 11px; border: 1px solid var(--color-line); border-radius: 14px; }
.summary-grid strong { color: var(--color-ink); font-size: 22px; }
.summary-grid span { color: var(--color-muted); font-size: 11px; }
.detail-block { padding: 12px 0; border-top: 1px solid var(--color-line); }
.detail-block h3 { margin: 0 0 7px; color: var(--color-ink); font-size: 14px; }
.muted { margin: 0; color: var(--color-muted); font-size: 12px; }
.line-item { display: block; padding: 5px 0; color: var(--color-ink); font-size: 13px; }
.usage-row { display: flex; justify-content: space-between; padding: 6px 0; color: var(--color-ink); font-size: 13px; }
.usage-row strong { color: var(--accent); }
</style>