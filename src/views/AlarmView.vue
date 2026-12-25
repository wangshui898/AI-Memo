<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import { reminderBridge } from '@/native/reminderBridge';
import type { ReminderListItem } from '@/services';
import { formatDateTime } from '@/utils/format';

type Filter = 'all' | 'upcoming' | 'triggered' | 'cancelled' | 'completed';

const reminders = ref<ReminderListItem[]>([]);
const filter = ref<Filter>('all');
const permission = ref({ notification: true, exactAlarm: true, batteryOptimization: true });
const loading = ref(true);
const error = ref('');

const tabs: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'upcoming', label: '即将' },
  { id: 'triggered', label: '已触发' },
  { id: 'cancelled', label: '已取消' },
  { id: 'completed', label: '已完成' },
];

const visible = computed(() => {
  if (filter.value === 'all') {
    return reminders.value;
  }
  if (filter.value === 'upcoming') {
    return reminders.value.filter((item) => item.status === 'scheduled' || item.status === 'failed');
  }
  return reminders.value.filter((item) => item.status === filter.value);
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const service = getServiceRegistry().reminder;
    await service.syncTriggered();
    reminders.value = await service.list();
    permission.value = await service.permissionState();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载提醒失败。';
  } finally {
    loading.value = false;
  }
}

async function requestPermission(kind: 'notification' | 'exactAlarm' | 'batteryOptimization') {
  if (kind === 'notification') {
    await reminderBridge.requestNotificationPermission();
  } else if (kind === 'exactAlarm') {
    await reminderBridge.requestExactAlarmPermission();
  } else {
    await reminderBridge.requestIgnoreBatteryOptimizations();
  }
  await load();
}

onMounted(load);
</script>

<template>
  <section class="page alarm-page">
    <h1 class="page-title">闹钟</h1>
    <p class="page-subtitle">原生通知与精确闹钟管理，不用 JS 定时器冒充提醒。</p>

    <div v-if="error" class="error-banner">{{ error }}</div>

    <div class="permission-card">
      <div class="permission-title">系统权限自检</div>
      <div class="permission-row">
        <span>通知权限</span>
        <span :class="permission.notification ? 'ok' : 'warn'">{{ permission.notification ? '已开启' : '未开启' }}</span>
        <button v-if="!permission.notification" type="button" class="button small" @click="requestPermission('notification')">开启</button>
      </div>
      <div class="permission-row">
        <span>精确闹钟</span>
        <span :class="permission.exactAlarm ? 'ok' : 'warn'">{{ permission.exactAlarm ? '已授权' : '未授权' }}</span>
        <button v-if="!permission.exactAlarm" type="button" class="button small" @click="requestPermission('exactAlarm')">授权</button>
      </div>
      <div class="permission-row">
        <span>忽略电池优化</span>
        <span :class="permission.batteryOptimization ? 'ok' : 'warn'">{{ permission.batteryOptimization ? '已忽略' : '未忽略' }}</span>
        <button v-if="!permission.batteryOptimization" type="button" class="button small" @click="requestPermission('batteryOptimization')">设置</button>
      </div>
    </div>

    <div class="filter-tabs">
      <button v-for="tab in tabs" :key="tab.id" type="button" :class="{ active: filter === tab.id }" @click="filter = tab.id">{{ tab.label }}</button>
    </div>

    <div v-if="loading" class="card">正在加载提醒…</div>
    <div v-else-if="visible.length === 0" class="empty">当前筛选下没有提醒。</div>
    <div v-else class="reminder-list">
      <article v-for="item in visible" :key="item.id" class="reminder-row" :class="item.status">
        <div>
          <strong>{{ item.title }}</strong>
          <p>{{ item.content || '无正文' }}</p>
          <span>计划 {{ formatDateTime(item.remindAt) }} · {{ item.timezone }}</span>
        </div>
        <span class="status">{{ item.status }}</span>
      </article>
    </div>
  </section>
</template>

<style scoped>
.alarm-page { padding-bottom: calc(88px + var(--safe-bottom)); }
.error-banner { margin-bottom: 10px; padding: 9px 11px; border: 1px solid #f3c1bc; border-radius: 10px; background: #fff3f2; color: #b42318; font-size: 13px; }
.permission-card { padding: 14px; border: 1px solid var(--color-line); border-radius: 14px; background: #fff; margin-bottom: 14px; }
.permission-title { color: var(--color-navy); font-weight: 700; margin-bottom: 9px; }
.permission-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; font-size: 13px; }
.permission-row span:first-child { flex: 1; color: var(--color-muted); }
.ok { color: var(--color-brand); }
.warn { color: #b45309; }
.button { border: 1px solid var(--color-line); border-radius: 8px; background: #fff; color: var(--color-brand); padding: 5px 9px; cursor: pointer; }
.button.small { font-size: 12px; }
.filter-tabs { display: flex; gap: 7px; margin-bottom: 11px; overflow-x: auto; }
.filter-tabs button { border: 1px solid var(--color-line); border-radius: 999px; background: #fff; color: var(--color-muted); padding: 6px 13px; cursor: pointer; white-space: nowrap; }
.filter-tabs button.active { border-color: var(--color-brand); background: var(--color-brand); color: #fff; }
.empty { padding: 26px 16px; border: 1px dashed var(--color-line); border-radius: 12px; color: var(--color-muted); text-align: center; }
.reminder-list { display: flex; flex-direction: column; gap: 9px; }
.reminder-row { display: flex; justify-content: space-between; gap: 10px; padding: 12px; border: 1px solid var(--color-line); border-radius: 12px; background: #fff; }
.reminder-row strong { color: var(--color-navy); }
.reminder-row p { margin: 4px 0; color: var(--color-muted); font-size: 12px; }
.reminder-row span { color: var(--color-muted); font-size: 12px; }
.reminder-row .status { align-self: center; color: var(--color-brand); font-size: 12px; }
.reminder-row.cancelled, .reminder-row.completed { opacity: 0.7; }
</style>