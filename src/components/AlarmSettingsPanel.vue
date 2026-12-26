<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { DEFAULT_ALARM_SETTINGS, type AlarmNotificationMode, type AlarmSettings } from '@/services';
import { getServiceRegistry } from '@/services/runtime';

const form = reactive<AlarmSettings>({ ...DEFAULT_ALARM_SETTINGS });
const loading = ref(true);
const saving = ref(false);
const notice = ref('');
const error = ref('');

const notificationModes: Array<{ value: AlarmNotificationMode; title: string; desc: string }> = [
  { value: 'sound_vibrate', title: '响铃并震动', desc: '通知声音与震动同时提醒' },
  { value: 'sound', title: '仅响铃', desc: '只播放通知声音，不震动' },
  { value: 'vibrate', title: '仅震动', desc: '静音环境下使用，不播放声音' },
  { value: 'silent', title: '静音通知', desc: '只显示通知卡片，不响铃不震动' },
];

async function load() {
  loading.value = true;
  error.value = '';
  try { Object.assign(form, await getServiceRegistry().alarmSettings.get()); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '加载闹钟设置失败。'; }
  finally { loading.value = false; }
}

async function save() {
  if (saving.value) return;
  saving.value = true;
  notice.value = '';
  error.value = '';
  try {
    const services = getServiceRegistry();
    Object.assign(form, await services.alarmSettings.save({ ...form }));
    const applied = await services.reminder.reconfigureScheduled();
    notice.value = applied.failed > 0
      ? `设置已保存并应用到 ${applied.synced} 条闹钟，${applied.failed} 条需要检查权限后重试。`
      : `设置已保存并应用到 ${applied.synced} 条现有闹钟。`;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存闹钟设置失败。';
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="alarm-settings-panel">
    <div v-if="error" class="notice error">{{ error }}</div>
    <div v-if="notice" class="notice success">{{ notice }}</div>
    <div v-if="loading" class="empty-card">正在加载闹钟设置…</div>
    <template v-else>
      <div class="setting-group">
        <div class="group-title"><strong>默认闹钟</strong><span>新建带计划时间的备忘录时使用</span></div>
        <div class="choice-row">
          <button type="button" class="choice" :class="{ active: form.defaultEnabled }" @click="form.defaultEnabled = true">默认开启</button>
          <button type="button" class="choice" :class="{ active: !form.defaultEnabled }" @click="form.defaultEnabled = false">默认关闭</button>
        </div>
        <p class="hint">选择默认关闭后，新建、语音整理和 AI 创建的定时备忘录不会自动开启闹钟；仍可在卡片小喇叭中手动开启。</p>
      </div>

      <div class="setting-group">
        <div class="group-title"><strong>提醒方式</strong><span>每次到点时的声音与震动</span></div>
        <div class="mode-grid">
          <button v-for="item in notificationModes" :key="item.value" type="button" class="mode-card" :class="{ active: form.notificationMode === item.value }" @click="form.notificationMode = item.value">
            <strong>{{ item.title }}</strong><small>{{ item.desc }}</small>
          </button>
        </div>
      </div>

      <div class="setting-group">
        <div class="group-title"><strong>响铃次数</strong><span>之后不再重复提示，除非备忘录本身设置了周期重复</span></div>
        <div class="choice-row">
          <button type="button" class="choice" :class="{ active: form.ringMode === 'once' }" @click="form.ringMode = 'once'">响 1 次</button>
          <button type="button" class="choice" :class="{ active: form.ringMode === 'three' }" @click="form.ringMode = 'three'">连续 3 次</button>
        </div>
        <label v-if="form.ringMode === 'three'" class="interval-field"><span>多次提醒间隔</span>
          <select v-model.number="form.followUpMinutes" :disabled="form.ringMode !== 'three'">
            <option :value="1">1 分钟</option><option :value="3">3 分钟</option><option :value="5">5 分钟</option><option :value="10">10 分钟</option>
          </select>
        </label>
      </div>

      <p class="platform-note">Android 不允许第三方 APP 静默向系统“时钟”写入条目。这里的备忘录闹钟由系统 AlarmManager 准点唤醒，并通过通知与全屏响铃页提醒；设置后会显示在 APP 内的闹钟栏。</p>
      <div class="actions"><button type="button" class="button button-primary" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存并应用' }}</button></div>
    </template>
  </section>
</template>

<style scoped>
.alarm-settings-panel { display: flex; flex-direction: column; gap: 12px; }
.setting-group { padding: 13px; border: 1px solid var(--glass-border); border-radius: 18px; background: var(--surface-tint); }
.group-title { display: flex; flex-direction: column; gap: 2px; margin-bottom: 9px; }
.group-title strong { color: var(--color-ink); font-size: 13.5px; }
.group-title span { color: var(--color-muted); font-size: 10.5px; line-height: 1.45; }
.choice-row { display: flex; flex-wrap: wrap; gap: 7px; }
.choice { border: 1px solid var(--glass-border); border-radius: 999px; padding: 7px 12px; background: var(--control-bg); color: var(--color-muted); font-size: 12px; font-weight: 600; cursor: pointer; }
.choice.active { border-color: rgba(79, 110, 247, .4); background: rgba(79, 110, 247, .13); color: var(--accent); }
.mode-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.mode-card { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 9px 10px; border: 1px solid var(--glass-border); border-radius: 13px; background: var(--control-bg); color: var(--color-ink); text-align: left; cursor: pointer; }
.mode-card strong { font-size: 12px; }
.mode-card small { color: var(--color-muted); font-size: 9.5px; line-height: 1.4; }
.mode-card.active { border-color: rgba(79, 110, 247, .4); background: rgba(79, 110, 247, .11); }
.hint { margin: 8px 0 0; color: var(--color-muted); font-size: 10.5px; line-height: 1.55; }
.platform-note { margin: 0; padding: 10px 12px; border: 1px solid var(--glass-border); border-radius: 14px; background: var(--field-bg); color: var(--color-muted); font-size: 10.5px; line-height: 1.6; }
.interval-field { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 10px; color: var(--color-ink); font-size: 12px; }
.interval-field select { border: 1px solid var(--glass-border); border-radius: 11px; padding: 6px 9px; background: var(--field-bg); color: var(--color-ink); }
.actions { display: flex; justify-content: flex-end; }
.button { border: 1px solid var(--glass-border); border-radius: 12px; padding: 9px 14px; cursor: pointer; }
.button:disabled { opacity: .55; cursor: wait; }
.button-primary { border-color: transparent; background: var(--accent); color: #fff; }
.notice { padding: 9px 11px; border-radius: 12px; font-size: 12px; }
.notice.error { background: var(--danger-surface); color: var(--danger-ink); }
.notice.success { background: rgba(16, 155, 128, .12); color: #0f766e; }
.empty-card { padding: 24px 16px; border-radius: 16px; color: var(--color-muted); text-align: center; font-size: 13px; }
[data-theme="dark"] .notice.success { color: #72d7c3; }
</style>
