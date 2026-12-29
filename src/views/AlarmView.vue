<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import HistoryClearButton from '@/components/HistoryClearButton.vue';
import HistoryDeleteButton from '@/components/HistoryDeleteButton.vue';
import TopBar from '@/components/TopBar.vue';
import { getServiceRegistry } from '@/services/runtime';
import { reminderBridge } from '@/native/reminderBridge';
import { useUiStore } from '@/stores/ui';
import type { ReminderFireItem, ReminderListItem } from '@/services';
import { formatDateTime } from '@/utils/format';
import { setBackHandler } from '@/utils/backHandler';

type PermissionKey = 'notification' | 'exactAlarm' | 'fullScreenIntent' | 'batteryOptimization' | 'autoStart';

const ui = useUiStore();
const reminders = ref<ReminderListItem[]>([]);
const triggeredHistory = ref<ReminderFireItem[]>([]);
const historyOpen = ref(false);
const historyLoading = ref(true);
const historyBusy = ref(false);
const historyClearing = ref(false);
const defaultRingMode = ref<'once' | 'three'>('once');
const openRingMenuId = ref<string | null>(null);
const ringMenuOpensUp = ref(false);
const updatingRingId = ref<string | null>(null);
const ringOptions = [1, 3] as const;
const alarmNow = ref(Date.now());
let statusTimer: number | null = null;
let reconcileTask: Promise<void> | null = null;
let pendingScheduledReconcile = false;
let reconcileAllOnNextLoad = false;
let disposed = false;
let disposeBack: (() => void) | null = null;
const search = ref('');
const RING_MENU_GAP = 8;
const RING_MENU_ESTIMATED_HEIGHT = 84;
const visibleReminders = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return reminders.value;
  return reminders.value.filter((item) => `${item.title} ${item.content}`.toLowerCase().includes(keyword));
});
const loading = ref(true);
const error = ref('');
const reconcileMessage = ref('');
const permission = ref({ notification: true, exactAlarm: true, fullScreenIntent: true, batteryOptimization: true, reminderGuard: false });

const requiredPermissions = computed(() => {
  const missing: Array<{ key: PermissionKey; title: string; desc: string }> = [];
  if (!permission.value.notification) missing.push({ key: 'notification', title: '通知权限未开启', desc: '无法显示通知和全屏提醒；建议开启，闹铃仍会由原生提醒服务尝试播放' });
  if (!permission.value.exactAlarm) missing.push({ key: 'exactAlarm', title: '精确闹钟权限未开启', desc: '开启后系统才能尽量准时触发提醒' });
  if (!permission.value.fullScreenIntent) missing.push({ key: 'fullScreenIntent', title: '全屏闹钟权限未开启', desc: '允许锁屏和后台时显示响铃页面' });
  if (!permission.value.batteryOptimization) missing.push({ key: 'batteryOptimization', title: '后台与电池优化未放行', desc: '关闭电池限制可减少退出应用后提醒被系统延迟或拦截' });
  missing.push({ key: 'autoStart', title: '自启动与后台运行建议确认', desc: '小米、华为、OPPO、vivo、荣耀等机型请允许自启动和后台活动；系统限制时退出应用后可能无法准点响铃' });
  return missing;
});

function ringCount(item: ReminderListItem): 1 | 3 {
  return item.ringCount ?? (defaultRingMode.value === 'three' ? 3 : 1);
}

function ringLabel(value: 1 | 3): string {
  return value === 3 ? '三次' : '一次';
}

function reminderState(item: ReminderListItem): { label: string; tone: string } {
  if (item.status === 'triggered') return { label: '已提醒', tone: 'reminded' };
  if (item.status === 'cancelled') return { label: '已关闭', tone: 'closed' };
  if (item.status === 'failed') return { label: '未注册', tone: 'failed' };
  if (item.remindAt <= alarmNow.value) return { label: '待确认', tone: 'unconfirmed' };
  return { label: '待提醒', tone: 'pending' };
}

interface AlarmRecordGroup {
  key: 'reminded' | 'closed' | 'unconfirmed' | 'failed';
  label: string;
  items: Array<{ key: string; fireId?: string; title: string; detail: string }>;
}

