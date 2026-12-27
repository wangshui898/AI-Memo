<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import HistoryClearButton from '@/components/HistoryClearButton.vue';
import HistoryDeleteButton from '@/components/HistoryDeleteButton.vue';
import TopBar from '@/components/TopBar.vue';
import { getServiceRegistry } from '@/services/runtime';
import { reminderBridge } from '@/native/reminderBridge';
import { useUiStore } from '@/stores/ui';
import type { ReminderFireItem, ReminderListItem } from '@/services';
import type { ReminderStatus } from '@/types/models';
import { formatDateTime } from '@/utils/format';

type PermissionKey = 'notification' | 'exactAlarm' | 'fullScreenIntent' | 'batteryOptimization';

const ui = useUiStore();
const reminders = ref<ReminderListItem[]>([]);
const triggeredHistory = ref<ReminderFireItem[]>([]);
const historyOpen = ref(false);
const historyLoading = ref(true);
const historyBusy = ref(false);
const historyClearing = ref(false);
const search = ref('');
const visibleReminders = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return reminders.value;
  return reminders.value.filter((item) => `${item.title} ${item.content}`.toLowerCase().includes(keyword));
});
const loading = ref(true);
const error = ref('');
const reconcileMessage = ref('');
const permission = ref({ notification: true, exactAlarm: true, fullScreenIntent: true, batteryOptimization: true });

const requiredPermissions = computed(() => {
  const missing: Array<{ key: PermissionKey; title: string; desc: string }> = [];
  if (!permission.value.notification) missing.push({ key: 'notification', title: '通知权限未开启', desc: '无法显示通知和全屏提醒；建议开启，闹铃仍会由原生提醒服务尝试播放' });
  if (!permission.value.exactAlarm) missing.push({ key: 'exactAlarm', title: '精确闹钟权限未开启', desc: '开启后系统才能尽量准时触发提醒' });
  if (!permission.value.fullScreenIntent) missing.push({ key: 'fullScreenIntent', title: '全屏闹钟权限未开启', desc: '允许锁屏和后台时显示响铃页面' });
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
    [reminders.value, triggeredHistory.value] = await Promise.all([service.list(), service.triggeredHistory()]);
    permission.value = await service.permissionState();
    reconcileMessage.value = reconciled.failed > 0 ? (reconciled.message || `有 ${reconciled.failed} 条提醒尚未注册。`) : '';
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载提醒失败。';
  } finally {
    loading.value = false;
    historyLoading.value = false;
  }
}

function toggleTriggeredHistory() {
  historyOpen.value = !historyOpen.value;
}

