<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { App as CapacitorApp } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import { reminderBridge } from '@/native/reminderBridge';
import SettingInfo from '@/components/SettingInfo.vue';

type AutoPermissionKey = 'notification' | 'exactAlarm' | 'fullScreenIntent' | 'batteryOptimization' | 'microphone' | 'reminderGuard';
type PermissionKey = AutoPermissionKey | 'backgroundPolicy';

interface PermissionItem {
  key: PermissionKey;
  icon: string;
  title: string;
  desc: string;
  path?: string;
}

const checking = ref(false);
let disposed = false;
let refreshTimer: number | null = null;
let checkSequence = 0;
let appStateHandle: PluginListenerHandle | null = null;
const state = ref<Record<AutoPermissionKey, boolean>>({
  notification: true,
  exactAlarm: true,
  fullScreenIntent: true,
  batteryOptimization: true,
  microphone: true,
  reminderGuard: false,
});

const criticalItems: PermissionItem[] = [
  { key: 'exactAlarm', icon: '⏰', title: '精确闹钟权限', desc: '最关键的准点权限；未开启时系统会降级为非精确调度，省电或休眠时可能延迟几分钟甚至不响。' },
  { key: 'notification', icon: '🔔', title: '通知权限', desc: '用于显示高优先级提醒通知和全屏响铃页；关闭后系统不会展示提醒，前台铃声在系统允许时仍会播放。' },
  { key: 'fullScreenIntent', icon: '📱', title: '全屏闹钟权限', desc: '锁屏或后台时自动弹出原生响铃页；未开启仍会通知和响铃，但不会自动弹出页面。' },
  { key: 'batteryOptimization', icon: '🔋', title: '后台与电池优化', desc: '允许忽略电池优化，减少退出应用后被系统休眠、冻结或延迟闹钟。' },
  {
    key: 'backgroundPolicy', icon: '🚀', title: '厂商自启动与后台行为',
    desc: '系统没有公开的读取和直达接口，点击打开应用详情后按路径手动确认。',
    path: 'ColorOS / 一加：设置 > 应用 > 自启动 开启 AI-Memo；应用详情 > 耗电管理 开启「允许后台行为」。',
  },
];

const optionalItems: PermissionItem[] = [
  { key: 'reminderGuard', icon: '🛡️', title: '提醒守护服务', desc: '存在未来闹钟时显示低优先级常驻通知并保持进程，降低被系统回收的概率；它不能替代精确闹钟和厂商后台放行，全部提醒结束后自动停止。' },
  { key: 'microphone', icon: '🎙️', title: '麦克风权限', desc: '仅用于 AI 助手的语音输入，与闹钟触发无关。' },
];

async function checkAll() {
  const sequence = ++checkSequence;
  checking.value = true;
  try {
    const [notification, exactAlarm, fullScreenIntent, batteryOptimization, microphone, reminderGuard] = await Promise.all([
      reminderBridge.hasNotificationPermission(),
      reminderBridge.hasExactAlarmPermission(),
      reminderBridge.hasFullScreenIntentPermission(),
      reminderBridge.isIgnoringBatteryOptimizations(),
      reminderBridge.hasMicrophonePermission(),
      reminderBridge.isReminderGuardRunning(),
    ]);
    if (!disposed && sequence === checkSequence) {
      state.value = { notification, exactAlarm, fullScreenIntent, batteryOptimization, microphone, reminderGuard };
    }
  } finally {
    if (!disposed && sequence === checkSequence) checking.value = false;
  }
}

function schedulePermissionRefresh(delay = 80) {
  if (disposed) return;
  if (refreshTimer !== null) window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    refreshTimer = null;
    if (!disposed) void checkAll();
  }, delay);
}

function refreshWhenVisible() {
  if (document.visibilityState === 'visible') schedulePermissionRefresh(60);
}

function refreshWhenFocused() {
  schedulePermissionRefresh(100);
}

function onAppStateChange(event: { isActive: boolean }) {
  if (event.isActive) schedulePermissionRefresh(80);
}

async function openSetting(key: PermissionKey) {
  if (key === 'notification') await reminderBridge.requestNotificationPermission();
  else if (key === 'exactAlarm') await reminderBridge.requestExactAlarmPermission();
  else if (key === 'fullScreenIntent') await reminderBridge.requestFullScreenIntentPermission();
  else if (key === 'batteryOptimization') await reminderBridge.requestIgnoreBatteryOptimizations();
  else if (key === 'backgroundPolicy') await reminderBridge.openAppDetails();
  else await reminderBridge.requestMicrophonePermission();
  // 系统设置页返回和运行时权限回调都是异步的；立即检查可能仍是旧值，由可见性/前台事件再刷新。
  schedulePermissionRefresh(160);
}