const recordGroups = computed<AlarmRecordGroup[]>(() => {
  const now = alarmNow.value;
  const reminded = triggeredHistory.value.map((item) => ({
    key: `fire:${item.id}`, fireId: item.id, title: item.title,
    detail: `${formatDateTime(item.scheduledAt)} · ${item.repeatRule ? '重复提醒' : '一次提醒'}`,
  }));
  const reminderItems = (filter: (item: ReminderListItem) => boolean) => reminders.value.filter(filter).map((item) => ({
    key: `reminder:${item.id}`, title: item.title,
    detail: `${formatDateTime(item.remindAt)} · ${ringLabel(ringCount(item))}`,
  }));
  const groups: AlarmRecordGroup[] = [
    { key: 'reminded', label: '已提醒', items: reminded },
    { key: 'closed', label: '已关闭', items: reminderItems((item) => item.status === 'cancelled') },
    { key: 'unconfirmed', label: '待确认', items: reminderItems((item) => item.status === 'scheduled' && item.remindAt <= now) },
    { key: 'failed', label: '未注册', items: reminderItems((item) => item.status === 'failed') },
  ];
  return groups.filter((group) => group.items.length > 0);
});

const recordCount = computed(() => recordGroups.value.reduce((count, group) => count + group.items.length, 0));

function repeatLabel(rule: string | null): string {
  if (!rule) return '';
  if (rule.includes('HOURLY')) return '每小时重复';
  if (rule.includes('DAILY')) return '每天重复';
  if (rule.includes('WEEKLY')) return '每周重复';
  if (rule.includes('MONTHLY')) return '每月重复';
  return '重复';
}

function closeRingMenu() {
  if (openRingMenuId.value === null) return;
  openRingMenuId.value = null;
  ringMenuOpensUp.value = false;
}

function toggleRingMenu(id: string, event: MouseEvent) {
  if (reminders.value.find((item) => item.id === id)?.status === 'triggered') return;
  if (openRingMenuId.value === id) {
    closeRingMenu();
    return;
  }
  const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
  if (trigger) {
    const triggerRect = trigger.getBoundingClientRect();
    const navRect = document.querySelector<HTMLElement>('.bottom-nav')?.getBoundingClientRect();
    const lowerBoundary = Math.min(window.innerHeight, navRect && navRect.height > 0 ? navRect.top : window.innerHeight);
    const spaceBelow = lowerBoundary - triggerRect.bottom - RING_MENU_GAP;
    const spaceAbove = triggerRect.top - RING_MENU_GAP;
    // 靠近底部导航时改为向上展开，否则保持习惯的向下展开。
    ringMenuOpensUp.value = spaceBelow < RING_MENU_ESTIMATED_HEIGHT && spaceAbove > spaceBelow;
  } else {
    ringMenuOpensUp.value = false;
  }
  openRingMenuId.value = id;
}

async function chooseRingCount(item: ReminderListItem, value: 1 | 3) {
  closeRingMenu();
  if (item.status === 'triggered') return;
  // 即使所选次数刚好等于全局默认，也写入显式值以锁定这张卡片。
  if (updatingRingId.value || item.ringCount === value) return;
  updatingRingId.value = item.id;
  error.value = '';
  try {
    await getServiceRegistry().reminder.setRingCount(item.id, value);
    reminders.value = await getServiceRegistry().reminder.listCards();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '修改响铃次数失败。';
    await refreshStatuses();
  } finally {
    updatingRingId.value = null;
  }
}

async function load() {
  loading.value = true;
  error.value = '';
  reconcileMessage.value = '';
  try {
    alarmNow.value = Date.now();
    const service = getServiceRegistry().reminder;
    await service.syncTriggered();
    const [settings, cards, history, permissionState] = await Promise.all([
      getServiceRegistry().alarmSettings.get(),
      service.listCards(),
      service.triggeredHistory(),
      service.permissionState(),
    ]);
    defaultRingMode.value = settings.ringMode;
    reminders.value = cards;
    triggeredHistory.value = history;
    permission.value = permissionState;
    // 先展示已落库的卡片；缺失/failed 的任务在后台补偿，不再阻塞进页。
    const includeScheduled = reconcileAllOnNextLoad;
    reconcileAllOnNextLoad = false;
    void reconcileReminders(includeScheduled);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载提醒失败。';
  } finally {
    loading.value = false;
    historyLoading.value = false;
  }
}

