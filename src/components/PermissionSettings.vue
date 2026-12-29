<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { reminderBridge } from '@/native/reminderBridge';
import SettingInfo from '@/components/SettingInfo.vue';

type AutoPermissionKey = 'notification' | 'exactAlarm' | 'fullScreenIntent' | 'batteryOptimization' | 'microphone' | 'reminderGuard';
type PermissionKey = AutoPermissionKey | 'autoStart';

const checking = ref(false);
const state = ref<Record<AutoPermissionKey, boolean>>({
  notification: true,
  exactAlarm: true,
  fullScreenIntent: true,
  batteryOptimization: true,
  microphone: true,
  reminderGuard: false,
});

const items: Array<{ key: PermissionKey; icon: string; title: string; desc: string }> = [
  { key: 'notification', icon: '🔔', title: '通知权限', desc: '用于显示提醒通知；不要关闭通知渠道。' },
  { key: 'exactAlarm', icon: '⏰', title: '精确闹钟权限', desc: '用于准点触发；未授权时系统仍会调度，但可能延迟。' },
  { key: 'fullScreenIntent', icon: '📱', title: '全屏闹钟权限', desc: '允许锁屏或后台时显示原生响铃页面。' },
  { key: 'batteryOptimization', icon: '🔋', title: '后台与电池优化', desc: '允许系统在后台保留提醒调度，减少退出应用后延迟。' },
  { key: 'autoStart', icon: '🚀', title: '自启动与后台运行', desc: '小米、华为、OPPO、vivo、荣耀等机型请手动允许自启动和后台活动；系统无法统一检测该开关。' },
  { key: 'reminderGuard', icon: '🛡️', title: '提醒守护服务', desc: '存在未来闹钟时自动启动低优先级前台守护，退出应用后继续保留提醒；全部提醒结束后自动停止。' },
  { key: 'microphone', icon: '🎙️', title: '麦克风权限', desc: '用于 AI 助手的语音输入。' },
];

async function checkAll() {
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
    state.value = { notification, exactAlarm, fullScreenIntent, batteryOptimization, microphone, reminderGuard };
  } finally {
    checking.value = false;
  }
}

async function openSetting(key: PermissionKey) {
  if (key === 'notification') await reminderBridge.requestNotificationPermission();
  else if (key === 'exactAlarm') await reminderBridge.requestExactAlarmPermission();
  else if (key === 'fullScreenIntent') await reminderBridge.requestFullScreenIntentPermission();
  else if (key === 'batteryOptimization') await reminderBridge.requestIgnoreBatteryOptimizations();
  else if (key === 'autoStart') await reminderBridge.requestAutoStartPermission();
  else await reminderBridge.requestMicrophonePermission();
  await checkAll();
}

function statusText(item: { key: PermissionKey }): string {
  if (item.key === 'autoStart') return '需确认';
  if (item.key === 'reminderGuard') return state.value.reminderGuard ? '运行中' : '有待办时启动';
  return state.value[item.key as AutoPermissionKey] ? '已开启' : '未开启';
}

function statusClass(item: { key: PermissionKey }): string {
  if (item.key === 'autoStart') return 'manual';
  if (item.key === 'reminderGuard') return state.value.reminderGuard ? 'ok' : 'idle';
  return state.value[item.key as AutoPermissionKey] ? 'ok' : '';
}

function showAction(item: { key: PermissionKey }): boolean {
  if (item.key === 'reminderGuard') return false;
  if (item.key === 'autoStart') return true;
  return !state.value[item.key as AutoPermissionKey];
}

onMounted(checkAll);
</script>

<template>
  <section class="permission-settings">
    <button type="button" class="check-button" :disabled="checking" @click="checkAll">{{ checking ? '检查中…' : '点击重新检查权限' }}</button>
    <div class="permission-intro glass-surface">退出应用后能否准点响铃取决于通知、精确闹钟、全屏提醒、电池优化和厂商自启动策略。应用会自动启用提醒守护，但仍建议按下方入口逐项确认。</div>
    <div class="permission-list">
      <div v-for="item in items" :key="item.key" class="permission-row">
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
.permission-list { display: flex; flex-direction: column; }
.permission-row { display: flex; align-items: center; gap: 10px; padding: 12px 2px; border-bottom: 1px solid var(--color-line); }
.permission-icon { font-size: calc(21px * var(--font-scale-title)); }
.permission-text { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 2px; }
.permission-title { display: flex; align-items: center; gap: 6px; }
.permission-text strong { color: var(--color-ink); font-size: calc(14px * var(--font-scale-body)); }
.status { flex: none; color: #b45309; font-size: calc(11px * var(--font-scale-caption)); }
.status.ok { color: #0f8b74; }
.status.idle, .status.manual { color: var(--color-muted); }
.go-button { flex: none; border: 0; border-radius: 9px; padding: 6px 9px; background: rgba(79,140,255,.14); color: var(--accent); font-size: calc(11px * var(--font-scale-caption)); cursor: pointer; }
</style>