function statusText(item: PermissionItem): string {
  if (item.key === 'backgroundPolicy') return '手动确认';
  if (item.key === 'reminderGuard') return state.value.reminderGuard ? '运行中' : '有待办时启动';
  return state.value[item.key as AutoPermissionKey] ? '已开启' : '未开启';
}

function statusClass(item: PermissionItem): string {
  if (item.key === 'backgroundPolicy') return 'manual';
  if (item.key === 'reminderGuard') return state.value.reminderGuard ? 'ok' : 'idle';
  return state.value[item.key as AutoPermissionKey] ? 'ok' : '';
}

function showAction(item: PermissionItem): boolean {
  if (item.key === 'reminderGuard') return false;
  if (item.key === 'backgroundPolicy' || item.key === 'exactAlarm') return true;
  return !state.value[item.key as AutoPermissionKey];
}

onMounted(() => {
  document.addEventListener('visibilitychange', refreshWhenVisible);
  window.addEventListener('focus', refreshWhenFocused);
  void checkAll();
  void CapacitorApp.addListener('appStateChange', onAppStateChange).then((handle) => {
    if (disposed) void handle.remove();
    else appStateHandle = handle;
  });
});

onBeforeUnmount(() => {
  disposed = true;
  checkSequence += 1;
  if (refreshTimer !== null) window.clearTimeout(refreshTimer);
  refreshTimer = null;
  document.removeEventListener('visibilitychange', refreshWhenVisible);
  window.removeEventListener('focus', refreshWhenFocused);
  if (appStateHandle) void appStateHandle.remove();
  appStateHandle = null;
});
</script>

<template>
  <section class="permission-settings">
    <button type="button" class="check-button" :disabled="checking" @click="checkAll">{{ checking ? '检查中…' : '点击重新检查权限' }}</button>
    <div class="permission-intro glass-surface">退出应用后能否准点响铃，关键看精确闹钟、通知、全屏提醒、电池优化，以及厂商的「自启动 / 允许后台行为」。前四项可以检测，最后一项需要按下方路径手动开启。</div>
    <h3 class="permission-group-title">触发闹钟的关键权限</h3>
    <div class="permission-list">
      <div v-for="item in criticalItems" :key="item.key" class="permission-row">
        <span class="permission-icon">{{ item.icon }}</span>
        <div class="permission-text">
          <span class="permission-title"><strong>{{ item.title }}</strong><SettingInfo :text="item.desc" /></span>
          <small v-if="item.path" class="permission-path">{{ item.path }}</small>
        </div>
        <span class="status" :class="statusClass(item)">{{ statusText(item) }}</span>
        <button v-if="showAction(item)" type="button" class="go-button" @click="openSetting(item.key)">{{ item.key === 'backgroundPolicy' ? '应用详情' : item.key === 'exactAlarm' ? '管理' : '去设置' }}</button>
      </div>
    </div>
    <h3 class="permission-group-title optional">可选与辅助权限</h3>
    <div class="permission-list">
      <div v-for="item in optionalItems" :key="item.key" class="permission-row">
        <span class="permission-icon">{{ item.icon }}</span>
        <div class="permission-text"><span class="permission-title"><strong>{{ item.title }}</strong><SettingInfo :text="item.desc" /></span></div>
        <span class="status" :class="statusClass(item)">{{ statusText(item) }}</span>
        <button v-if="showAction(item)" type="button" class="go-button" @click="openSetting(item.key)">去设置</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.check-button { width: 100%; margin-bottom: 12px; border: 0; border-radius: 12px; padding: 11px; background: var(--accent); color: #fff; font-weight: 600; cursor: pointer; }
.check-button:disabled { opacity: .6; }
.permission-intro { margin-bottom: 8px; padding: 10px 12px; border-radius: 15px; color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); line-height: 1.55; }
.permission-group-title { margin: 14px 2px 2px; color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); font-weight: 700; letter-spacing: .02em; }
.permission-group-title.optional { margin-top: 18px; }
.permission-list { display: flex; flex-direction: column; }
.permission-row { display: flex; align-items: center; gap: 10px; padding: 12px 2px; border-bottom: 1px solid var(--color-line); }
.permission-icon { font-size: calc(21px * var(--font-scale-title)); }
.permission-text { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 2px; }
.permission-title { display: flex; align-items: center; gap: 6px; }
.permission-text strong { color: var(--color-ink); font-size: calc(14px * var(--font-scale-body)); }
.permission-path { color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.45; }
.status { flex: none; color: #b45309; font-size: calc(11px * var(--font-scale-caption)); }
.status.ok { color: #0f8b74; }
.status.idle, .status.manual { color: var(--color-muted); }
.go-button { flex: none; border: 0; border-radius: 9px; padding: 6px 9px; background: rgba(79,140,255,.14); color: var(--accent); font-size: calc(11px * var(--font-scale-caption)); cursor: pointer; }
</style>
