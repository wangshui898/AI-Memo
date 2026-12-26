<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import TopBar from '@/components/TopBar.vue';
import { getServiceRegistry } from '@/services/runtime';
import { reminderBridge } from '@/native/reminderBridge';
import type { ReminderListItem } from '@/services';
import { formatDateTime } from '@/utils/format';

const reminders = ref<ReminderListItem[]>([]);
const search = ref('');
const visibleReminders = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return reminders.value;
  return reminders.value.filter((item) => item.title.toLowerCase().includes(keyword));
});
const loading = ref(true);
const error = ref('');
const permission = ref({ notification: true, exactAlarm: true, batteryOptimization: true });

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

async function requestPermissions() {
  await reminderBridge.requestNotificationPermission();
  await reminderBridge.requestExactAlarmPermission();
  await reminderBridge.requestIgnoreBatteryOptimizations();
  await load();
}

onMounted(load);
</script>

<template>
  <section class="page alarm-page">
    <TopBar v-model="search" placeholder="搜索闹钟" />
    <div v-if="error" class="alarm-banner glass-surface">{{ error }}</div>
    <button v-if="!permission.notification || !permission.exactAlarm || !permission.batteryOptimization" type="button" class="permission-hint glass-surface" @click="requestPermissions">
      <span>部分提醒权限未开启，点击前往设置</span><span>›</span>
    </button>

    <div v-if="loading" class="alarm-empty glass-surface">正在加载提醒…</div>
    <div v-else-if="visibleReminders.length === 0" class="alarm-empty glass-surface">
      <div>⏰</div>
      <p>还没有设置提醒</p>
    </div>
    <div v-else class="alarm-list">
      <article v-for="item in visibleReminders" :key="item.id" class="alarm-row glass-surface" :class="item.status">
        <div class="alarm-icon">⏰</div>
        <div class="alarm-main">
          <strong>{{ item.title }}</strong>
          <span>{{ formatDateTime(item.remindAt) }} · {{ item.status === 'scheduled' ? '待提醒' : item.status }}</span>
        </div>
        <span class="alarm-status">{{ item.repeatRule ? '重复' : '一次' }}</span>
      </article>
    </div>
  </section>
</template>

<style scoped>
.alarm-page { padding-top: calc(var(--safe-top) + 14px); padding-bottom: calc(var(--nav-clearance) + 24px); }
.alarm-banner { margin-bottom: 10px; padding: 10px 13px; border-radius: 16px; color: #b42318; font-size: 13px; }
.permission-hint { display: flex; justify-content: space-between; width: 100%; margin-bottom: 12px; padding: 10px 13px; border-radius: 16px; color: #b45309; font-size: 12px; cursor: pointer; }
.alarm-empty { padding: 42px 16px; border-radius: 24px; color: var(--color-muted); text-align: center; }
.alarm-empty div { font-size: 32px; margin-bottom: 6px; }
.alarm-empty p { margin: 0; font-size: 13px; }
.alarm-list { display: flex; flex-direction: column; gap: 11px; }
.alarm-row { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 22px; }
.alarm-icon { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 14px; background: rgba(79,140,255,.14); font-size: 21px; }
.alarm-main { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 3px; }
.alarm-main strong { overflow: hidden; color: var(--color-ink); font-size: 15px; text-overflow: ellipsis; white-space: nowrap; }
.alarm-main span { color: var(--color-muted); font-size: 12px; }
.alarm-status { padding: 3px 8px; border-radius: 999px; background: rgba(79,140,255,.13); color: var(--accent); font-size: 11px; }
.alarm-row.triggered { opacity: .75; }
.alarm-row.cancelled, .alarm-row.completed { opacity: .6; }
</style>
