<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import TopBar from '@/components/TopBar.vue';
import { getServiceRegistry } from '@/services/runtime';
import { reminderBridge } from '@/native/reminderBridge';
import type { ReminderListItem } from '@/services';
import type { ReminderStatus } from '@/types/models';
import { formatDateTime } from '@/utils/format';

type PermissionKey = 'notification' | 'exactAlarm' | 'batteryOptimization';

const reminders = ref<ReminderListItem[]>([]);
const search = ref('');
const visibleReminders = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return reminders.value;
  return reminders.value.filter((item) => `${item.title} ${item.content}`.toLowerCase().includes(keyword));
});
const loading = ref(true);
const error = ref('');
const reconcileMessage = ref('');
const permission = ref({ notification: true, exactAlarm: true, batteryOptimization: true });

const requiredPermissions = computed(() => {
  const missing: Array<{ key: PermissionKey; title: string; desc: string }> = [];
  if (!permission.value.notification) missing.push({ key: 'notification', title: '通知权限未开启', desc: '没有通知权限，到点也无法显示提醒' });
  if (!permission.value.exactAlarm) missing.push({ key: 'exactAlarm', title: '精确闹钟权限未开启', desc: '开启后系统才能尽量准时触发提醒' });
  return missing;
});

function statusLabel(status: ReminderStatus): string {
  const labels: Record<ReminderStatus, string> = {
    scheduled: '待提醒',
    triggered: '已触发',
    cancelled: '已取消',
    completed: '已完成',
    failed: '注册失败',
  };
  return labels[status] ?? status;
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const service = getServiceRegistry().reminder;
    await service.syncTriggered();
    const reconciled = await service.reconcile();
    reminders.value = await service.list();
    permission.value = await service.permissionState();
    reconcileMessage.value = reconciled.failed > 0 ? (reconciled.message || `有 ${reconciled.failed} 条提醒尚未注册。`) : '';
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载提醒失败。';
  } finally {
    loading.value = false;
  }
}

async function openPermission(key: PermissionKey) {
  try {
    if (key === 'notification') await reminderBridge.requestNotificationPermission();
    else if (key === 'exactAlarm') await reminderBridge.requestExactAlarmPermission();
    else await reminderBridge.requestIgnoreBatteryOptimizations();
    // Runtime permission dialog returns immediately; system-settings returns trigger visibilitychange below.
    window.setTimeout(() => { void load(); }, 350);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '无法打开权限设置。';
  }
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible') void load();
}

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibilityChange);
  void load();
});
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisibilityChange));
</script>

<template>
  <section class="page alarm-page">
    <TopBar v-model="search" placeholder="搜索闹钟" />
    <div v-if="error" class="alarm-banner glass-surface">{{ error }}</div>

    <div v-if="requiredPermissions.length" class="permission-panel glass-surface">
      <div class="permission-heading"><strong>开启提醒所需权限</strong><span>点哪一项就只进入哪一项设置</span></div>
      <button v-for="item in requiredPermissions" :key="item.key" type="button" class="permission-hint" @click="openPermission(item.key)">
        <span class="permission-copy"><strong>{{ item.title }}</strong><small>{{ item.desc }}</small></span>
        <span class="permission-go">去开启 ›</span>
      </button>
    </div>

    <button v-if="!permission.batteryOptimization" type="button" class="battery-hint glass-surface" @click="openPermission('batteryOptimization')">
      <span>电池优化：建议允许后台运行，避免部分机型延迟提醒</span><span>去设置 ›</span>
    </button>

    <div v-if="reconcileMessage" class="alarm-sync-warning glass-surface">
      <span>{{ reconcileMessage }}。开启上方权限后返回本页会自动重试。</span>
      <button type="button" @click="load">重试</button>
    </div>

    <div v-if="loading" class="alarm-empty glass-surface">正在加载提醒…</div>
    <div v-else-if="visibleReminders.length === 0" class="alarm-empty glass-surface">
      <div>⏰</div>
      <p>{{ search.trim() ? '没有匹配的提醒' : '还没有设置提醒。给备忘录设置计划时间并开启提醒后会出现在这里。' }}</p>
    </div>
    <div v-else class="alarm-list">
      <article v-for="item in visibleReminders" :key="item.id" class="alarm-row glass-surface" :class="item.status">
        <div class="alarm-icon">⏰</div>
        <div class="alarm-main">
          <strong>{{ item.title }}</strong>
          <span>{{ formatDateTime(item.remindAt) }} · {{ statusLabel(item.status) }}</span>
        </div>
        <span class="alarm-status" :class="{ failed: item.status === 'failed', triggered: item.status === 'triggered' }">{{ item.repeatRule ? '重复' : '一次' }}</span>
      </article>
    </div>
  </section>
