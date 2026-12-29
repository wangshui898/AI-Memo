<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { appIconUrl } from '@/constants/appIcons';
import { iconBridge } from '@/native/iconBridge';
import type { InstalledAppInfo } from '@/native/appUpdaterBridge';
import { getServiceRegistry } from '@/services/runtime';
import { useUpdateStore } from '@/stores/update';
import SettingInfo from '@/components/SettingInfo.vue';

const updateStore = useUpdateStore();
const { phase, checkResult, error, progress } = storeToRefs(updateStore);
const installed = ref<InstalledAppInfo>({ versionName: '1.0.0', versionCode: 0 });
const accelerator = ref('');
const savedAccelerator = ref('');
const acceleratorBusy = ref(false);
const acceleratorMessage = ref('');
const acceleratorError = ref(false);

const iconUrl = computed(() => appIconUrl(iconBridge.getStyle()));
const busy = computed(() => ['checking', 'downloading', 'ready', 'installing'].includes(phase.value));
const phaseTitle = computed(() => {
  if (phase.value === 'downloading') return '正在下载安装包';
  if (phase.value === 'ready') return '下载完成，校验通过';
  if (phase.value === 'installing') return '正在打开系统安装器';
  if (phase.value === 'permission') return '需要安装权限';
  if (phase.value === 'installer') return '等待系统安装确认';
  if (phase.value === 'error') return '本次下载未完成';
  return '准备下载';
});
async function load(): Promise<void> {
  const service = getServiceRegistry().updates;
  installed.value = await service.getInstalledInfo();
  savedAccelerator.value = await service.getAccelerator();
  accelerator.value = savedAccelerator.value;
}

async function saveAccelerator(): Promise<void> {
  if (acceleratorBusy.value || busy.value) return;
  acceleratorBusy.value = true;
  acceleratorMessage.value = '';
  acceleratorError.value = false;
  try {
    const normalized = await getServiceRegistry().updates.saveAccelerator(accelerator.value);
    savedAccelerator.value = normalized;
    accelerator.value = normalized;
    acceleratorMessage.value = normalized ? '自定义加速器已保存，检查更新时会优先使用。' : '已恢复默认公共加速器 ghproxy.com。';
    await updateStore.resetCheck();
  } catch (cause) {
    acceleratorError.value = true;
    acceleratorMessage.value = cause instanceof Error ? cause.message : '保存更新加速地址失败。';
  } finally {
    acceleratorBusy.value = false;
  }
}

async function resetAccelerator(): Promise<void> {
  accelerator.value = '';
  await saveAccelerator();
}

async function checkForUpdate(): Promise<void> {
  if (busy.value) return;
  await updateStore.checkForUpdate(installed.value);
}

onMounted(async () => {
  try {
    await load();
    await updateStore.hydrate();
    await updateStore.reconcileInstalled(installed.value);
  } catch (cause) {
    updateStore.phase = 'error';
    updateStore.error = cause instanceof Error ? cause.message : '读取应用版本失败。';
    await updateStore.persist();
  }
});
</script>