async function removeTriggeredEntry(item: ReminderFireItem) {
  if (historyBusy.value) return;
  historyBusy.value = true;
  error.value = '';
  try {
    if (!(await ui.confirm({
      title: '删除提醒记录',
      message: `确定删除“${item.title}”的这条已提醒记录吗？不会删除备忘录，也不会关闭后续提醒。`,
      confirmText: '删除',
      danger: true,
    }))) return;
    if (await getServiceRegistry().reminder.removeTriggeredHistory(item.id)) {
      triggeredHistory.value = triggeredHistory.value.filter((history) => history.id !== item.id);
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除提醒记录失败。';
  } finally {
    historyBusy.value = false;
  }
}

async function clearTriggeredEntries() {
  if (historyBusy.value || triggeredHistory.value.length === 0) return;
  historyBusy.value = true;
  error.value = '';
  try {
    if (!(await ui.confirm({
      title: '清空已提醒记录',
      message: `确定清空全部 ${triggeredHistory.value.length} 条已提醒记录吗？不会删除备忘录或后续闹钟。`,
      confirmText: '清空记录',
      danger: true,
    }))) return;
    historyClearing.value = true;
    await getServiceRegistry().reminder.clearTriggeredHistory();
    triggeredHistory.value = [];
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '清空提醒记录失败。';
  } finally {
    historyClearing.value = false;
    historyBusy.value = false;
  }
}

async function openPermission(key: PermissionKey) {
  try {
    if (key === 'notification') await reminderBridge.requestNotificationPermission();
    else if (key === 'exactAlarm') await reminderBridge.requestExactAlarmPermission();
    else if (key === 'fullScreenIntent') await reminderBridge.requestFullScreenIntentPermission();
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
    <TopBar v-model="search" compact placeholder="搜索闹钟">
      <template #leading>
        <button type="button" class="alarm-history-toggle" :class="{ active: historyOpen }" :aria-expanded="historyOpen" aria-label="查看已提醒闹钟" @click="toggleTriggeredHistory">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM12 10v3.5l2.2 1.3M5.5 4.5 3.5 6.5M18.5 4.5l2 2" /></svg>
        </button>
      </template>
    </TopBar>

    <div v-if="historyOpen" class="history-dismiss" @pointerdown.stop="historyOpen = false"></div>
    <Transition name="history-pop">
      <aside v-if="historyOpen" class="alarm-history-drawer" aria-label="已提醒闹钟">
        <div class="history-head">
          <div><strong>已提醒</strong><span>{{ triggeredHistory.length }}</span></div>
          <button type="button" aria-label="关闭已提醒记录" @click="historyOpen = false">×</button>
        </div>
        <div class="history-list">
          <div v-if="historyLoading" class="history-empty">正在加载…</div>
          <div v-else-if="triggeredHistory.length === 0" class="history-empty">还没有真实响过的闹钟</div>
          <template v-else>
            <div v-for="item in triggeredHistory" :key="item.id" class="history-item">
              <span class="history-alarm-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 7a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM12 10v3.5l2.2 1.3M5.5 4.5 3.5 6.5M18.5 4.5l2 2" /></svg></span>
              <span class="history-copy"><strong>{{ item.title }}</strong><small>{{ formatDateTime(item.scheduledAt) }} · {{ item.repeatRule ? '重复' : '一次' }}</small></span>
              <HistoryDeleteButton
                :label="`删除提醒记录：${item.title}`"
                :disabled="historyBusy"
                @delete="removeTriggeredEntry(item)"
              />
            </div>
          </template>
        </div>
        <HistoryClearButton
          :busy="historyClearing"
          :disabled="historyBusy || triggeredHistory.length === 0"
          @clear="clearTriggeredEntries"
        />
      </aside>
    </Transition>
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
.alarm-history-toggle { display: grid; place-items: center; flex: 0 0 auto; width: 38px; height: 38px; padding: 0; border: 1px solid var(--glass-border); border-radius: 14px; background: var(--glass-bg); box-shadow: var(--glass-shadow); color: var(--color-muted); cursor: pointer; backdrop-filter: blur(var(--glass-blur)) saturate(140%); -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(140%); transition: transform .16s ease, color .16s ease, background .16s ease; }
.alarm-history-toggle:active { transform: scale(.94); }
.alarm-history-toggle.active { background: rgba(16, 155, 128, .14) !important; color: #0f9b82; }
.alarm-history-toggle svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.history-dismiss { position: fixed; inset: 0; z-index: 54; background: transparent; }
.alarm-history-drawer { position: fixed; top: calc(var(--safe-top) + 14px); bottom: var(--nav-clearance); left: max(16px, calc((100vw - 760px) / 2 + 16px)); z-index: 55; display: flex; flex-direction: column; width: min(76vw, 320px); overflow: hidden; border: 1px solid var(--glass-border); border-radius: 0 20px 20px 0; background: linear-gradient(145deg, rgba(238, 244, 255, .97), rgba(246, 242, 255, .97) 52%, rgba(234, 248, 247, .97)); box-shadow: 12px 0 34px rgba(38, 52, 96, .18); backdrop-filter: blur(26px) saturate(140%); -webkit-backdrop-filter: blur(26px) saturate(140%); }
[data-theme="dark"] .alarm-history-drawer { background: linear-gradient(145deg, rgba(15, 23, 42, .97), rgba(21, 28, 50, .97) 52%, rgba(17, 33, 36, .97)); box-shadow: 12px 0 34px rgba(0, 0, 0, .38); }
.history-head { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 8px; min-height: 46px; padding: 7px 8px 6px 12px; border-bottom: 1px solid var(--separator); }
.history-head > div { display: flex; align-items: baseline; gap: 6px; }
.history-head strong { color: var(--color-ink); font-size: 13px; font-weight: 650; }
.history-head span { color: var(--color-muted); font-size: 12px; }
.history-head button { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 9px; background: transparent; color: var(--color-muted); font-size: 20px; cursor: pointer; }
.history-list { display: flex; flex: 1; flex-direction: column; gap: 3px; min-height: 0; padding: 6px; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
.history-item { display: flex; flex: none; align-items: center; gap: 7px; min-height: 42px; padding: 6px 7px; border-radius: 11px; }
.history-alarm-icon { display: grid; place-items: center; flex: none; width: 25px; height: 25px; border-radius: 8px; background: rgba(16, 155, 128, .12); color: #0f9b82; }
.history-alarm-icon svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.history-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 1px; }
.history-copy strong { overflow: hidden; color: var(--color-ink); font-size: 12px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.history-copy small { color: var(--color-muted); font-size: 9.5px; }
.history-empty { padding: 34px 10px; color: var(--color-muted); font-size: 12px; text-align: center; }
.history-pop-enter-active, .history-pop-leave-active { transition: transform .2s cubic-bezier(.2, .8, .2, 1), opacity .16s ease; }
.history-pop-enter-from, .history-pop-leave-to { opacity: 0; transform: translateX(-16px) scale(.985); }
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
@media (prefers-reduced-motion: reduce) {
  .alarm-history-toggle, .history-pop-enter-active, .history-pop-leave-active { transition: none; }
}
</style>
