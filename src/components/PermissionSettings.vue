<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { reminderBridge } from '@/native/reminderBridge';
import SettingInfo from '@/components/SettingInfo.vue';

const checking = ref(false);
const state = ref({ notification: true, exactAlarm: true, batteryOptimization: true, microphone: true });

const items = [
  { key: 'notification', icon: '🔔', title: '通知权限', desc: '用于在设定时间弹出备忘录提醒' },
  { key: 'exactAlarm', icon: '⏰', title: '精确闹钟权限', desc: '用于准时触发提醒，避免被系统延后' },
  { key: 'batteryOptimization', icon: '🔋', title: '后台与电池优化', desc: '允许应用在后台保留提醒调度能力' },
  { key: 'microphone', icon: '🎙️', title: '麦克风权限', desc: '用于 AI 助手的语音输入' },
] as const;

async function checkAll() {
  checking.value = true;
  try {
    const [notification, exactAlarm, batteryOptimization, microphone] = await Promise.all([
      reminderBridge.hasNotificationPermission(),
      reminderBridge.hasExactAlarmPermission(),
      reminderBridge.isIgnoringBatteryOptimizations(),
      reminderBridge.hasMicrophonePermission(),
    ]);
    state.value = { notification, exactAlarm, batteryOptimization, microphone };
  } finally { checking.value = false; }
}

async function openSetting(key: typeof items[number]['key']) {
  if (key === 'notification') await reminderBridge.requestNotificationPermission();
  else if (key === 'exactAlarm') await reminderBridge.requestExactAlarmPermission();
  else if (key === 'batteryOptimization') await reminderBridge.requestIgnoreBatteryOptimizations();
  else await reminderBridge.requestMicrophonePermission();
  await checkAll();
}

onMounted(checkAll);
</script>

<template>
  <section class="permission-settings">
    <button type="button" class="check-button" :disabled="checking" @click="checkAll">{{ checking ? '检查中…' : '点击重新检查权限' }}</button>
    <div class="permission-list">
      <div v-for="item in items" :key="item.key" class="permission-row">
        <span class="permission-icon">{{ item.icon }}</span>
        <div class="permission-text"><span class="permission-title"><strong>{{ item.title }}</strong><SettingInfo :text="item.desc" /></span></div>
        <span class="status" :class="{ ok: state[item.key] }">{{ state[item.key] ? '已开启' : '未开启' }}</span>
        <button v-if="!state[item.key]" type="button" class="go-button" @click="openSetting(item.key)">去设置</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.check-button { width: 100%; margin-bottom: 12px; border: 0; border-radius: 12px; padding: 11px; background: var(--accent); color: #fff; font-weight: 600; cursor: pointer; }
.check-button:disabled { opacity: .6; }
.permission-list { display: flex; flex-direction: column; }
.permission-row { display: flex; align-items: center; gap: 10px; padding: 12px 2px; border-bottom: 1px solid var(--color-line); }
.permission-icon { font-size: calc(21px * var(--font-scale-title)); }
.permission-text { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 2px; }
.permission-title { display: flex; align-items: center; gap: 6px; }
.permission-text strong { color: var(--color-ink); font-size: calc(14px * var(--font-scale-body)); }
.permission-text small { color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); }
.status { color: #b45309; font-size: calc(11px * var(--font-scale-caption)); }
.status.ok { color: #0f8b74; }
.go-button { border: 0; border-radius: 9px; padding: 6px 9px; background: rgba(79,140,255,.14); color: var(--accent); font-size: calc(11px * var(--font-scale-caption)); cursor: pointer; }
</style>