function reconcileReminders(includeScheduled = false): Promise<void> {
  if (includeScheduled) pendingScheduledReconcile = true;
  if (reconcileTask) return reconcileTask;
  reconcileTask = (async () => {
    try {
      const service = getServiceRegistry().reminder;
      do {
        const forceScheduled = pendingScheduledReconcile;
        pendingScheduledReconcile = false;
        const reconciled = await service.reconcile(Date.now(), forceScheduled ? { includeScheduled: true } : undefined);
        if (disposed) return;
        reconcileMessage.value = reconciled.failed > 0 ? (reconciled.message || `有 ${reconciled.failed} 条提醒尚未注册。`) : '';
        if (reconciled.synced > 0) {
          alarmNow.value = Date.now();
          [reminders.value, triggeredHistory.value] = await Promise.all([service.listCards(), service.triggeredHistory()]);
        }
      } while (pendingScheduledReconcile && !disposed);
    } catch (cause) {
      if (!disposed) reconcileMessage.value = cause instanceof Error ? cause.message : '部分提醒未能注册，请稍后重试。';
    } finally {
      reconcileTask = null;
    }
  })();
  return reconcileTask;
}

async function refreshStatuses() {
  if (document.visibilityState === 'hidden') return;
  try {
    alarmNow.value = Date.now();
    const service = getServiceRegistry().reminder;
    await service.syncTriggered();
    [reminders.value, triggeredHistory.value] = await Promise.all([service.listCards(), service.triggeredHistory()]);
  } catch { /* 后台轮询失败不打断当前列表 */ }
}

function toggleTriggeredHistory() {
  historyOpen.value = !historyOpen.value;
}

