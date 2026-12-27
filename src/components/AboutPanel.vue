<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { appIconUrl } from '@/constants/appIcons';
import { iconBridge } from '@/native/iconBridge';
import type { InstalledAppInfo, UpdateDownloadProgress } from '@/native/appUpdaterBridge';
import { getServiceRegistry } from '@/services/runtime';
import type { UpdateCheckResult } from '@/services';

type UpdatePhase = 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'installing' | 'permission' | 'installer' | 'error';

const installed = ref<InstalledAppInfo>({ versionName: '1.0.0', versionCode: 0 });
const accelerator = ref('');
const savedAccelerator = ref('');
const acceleratorBusy = ref(false);
const acceleratorMessage = ref('');
const acceleratorError = ref(false);
const phase = ref<UpdatePhase>('idle');
const checkResult = ref<UpdateCheckResult | null>(null);
const error = ref('');
const progress = ref<UpdateDownloadProgress>({ downloaded: 0, total: 0, percent: 0 });
let downloadedPath = '';

const iconUrl = computed(() => appIconUrl(iconBridge.getStyle()));
const busy = computed(() => ['checking', 'downloading', 'ready', 'installing'].includes(phase.value));
const actionLabel = computed(() => {
  if (phase.value === 'downloading') return '取消下载';
  if (phase.value === 'permission' || phase.value === 'installer') return '继续安装';
  return '下载并安装更新';
});

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '大小未知';
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)} MB`;
  return `${Math.ceil(value / 1024)} KB`;
}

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
    checkResult.value = null;
    phase.value = 'idle';
    error.value = '';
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
  phase.value = 'checking';
  error.value = '';
  checkResult.value = null;
  downloadedPath = '';
  try {
    const result = await getServiceRegistry().updates.checkForUpdate(installed.value);
    checkResult.value = result;
    phase.value = result.available ? 'available' : 'latest';
  } catch (cause) {
    phase.value = 'error';
    error.value = cause instanceof Error ? cause.message : '检查更新失败。';
  }
}

async function launchInstaller(): Promise<void> {
  if (!downloadedPath) return;
  phase.value = 'installing';
  error.value = '';
  try {
    const result = await getServiceRegistry().updates.installDownloaded(downloadedPath);
    phase.value = result.requiresPermission ? 'permission' : 'installer';
  } catch (cause) {
    phase.value = 'error';
    error.value = cause instanceof Error ? cause.message : '无法打开系统安装器。';
  }
}

async function startOrContinueUpdate(): Promise<void> {
  if (phase.value === 'downloading') {
    await getServiceRegistry().updates.cancelDownload().catch(() => undefined);
    return;
  }
  if (phase.value === 'permission' || phase.value === 'installer') {
    await launchInstaller();
    return;
  }
  const result = checkResult.value;
  if (!result?.available) return;
  phase.value = 'downloading';
  progress.value = { downloaded: 0, total: result.manifest.size, percent: 0 };
  error.value = '';
  try {
    const downloaded = await getServiceRegistry().updates.downloadUpdate(
      result.manifest,
      result.acceleratorPrefix,
      (next) => { progress.value = next; },
    );
    downloadedPath = downloaded.path;
    phase.value = 'ready';
    await launchInstaller();
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '下载更新失败。';
    if (message.includes('取消')) {
      phase.value = 'available';
      error.value = '已取消下载，可稍后重试。';
    } else {
      phase.value = 'error';
      error.value = message;
    }
  }
}

onMounted(async () => {
  try {
    await load();
  } catch (cause) {
    phase.value = 'error';
    error.value = cause instanceof Error ? cause.message : '读取应用版本失败。';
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
      <div class="card-heading"><span class="heading-icon">↻</span><div><h3>检查更新</h3><p>从 GitHub Release 获取正式版本；安装包会校验 SHA-256 后交给 Android 系统安装器。</p></div></div>
      <button v-if="['idle','latest','error'].includes(phase)" type="button" class="primary-action" :disabled="!getServiceRegistry().updates.available" @click="checkForUpdate">{{ getServiceRegistry().updates.available ? '检查更新' : '仅在 Android 应用中可用' }}</button>

      <div v-if="phase === 'checking'" class="state-box info">正在读取最新 Release 信息…</div>
      <div v-else-if="phase === 'latest'" class="state-box ok">当前已是最新版本，无需更新。</div>
      <div v-else-if="checkResult?.available" class="release-box">
        <div class="release-head"><strong>发现新版本 v{{ checkResult.manifest.versionName }}</strong><span>{{ formatBytes(checkResult.manifest.size) }}</span></div>
        <p v-if="checkResult.manifest.notes" class="release-notes">{{ checkResult.manifest.notes }}</p>

        <div v-if="phase === 'downloading' || phase === 'ready' || phase === 'installing' || phase === 'permission' || phase === 'installer'" class="download-area">
          <div class="progress-head"><span>{{ phase === 'downloading' ? '正在下载安装包' : phase === 'ready' ? '下载完成，校验通过' : phase === 'installing' ? '正在打开系统安装器' : phase === 'permission' ? '需要安装权限' : '等待系统安装确认' }}</span><strong>{{ progress.percent }}%</strong></div>
          <div class="progress-track"><span :style="{ width: `${progress.percent}%` }"></span></div>
          <small>{{ formatBytes(progress.downloaded) }} / {{ formatBytes(progress.total) }}</small>
          <p v-if="phase === 'permission'" class="install-hint">请在系统页面允许本应用安装未知应用，返回后点击“继续安装”。</p>
          <p v-else-if="phase === 'installer'" class="install-hint ok">已打开 Android 系统安装器，请按系统提示确认更新。</p>
          <p v-else-if="phase === 'downloading'" class="install-hint">加速源失败时会自动回退官方地址；校验失败不会进入安装。</p>
        </div>

        <div v-if="phase === 'available' || phase === 'downloading' || phase === 'permission' || phase === 'installer'" class="update-actions">
          <button type="button" class="primary-action" :class="{ secondary: phase === 'downloading' }" @click="startOrContinueUpdate">{{ actionLabel }}</button>
        </div>
      </div>

      <div v-if="phase === 'error' && error" class="state-box error">{{ error }}</div>
      <p v-else-if="error" class="inline-warning">{{ error }}</p>
    </section>

    <details class="source-card glass-surface">
      <summary><span>加速器配置</span><small>{{ savedAccelerator ? '正在使用自定义加速器' : '默认使用公共加速器 ghproxy.com' }}</small></summary>
      <div class="source-body">
        <label for="update-accelerator">自定义加速器前缀（可选）</label>
        <input id="update-accelerator" v-model="accelerator" type="url" maxlength="500" placeholder="https://ghproxy.com/" autocomplete="off" />
        <p>不配置时默认使用公共加速器 <code>https://ghproxy.com/</code>；配置后优先使用配置项。加速器失败或清单无效时自动回退 GitHub 官方源。</p>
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
.about-hero h3 { margin: 0; color: var(--color-ink); font-size: 17px; }
.about-hero p { margin: 2px 0 4px; color: var(--color-muted); font-size: 11.5px; }
.about-hero span { color: var(--accent); font-size: 11px; font-weight: 650; }
.update-card { display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: 22px; }
.card-heading { display: flex; align-items: flex-start; gap: 9px; }
.heading-icon { display: grid; place-items: center; flex: none; width: 34px; height: 34px; border-radius: 12px; background: rgba(79, 140, 255, .12); color: var(--accent); font-size: 20px; font-weight: 700; }
.card-heading h3 { margin: 0; color: var(--color-ink); font-size: 14px; }
.card-heading p { margin: 2px 0 0; color: var(--color-muted); font-size: 10.5px; line-height: 1.5; }
.primary-action, .secondary-action { min-height: 39px; border: 1px solid transparent; border-radius: 13px; padding: 0 14px; font-size: 12px; font-weight: 650; cursor: pointer; transition: transform .15s ease, opacity .15s ease; }
.primary-action { width: 100%; background: var(--accent); color: #fff; box-shadow: 0 6px 16px rgba(79, 140, 255, .22); }
.primary-action.secondary, .secondary-action { border-color: var(--glass-border); background: var(--control-bg); color: var(--color-ink); box-shadow: none; }
.primary-action:active:not(:disabled), .secondary-action:active:not(:disabled) { transform: scale(.975); }
.primary-action:disabled, .secondary-action:disabled { opacity: .46; cursor: default; }
.state-box { padding: 10px 12px; border-radius: 13px; font-size: 12px; line-height: 1.5; }
.state-box.info { background: rgba(79, 140, 255, .09); color: var(--accent); }
.state-box.ok { background: rgba(16, 155, 128, .1); color: #0f8b74; }
.state-box.error { background: var(--danger-surface); color: var(--danger-ink); }
.release-box { display: flex; flex-direction: column; gap: 9px; padding: 11px; border: 1px solid rgba(79, 140, 255, .18); border-radius: 16px; background: rgba(79, 140, 255, .06); }
.release-head, .progress-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.release-head strong { color: #355fa9; font-size: 13px; }
.release-head span { color: var(--color-muted); font-size: 10.5px; }
.release-notes { max-height: 150px; margin: 0; padding: 8px 10px; overflow-y: auto; border-radius: 10px; background: var(--surface-tint); color: var(--color-ink); font-size: 11px; line-height: 1.55; white-space: pre-wrap; }
.download-area { display: flex; flex-direction: column; gap: 5px; }
.progress-head { color: var(--color-ink); font-size: 11px; }
.progress-head strong { color: var(--accent); }
.progress-track { height: 7px; overflow: hidden; border-radius: 999px; background: rgba(79, 140, 255, .14); }
.progress-track span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #4f8cff, #6fb8ee); transition: width .2s ease; }
.download-area small { color: var(--color-muted); font-size: 9.5px; font-variant-numeric: tabular-nums; }
.install-hint { margin: 2px 0 0; color: var(--color-muted); font-size: 10.5px; line-height: 1.45; }
.install-hint.ok { color: #0f8b74; }
.inline-warning { margin: 0; color: var(--danger-ink); font-size: 11px; line-height: 1.5; }
.source-card { overflow: hidden; border-radius: 20px; }
.source-card summary { display: flex; flex-direction: column; gap: 2px; padding: 12px 14px; cursor: pointer; list-style: none; }
.source-card summary::-webkit-details-marker { display: none; }
.source-card summary span { color: var(--color-ink); font-size: 13px; font-weight: 700; }
.source-card summary small { color: var(--color-muted); font-size: 10.5px; }
.source-body { display: flex; flex-direction: column; gap: 7px; padding: 12px 14px 14px; border-top: 1px solid var(--separator); }
.source-body label { color: var(--color-ink); font-size: 11.5px; font-weight: 650; }
.source-body input { width: 100%; min-height: 39px; border: 1px solid var(--glass-border); border-radius: 12px; outline: 0; background: var(--field-bg); padding: 0 11px; color: var(--color-ink); font: inherit; font-size: 12px; }
.source-body input:focus { border-color: rgba(79, 140, 255, .5); box-shadow: 0 0 0 3px rgba(79, 140, 255, .1); }
.source-body p { margin: 0; color: var(--color-muted); font-size: 10.5px; line-height: 1.5; }
.source-body code { padding: 1px 4px; border-radius: 5px; background: var(--surface-tint); color: var(--color-ink); font-size: 10px; }
.source-actions { display: grid; grid-template-columns: 1.1fr .9fr; gap: 8px; }
.source-message { color: #0f8b74 !important; }
.source-message.error { color: var(--danger-ink) !important; }
[data-theme="dark"] .release-head strong { color: #a9c4f5; }
[data-theme="dark"] .state-box.ok, [data-theme="dark"] .install-hint.ok, [data-theme="dark"] .source-message { color: #7de4cf !important; }
@media (prefers-reduced-motion: reduce) { .primary-action, .secondary-action, .progress-track span { transition: none; } }
</style>