<template>
  <section class="about-panel">
    <div class="about-hero glass-surface">
      <img :src="iconUrl" alt="AI-Memo 图标" />
      <div><h3>AI-Memo</h3><p>本地优先的智能备忘录</p><span>版本 {{ installed.versionName }}<template v-if="installed.versionCode > 0"> · 构建 {{ installed.versionCode }}</template></span></div>
    </div>

    <section class="update-card glass-surface">
      <div class="card-heading"><span class="heading-icon">↻</span><div><h3>检查更新 <SettingInfo text="从 GitHub Release 获取正式版本。普通版本仅在手动检查时提示；标记为重大更新的版本会在 APP 启动或回到前台时自动弹窗。" /></h3></div></div>
      <button v-if="['idle','latest'].includes(phase) || (phase === 'error' && !checkResult?.available)" type="button" class="primary-action" :disabled="!getServiceRegistry().updates.available" @click="checkForUpdate">{{ getServiceRegistry().updates.available ? '检查更新' : '仅在 Android 应用中可用' }}</button>

      <div v-if="phase === 'checking'" class="state-box info">正在读取最新 Release 信息…</div>
      <div v-else-if="phase === 'latest'" class="state-box ok">当前已是最新版本，无需更新。</div>
      <div v-if="checkResult?.available" class="compact-update">
        <div class="compact-copy"><span>{{ phaseTitle }}</span><strong>v{{ checkResult.manifest.versionName }}</strong></div>
        <div v-if="phase !== 'available'" class="compact-progress" aria-hidden="true"><span :style="{ width: `${progress.percent}%` }"></span></div>
        <button type="button" class="compact-open" @click="updateStore.openUpdateDialog('manual')">{{ phase === 'available' ? '查看更新' : `查看进度 ${progress.percent}%` }}</button>
      </div>

      <div v-if="phase === 'error' && error && !checkResult?.available" class="state-box error">{{ error }}</div>
      <p v-else-if="error" class="inline-warning">{{ error }}</p>
    </section>

    <details class="source-card glass-surface">
      <summary><span>加速器配置</span><small>{{ savedAccelerator ? '正在使用自定义加速器' : '默认使用公共加速器 ghproxy.com' }}</small></summary>
      <div class="source-body">
        <div class="source-field-head"><label for="update-accelerator">自定义加速器前缀（可选）</label><SettingInfo text="不配置时默认使用公共加速器 https://ghproxy.com/；配置后同时请求自定义加速地址和 GitHub 官方地址，使用先返回的有效清单。" /></div>
        <input id="update-accelerator" v-model="accelerator" type="url" maxlength="500" placeholder="https://ghproxy.com/" autocomplete="off" />
        <div class="source-actions">
          <button type="button" class="primary-action" :disabled="acceleratorBusy || busy" @click="saveAccelerator">{{ acceleratorBusy ? '保存中…' : '保存配置' }}</button>
          <button type="button" class="secondary-action" :disabled="acceleratorBusy || busy || !savedAccelerator" @click="resetAccelerator">恢复默认</button>
        </div>
        <p v-if="acceleratorMessage" class="source-message" :class="{ error: acceleratorError }">{{ acceleratorMessage }}</p>
      </div>
    </details>

  </section>
</template>