</template>

<style scoped>
.alarm-page { padding-top: calc(var(--safe-top) + 14px); padding-bottom: calc(var(--nav-clearance) + 24px); }
.alarm-banner { margin-bottom: 10px; padding: 10px 13px; border-radius: 16px; color: #b42318; font-size: 13px; }
.permission-panel { margin-bottom: 11px; padding: 13px; border-radius: 20px; }
.permission-heading { display: flex; flex-direction: column; gap: 2px; margin-bottom: 9px; }
.permission-heading strong { color: var(--color-ink); font-size: 14px; }
.permission-heading span { color: var(--color-muted); font-size: 11px; }
.permission-hint { display: flex; align-items: center; justify-content: space-between; width: 100%; margin-top: 8px; padding: 10px 11px; border: 1px solid rgba(217, 119, 6, .2); border-radius: 14px; background: rgba(255, 247, 224, .62); color: #9a5b08; text-align: left; cursor: pointer; }
.permission-copy { display: flex; flex-direction: column; gap: 2px; }
.permission-copy strong { font-size: 12.5px; }
.permission-copy small { color: var(--color-muted); font-size: 10.5px; }
.permission-go { flex: none; font-size: 12px; font-weight: 600; }
.battery-hint { display: flex; justify-content: space-between; gap: 10px; width: 100%; margin-bottom: 10px; padding: 10px 13px; border-radius: 16px; color: var(--color-muted); font-size: 11.5px; text-align: left; cursor: pointer; }
.alarm-sync-warning { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; padding: 10px 12px; border-radius: 16px; color: #9a5b08; font-size: 11.5px; line-height: 1.5; }
.alarm-sync-warning button { flex: none; border: 0; border-radius: 9px; padding: 6px 9px; background: rgba(79, 110, 247, .13); color: var(--accent); font-size: 11px; font-weight: 600; cursor: pointer; }
.alarm-empty { padding: 42px 20px; border-radius: 24px; color: var(--color-muted); text-align: center; }
.alarm-empty div { font-size: 32px; margin-bottom: 6px; }
.alarm-empty p { margin: 0; font-size: 13px; line-height: 1.65; }
.alarm-list { display: flex; flex-direction: column; gap: 11px; }
.alarm-row { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 22px; }
.alarm-icon { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 14px; background: rgba(79,140,255,.14); font-size: 21px; }
.alarm-main { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 3px; }
.alarm-main strong { overflow: hidden; color: var(--color-ink); font-size: 15px; text-overflow: ellipsis; white-space: nowrap; }
.alarm-main span { color: var(--color-muted); font-size: 12px; }
.alarm-status { flex: none; padding: 3px 8px; border-radius: 999px; background: rgba(79,140,255,.13); color: var(--accent); font-size: 11px; }
.alarm-status.triggered { background: rgba(16,155,128,.14); color: #0f8b74; }
.alarm-status.failed { background: var(--danger-surface); color: var(--danger-ink); }
.alarm-row.triggered { opacity: .78; }
.alarm-row.cancelled, .alarm-row.completed { opacity: .6; }
.alarm-row.failed { border-color: rgba(224, 98, 107, .28) !important; }
[data-theme="dark"] .permission-hint { border-color: rgba(251,191,36,.2); background: rgba(180,83,9,.16); color: #f5cc7a; }
[data-theme="dark"] .alarm-sync-warning { color: #f5cc7a; }
</style>