async function removeTriggeredEntry(historyId: string) {
  if (historyBusy.value) return;
  const item = triggeredHistory.value.find((entry) => entry.id === historyId);
  if (!item) return;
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
  // 从系统设置返回后重新注册已标记 scheduled 的任务，修复精确闹钟授权被撤销/恢复时系统清除的任务。
  reconcileAllOnNextLoad = true;
  try {
    if (key === 'notification') await reminderBridge.requestNotificationPermission();
    else if (key === 'exactAlarm') await reminderBridge.requestExactAlarmPermission();
    else if (key === 'fullScreenIntent') await reminderBridge.requestFullScreenIntentPermission();
    else if (key === 'autoStart') await reminderBridge.requestAutoStartPermission();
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

watch(reminders, (items) => {
  if (openRingMenuId.value && items.find((item) => item.id === openRingMenuId.value)?.status === 'triggered') closeRingMenu();
});

onMounted(() => {
  disposeBack = setBackHandler(() => {
    if (historyOpen.value) { historyOpen.value = false; return true; }
    if (openRingMenuId.value !== null) { closeRingMenu(); return true; }
    return false;
  });
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('resize', closeRingMenu, { passive: true });
  window.addEventListener('scroll', closeRingMenu, true);
  void load();
  statusTimer = window.setInterval(() => { void refreshStatuses(); }, 2500);
});
onBeforeUnmount(() => {
  disposed = true;
  disposeBack?.();
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('resize', closeRingMenu);
  window.removeEventListener('scroll', closeRingMenu, true);
  if (statusTimer !== null) window.clearInterval(statusTimer);
});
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

    <div v-if="historyOpen" class="history-dismiss" aria-hidden="true" @pointerdown.stop @click.prevent.stop="historyOpen = false"></div>
    <Transition name="history-pop">
      <aside v-if="historyOpen" class="alarm-history-drawer" aria-label="闹钟记录">
        <div class="history-head">
          <div><strong>闹钟记录</strong><span>{{ recordCount }}</span></div>
          <button type="button" aria-label="关闭闹钟记录" @click="historyOpen = false">×</button>
        </div>
        <div class="history-list">
          <div v-if="historyLoading" class="history-empty">正在加载…</div>
          <div v-else-if="recordGroups.length === 0" class="history-empty">还没有已提醒、已关闭或待确认的闹钟</div>
          <template v-else>
            <section v-for="group in recordGroups" :key="group.key" class="record-group">
              <header class="record-group-head" :class="group.key"><span aria-hidden="true"></span><strong>{{ group.label }}</strong><small>{{ group.items.length }}</small></header>
              <div v-for="item in group.items" :key="item.key" class="history-item">
                <span class="history-alarm-icon" :class="group.key" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 7a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM12 10v3.5l2.2 1.3M5.5 4.5 3.5 6.5M18.5 4.5l2 2" /></svg></span>
                <span class="history-copy"><strong>{{ item.title }}</strong><small>{{ item.detail }}</small></span>
                <HistoryDeleteButton
                  v-if="item.fireId"
                  :label="`删除提醒记录：${item.title}`"
                  :disabled="historyBusy"
                  @delete="removeTriggeredEntry(item.fireId)"
                />
              </div>
            </section>
          </template>
        </div>
        <HistoryClearButton
          :busy="historyClearing"
          :disabled="historyBusy || triggeredHistory.length === 0"
          label="清空已提醒"
          @clear="clearTriggeredEntries"
        />
      </aside>
    </Transition>
    <div v-if="error" class="alarm-banner glass-surface">{{ error }}</div>

    <div v-if="requiredPermissions.length" class="permission-panel glass-surface">
      <div class="permission-heading"><strong>提醒权限与后台保障</strong><span>点哪一项就只进入哪一项设置</span></div>
      <button v-for="item in requiredPermissions" :key="item.key" type="button" class="permission-hint" @click="openPermission(item.key)">
        <span class="permission-copy"><strong>{{ item.title }}</strong><small>{{ item.desc }}</small></span>
        <span class="permission-go">去开启 ›</span>
      </button>
    </div>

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
      <article v-for="item in visibleReminders" :key="item.id" class="alarm-row glass-surface" :class="[item.status, { 'menu-open': openRingMenuId === item.id }]" @click="openRingMenuId === item.id && closeRingMenu()">
        <div class="alarm-icon">⏰</div>
        <div class="alarm-main">
          <strong>{{ item.title }}</strong>
          <span>{{ formatDateTime(item.remindAt) }}<template v-if="item.repeatRule"> · {{ repeatLabel(item.repeatRule) }}</template></span>
        </div>
        <div class="alarm-controls">
          <div class="alarm-ring-control">
            <button type="button" class="alarm-count-select" :class="{ open: openRingMenuId === item.id, locked: item.ringCount !== null && item.status !== 'triggered', 'disabled-reminded': item.status === 'triggered' }" :disabled="updatingRingId === item.id || item.status === 'triggered'" :aria-expanded="openRingMenuId === item.id" aria-haspopup="listbox" :aria-label="`响铃次数：${ringLabel(ringCount(item))}${item.status === 'triggered' ? '，已提醒不可修改' : item.ringCount !== null ? '，已锁定单卡设置' : '，跟随全局默认'}`" :title="item.status === 'triggered' ? '闹钟已提醒，响铃次数不可修改' : item.ringCount !== null ? '已单独设置并锁定，不跟随全局默认' : '跟随全局默认，点选后锁定为这张卡片单独设置'" @click.stop="toggleRingMenu(item.id, $event)">
              <span>{{ updatingRingId === item.id ? '保存中' : ringLabel(ringCount(item)) }}</span>
              <svg class="count-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
            </button>
            <template v-if="openRingMenuId === item.id && item.status !== 'triggered'">
              <Teleport to="body"><div class="alarm-ring-dismiss" @click.stop="closeRingMenu"></div></Teleport>
              <div class="alarm-ring-menu" :class="{ 'drop-up': ringMenuOpensUp }" role="listbox" aria-label="选择响铃次数">
                <button v-for="value in ringOptions" :key="value" type="button" class="alarm-ring-option" :class="{ active: ringCount(item) === value }" role="option" :aria-selected="ringCount(item) === value" @click.stop="chooseRingCount(item, value)">
                  <span>{{ ringLabel(value) }}</span>
                  <svg v-if="ringCount(item) === value" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>
                </button>
              </div>
            </template>
          </div>
          <span class="alarm-status" :class="reminderState(item).tone">{{ reminderState(item).label }}</span>
        </div>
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
.history-dismiss { position: fixed; inset: 0; z-index: 54; background: transparent; touch-action: none; }
.alarm-history-drawer { position: fixed; top: calc(var(--safe-top) + 14px); bottom: var(--nav-clearance); left: max(16px, calc((100vw - 760px) / 2 + 16px)); z-index: 55; display: flex; flex-direction: column; width: min(76vw, 320px); overflow: hidden; border: 1px solid var(--glass-border); border-radius: 0 20px 20px 0; background: linear-gradient(145deg, rgba(238, 244, 255, .97), rgba(246, 242, 255, .97) 52%, rgba(234, 248, 247, .97)); box-shadow: 12px 0 34px rgba(38, 52, 96, .18); backdrop-filter: blur(26px) saturate(140%); -webkit-backdrop-filter: blur(26px) saturate(140%); }
[data-theme="dark"] .alarm-history-drawer { background: linear-gradient(145deg, rgba(15, 23, 42, .97), rgba(21, 28, 50, .97) 52%, rgba(17, 33, 36, .97)); box-shadow: 12px 0 34px rgba(0, 0, 0, .38); }
.history-head { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 8px; min-height: 46px; padding: 7px 8px 6px 12px; border-bottom: 1px solid var(--separator); }
.history-head > div { display: flex; align-items: baseline; gap: 6px; }
.history-head strong { color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); font-weight: 650; }
.history-head span { color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); }
.history-head button { display: grid; place-items: center; width: 28px; min-height: 28px; height: auto; padding: 0; border: 0; border-radius: 9px; background: transparent; color: var(--color-muted); font-size: calc(20px * var(--font-scale-title)); cursor: pointer; }
.history-list { display: flex; flex: 1; flex-direction: column; gap: 3px; min-height: 0; padding: 6px; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
.history-item { display: flex; flex: none; align-items: center; gap: 7px; min-height: 42px; padding: 6px 7px; border-radius: 11px; }
.record-group { display: flex; flex-direction: column; gap: 2px; margin-bottom: 4px; }
.record-group-head { display: flex; align-items: center; gap: 6px; padding: 4px 7px 3px; color: var(--color-muted); }
.record-group-head > span { width: 6px; height: 6px; border-radius: 50%; background: var(--color-muted); }
.record-group-head.reminded > span { background: #dc2626; }
.record-group-head.closed > span { background: #111827; }
.record-group-head.unconfirmed > span { background: #d97706; }
.record-group-head.failed > span { background: var(--danger); }
.record-group-head strong { font-size: calc(11px * var(--font-scale-caption)); font-weight: 700; }
.record-group-head small { margin-left: auto; font-size: calc(9.5px * var(--font-scale-caption)); }
.history-alarm-icon { display: grid; place-items: center; flex: none; width: 25px; height: 25px; border-radius: 8px; background: rgba(16, 155, 128, .12); color: #0f9b82; }
.history-alarm-icon.reminded { background: rgba(220, 38, 38, .12); color: #dc2626; }
.history-alarm-icon.closed { background: rgba(17, 24, 39, .1); color: #111827; }
.history-alarm-icon.unconfirmed { background: rgba(217, 119, 6, .14); color: #b45309; }
.history-alarm-icon.failed { background: var(--danger-surface); color: var(--danger); }
.history-alarm-icon svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.history-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 1px; }
.history-copy strong { overflow: hidden; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.history-copy small { color: var(--color-muted); font-size: calc(9.5px * var(--font-scale-caption)); }
.history-empty { padding: 34px 10px; color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); text-align: center; }
.history-pop-enter-active, .history-pop-leave-active { transition: transform .2s cubic-bezier(.2, .8, .2, 1), opacity .16s ease; }
.history-pop-enter-from, .history-pop-leave-to { opacity: 0; transform: translateX(-16px) scale(.985); }
.alarm-banner { margin-bottom: 10px; padding: 10px 13px; border-radius: 16px; color: #b42318; font-size: calc(13px * var(--font-scale-control)); }
.permission-panel { margin-bottom: 11px; padding: 13px; border-radius: 20px; }
.permission-heading { display: flex; flex-direction: column; gap: 2px; margin-bottom: 9px; }
.permission-heading strong { color: var(--color-ink); font-size: calc(14px * var(--font-scale-body)); }
.permission-heading span { color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); }
.permission-hint { display: flex; align-items: center; justify-content: space-between; width: 100%; margin-top: 8px; padding: 10px 11px; border: 1px solid rgba(217, 119, 6, .2); border-radius: 14px; background: rgba(255, 247, 224, .62); color: #9a5b08; text-align: left; cursor: pointer; }
.permission-copy { display: flex; flex-direction: column; gap: 2px; }
.permission-copy strong { font-size: calc(12.5px * var(--font-scale-control)); }
.permission-copy small { color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); }
.permission-go { flex: none; font-size: calc(12px * var(--font-scale-control)); font-weight: 600; }
.battery-hint { display: flex; justify-content: space-between; gap: 10px; width: 100%; margin-bottom: 10px; padding: 10px 13px; border-radius: 16px; color: var(--color-muted); font-size: calc(11.5px * var(--font-scale-control)); text-align: left; cursor: pointer; }
.alarm-sync-warning { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; padding: 10px 12px; border-radius: 16px; color: #9a5b08; font-size: calc(11.5px * var(--font-scale-control)); line-height: 1.5; }
.alarm-sync-warning button { flex: none; border: 0; border-radius: 9px; padding: 6px 9px; background: rgba(79, 110, 247, .13); color: var(--accent); font-size: calc(11px * var(--font-scale-caption)); font-weight: 600; cursor: pointer; }
.alarm-empty { padding: 42px 20px; border-radius: 24px; color: var(--color-muted); text-align: center; }
.alarm-empty div { font-size: calc(32px * var(--font-scale-title)); margin-bottom: 6px; }
.alarm-empty p { margin: 0; font-size: calc(13px * var(--font-scale-control)); line-height: 1.65; }
.alarm-list { display: flex; flex-direction: column; gap: 11px; }
.alarm-row { position: relative; display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 22px; }
.alarm-row.menu-open { z-index: 47; }
.alarm-icon { display: grid; place-items: center; width: 42px; min-height: 42px; height: auto; border-radius: 14px; background: rgba(79,140,255,.14); font-size: calc(21px * var(--font-scale-title)); }
.alarm-main { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 3px; }
.alarm-main strong { overflow: hidden; color: var(--color-ink); font-size: calc(15px * var(--font-scale-body)); text-overflow: ellipsis; white-space: nowrap; }
.alarm-main span { color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); }
.alarm-controls { display: flex; flex: none; align-items: center; gap: 5px; }
.alarm-ring-control { position: relative; flex: none; }
.alarm-count-select, .alarm-status { display: inline-flex; align-items: center; justify-content: center; min-height: 27px; height: auto; padding: 0 9px; border: 1px solid transparent; border-radius: 999px; font-size: calc(11px * var(--font-scale-caption)); font-weight: 650; line-height: 1; white-space: nowrap; }
.alarm-count-select { gap: 2px; border-color: rgba(109, 91, 208, .26); background: linear-gradient(135deg, rgba(109, 91, 208, .15), rgba(75, 151, 225, .11)); color: #6554bf; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .42); cursor: pointer; transition: background .18s ease, color .18s ease, border-color .18s ease, transform .15s ease, box-shadow .18s ease; }
.alarm-count-select:active:not(:disabled) { transform: scale(.94); }
.alarm-count-select:disabled { opacity: .56; cursor: wait; }
.alarm-count-select.disabled-reminded:disabled { border-color: rgba(100, 116, 139, .18); background: rgba(148, 163, 184, .16); color: #8b95a5; box-shadow: none; opacity: .78; cursor: not-allowed; }
.alarm-count-select.locked { border-color: rgba(109, 91, 208, .38); background: linear-gradient(135deg, rgba(109, 91, 208, .22), rgba(75, 151, 225, .16)); color: #5f4cc0; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .5), 0 4px 12px rgba(109, 91, 208, .13); }
.alarm-count-select.open { border-color: rgba(109, 91, 208, .44); background: linear-gradient(135deg, rgba(109, 91, 208, .24), rgba(75, 151, 225, .17)); color: #5f4cc0; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .48), 0 5px 14px rgba(109, 91, 208, .16); }
.count-chevron { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform .16s ease; }
.alarm-count-select.open .count-chevron { transform: rotate(180deg); }
.alarm-ring-dismiss { position: fixed; inset: 0; z-index: 45; background: transparent; touch-action: none; }
.alarm-ring-menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 48; display: flex; flex-direction: column; gap: 2px; width: 94px; padding: 4px; border: 1px solid rgba(255, 255, 255, .72); border-radius: 12px; background: linear-gradient(145deg, rgba(238, 244, 255, .985), rgba(246, 242, 255, .985) 52%, rgba(234, 248, 247, .985)); box-shadow: 0 12px 28px rgba(38, 52, 96, .22); }
.alarm-ring-menu.drop-up { top: auto; bottom: calc(100% + 6px); }
.alarm-ring-option { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 30px; padding: 0 7px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 600; cursor: pointer; }
.alarm-ring-option.active { border-color: rgba(109, 91, 208, .24); background: rgba(109, 91, 208, .12); color: #6554bf; font-weight: 750; }
.alarm-ring-option svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.alarm-status.pending { background: rgba(79, 140, 255, .13); color: var(--accent); }
.alarm-status.reminded { background: rgba(220, 38, 38, .14); color: #dc2626; }
.alarm-status.closed { border-color: #111827; background: #111827; color: #fff; }
.alarm-status.unconfirmed { background: rgba(217, 119, 6, .14); color: #b45309; }
.alarm-status.failed { background: var(--danger-surface); color: var(--danger-ink); }
.alarm-row.triggered { opacity: .9; }
.alarm-row.cancelled { opacity: .84; }
.alarm-row.failed { border-color: rgba(224, 98, 107, .28) !important; }
[data-theme="dark"] .permission-hint { border-color: rgba(251,191,36,.2); background: rgba(180,83,9,.16); color: #f5cc7a; }
[data-theme="dark"] .alarm-sync-warning { color: #f5cc7a; }
[data-theme="dark"] .alarm-count-select { border-color: rgba(185, 173, 255, .25); background: linear-gradient(135deg, rgba(109, 91, 208, .22), rgba(75, 151, 225, .14)); color: #c9c0ff; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .08); }
[data-theme="dark"] .alarm-count-select.locked { border-color: rgba(185, 173, 255, .38); background: linear-gradient(135deg, rgba(109, 91, 208, .31), rgba(75, 151, 225, .2)); color: #d7d0ff; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .1), 0 4px 13px rgba(0, 0, 0, .2); }
[data-theme="dark"] .alarm-count-select.open { border-color: rgba(185, 173, 255, .46); background: linear-gradient(135deg, rgba(109, 91, 208, .35), rgba(75, 151, 225, .23)); color: #ded9ff; }
[data-theme="dark"] .alarm-count-select.disabled-reminded:disabled { border-color: rgba(148, 163, 184, .16); background: rgba(148, 163, 184, .12); color: #8f9aab; }
[data-theme="dark"] .alarm-ring-menu { border-color: rgba(255, 255, 255, .14); background: linear-gradient(145deg, rgba(15, 23, 42, .985), rgba(21, 28, 50, .985) 52%, rgba(17, 33, 36, .985)); box-shadow: 0 12px 28px rgba(0, 0, 0, .45); }
[data-theme="dark"] .alarm-ring-option.active { color: #c8beff; }
[data-theme="dark"] .alarm-status.reminded { background: rgba(248, 113, 113, .16); color: #fca5a5; }
[data-theme="dark"] .alarm-status.closed { border-color: #0b1020; background: #0b1020; color: #e5e7eb; }
[data-theme="dark"] .alarm-status.unconfirmed { background: rgba(245, 158, 11, .16); color: #fbbf24; }
[data-theme="dark"] .record-group-head.closed > span { background: #cbd5e1; }
[data-theme="dark"] .history-alarm-icon.closed { background: rgba(203, 213, 225, .12); color: #cbd5e1; }
[data-theme="dark"] .history-alarm-icon.unconfirmed { color: #fbbf24; }
@media (max-width: 380px) {
  .alarm-row { gap: 8px; padding: 12px 13px; }
  .alarm-icon { width: 38px; min-height: 38px; height: auto; border-radius: 12px; font-size: calc(19px * var(--font-scale-heading)); }
  .alarm-controls { gap: 4px; }
  .alarm-count-select, .alarm-status { padding-left: 7px; padding-right: 7px; }
}
@media (prefers-reduced-motion: reduce) {
  .alarm-history-toggle, .history-pop-enter-active, .history-pop-leave-active, .count-chevron { transition: none; }
}
</style>