<style scoped>
.about-panel { display: flex; flex-direction: column; gap: 12px; }
.about-hero { display: flex; align-items: center; gap: 12px; padding: 15px; border-radius: 22px; }
.about-hero img { flex: none; width: 58px; height: 58px; border-radius: 16px; object-fit: cover; box-shadow: 0 8px 20px rgba(38, 52, 96, .16); }
.about-hero h3 { margin: 0; color: var(--color-ink); font-size: calc(17px * var(--font-scale-heading)); }
.about-hero p { margin: 2px 0 4px; color: var(--color-muted); font-size: calc(11.5px * var(--font-scale-control)); }
.about-hero span { color: var(--accent); font-size: calc(11px * var(--font-scale-caption)); font-weight: 650; }
.update-card { display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: 22px; }
.card-heading { display: flex; align-items: flex-start; gap: 9px; }
.heading-icon { display: grid; place-items: center; flex: none; width: 34px; min-height: 34px; height: auto; border-radius: 12px; background: rgba(79, 140, 255, .12); color: var(--accent); font-size: calc(20px * var(--font-scale-title)); font-weight: 700; }
.card-heading h3 { margin: 0; color: var(--color-ink); font-size: calc(14px * var(--font-scale-body)); }
.card-heading p { margin: 2px 0 0; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.5; }
.primary-action, .secondary-action { min-height: 39px; border: 1px solid transparent; border-radius: 13px; padding: 0 14px; font-size: calc(12px * var(--font-scale-control)); font-weight: 650; cursor: pointer; transition: transform .15s ease, opacity .15s ease; }
.primary-action { width: 100%; background: var(--accent); color: #fff; box-shadow: 0 6px 16px rgba(79, 140, 255, .22); }
.primary-action.secondary, .secondary-action { border-color: var(--glass-border); background: var(--control-bg); color: var(--color-ink); box-shadow: none; }
.primary-action:active:not(:disabled), .secondary-action:active:not(:disabled) { transform: scale(.975); }
.primary-action:disabled, .secondary-action:disabled { opacity: .46; cursor: default; }
.state-box { padding: 10px 12px; border-radius: 13px; font-size: calc(12px * var(--font-scale-control)); line-height: 1.5; }
.state-box.info { background: rgba(79, 140, 255, .09); color: var(--accent); }
.state-box.ok { background: rgba(16, 155, 128, .1); color: #0f8b74; }
.state-box.error { background: var(--danger-surface); color: var(--danger-ink); }
.compact-update { display: grid; grid-template-areas: "copy button" "bar bar"; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 7px 9px; padding: 10px 11px; border: 1px solid rgba(79, 140, 255, .2); border-radius: 15px; background: linear-gradient(135deg, rgba(79, 140, 255, .1), rgba(111, 184, 238, .08) 58%, rgba(16, 155, 128, .07)); }
.compact-copy { grid-area: copy; display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.compact-copy span { color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); }
.compact-copy strong { color: #355fa9; font-size: calc(13.5px * var(--font-scale-control)); }
.compact-open { grid-area: button; min-height: 32px; padding: 0 11px; border: 1px solid rgba(79, 140, 255, .26); border-radius: 11px; background: rgba(79, 140, 255, .11); color: #376bc8; font-size: calc(11.5px * var(--font-scale-control)); font-weight: 700; cursor: pointer; transition: transform .15s ease, background .15s ease; }
.compact-open:active { transform: scale(.95); }
.compact-progress { grid-area: bar; height: 5px; overflow: hidden; border-radius: 999px; background: rgba(79, 140, 255, .13); }
.compact-progress span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #4f8cff, #58c2ce); transition: width .2s ease; }
.inline-warning { margin: 0; color: var(--danger-ink); font-size: calc(11px * var(--font-scale-caption)); line-height: 1.5; }
.source-card { overflow: hidden; border-radius: 20px; }
.source-card summary { display: flex; flex-direction: column; gap: 2px; padding: 12px 14px; cursor: pointer; list-style: none; }
.source-card summary::-webkit-details-marker { display: none; }
.source-card summary span { color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); font-weight: 700; }
.source-card summary small { color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); }
.source-body { display: flex; flex-direction: column; gap: 7px; padding: 12px 14px 14px; border-top: 1px solid var(--separator); }
.source-body label { color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 650; }
.source-field-head { display: flex; align-items: center; gap: 6px; }
.source-body input { width: 100%; min-height: 39px; border: 1px solid var(--glass-border); border-radius: 12px; outline: 0; background: var(--field-bg); padding: 0 11px; color: var(--color-ink); font: inherit; font-size: calc(12px * var(--font-scale-control)); }
.source-body input:focus { border-color: rgba(79, 140, 255, .5); box-shadow: 0 0 0 3px rgba(79, 140, 255, .1); }
.source-body p { margin: 0; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.5; }
.source-body code { padding: 1px 4px; border-radius: 5px; background: var(--surface-tint); color: var(--color-ink); font-size: calc(10px * var(--font-scale-caption)); }
.source-actions { display: grid; grid-template-columns: 1.1fr .9fr; gap: 8px; }
.source-message { color: #0f8b74 !important; }
.source-message.error { color: var(--danger-ink) !important; }
[data-theme="dark"] .compact-copy strong { color: #9fc4ff; }
[data-theme="dark"] .compact-open { color: #a9c8ff; }
[data-theme="dark"] .state-box.ok, [data-theme="dark"] .source-message { color: #7de4cf !important; }
@media (prefers-reduced-motion: reduce) { .primary-action, .secondary-action, .compact-progress span { transition: none; } }
</style>
