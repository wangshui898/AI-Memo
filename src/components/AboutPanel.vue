<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { appIconUrl } from '@/constants/appIcons';
import { iconBridge } from '@/native/iconBridge';
import type { InstalledAppInfo } from '@/native/appUpdaterBridge';
import { getServiceRegistry } from '@/services/runtime';
import { useUpdateStore } from '@/stores/update';
import { setBackHandler } from '@/utils/backHandler';

const updateStore = useUpdateStore();
const { phase, checkResult, error, progress } = storeToRefs(updateStore);
const installed = ref<InstalledAppInfo>({ versionName: '1.0.0', versionCode: 0 });
const accelerator = ref('');
const savedAccelerator = ref('');
const acceleratorBusy = ref(false);
const acceleratorMessage = ref('');
const acceleratorError = ref(false);
const updateDialogOpen = ref(false);

const iconUrl = computed(() => appIconUrl(iconBridge.getStyle()));
const busy = computed(() => ['checking', 'downloading', 'ready', 'installing'].includes(phase.value));
const actionLabel = computed(() => {
  if (phase.value === 'downloading') return '取消下载';
  if (phase.value === 'permission' || phase.value === 'installer') return '继续安装';
  if (phase.value === 'error') return '重新下载';
  return '下载并安装更新';
});
const phaseTitle = computed(() => {
  if (phase.value === 'downloading') return '正在下载安装包';
  if (phase.value === 'ready') return '下载完成，校验通过';
  if (phase.value === 'installing') return '正在打开系统安装器';
  if (phase.value === 'permission') return '需要安装权限';
  if (phase.value === 'installer') return '等待系统安装确认';
  if (phase.value === 'error') return '本次下载未完成';
  return '准备下载';
});
const phaseHint = computed(() => {
  if (phase.value === 'permission') return '请在系统页面允许 AI-Memo 安装未知应用，返回后点击“继续安装”。';
  if (phase.value === 'installer') return '系统安装器已打开，AI-Memo 正在关闭；请确认安装，完成后重新打开即为新版本。';
  if (phase.value === 'ready' || phase.value === 'installing') return '安装包大小与 SHA-256 校验通过，正在切换到 Android 系统安装器。';
  if (phase.value === 'downloading') return '下载在原生后台线程执行，期间可继续使用闹钟、便签和其他页面。';
  return '下载完成后会直接打开 Android 系统安装器并关闭当前 APP；安装后重新打开即为新版本。';
});

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '大小未知';
  if (value === 0) return '0 KB';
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
  if (phase.value === 'available') updateDialogOpen.value = true;
}

async function startOrContinueUpdate(): Promise<void> {
  if (phase.value === 'downloading') {
    await updateStore.cancelDownload();
    return;
  }
  if (phase.value === 'permission' || phase.value === 'installer') {
    await updateStore.launchInstaller();
    return;
  }
  await updateStore.downloadAndInstall();
}

let disposeDialogBack: (() => void) | null = null;
watch(updateDialogOpen, (open) => {
  disposeDialogBack?.();
  disposeDialogBack = open ? setBackHandler(() => { updateDialogOpen.value = false; return true; }) : null;
});
onBeforeUnmount(() => disposeDialogBack?.());

onMounted(async () => {
  try {
    await load();
    await updateStore.hydrate();
    if (!(await updateStore.reconcileInstalled(installed.value)) && checkResult.value?.available
      && ['available', 'downloading', 'ready', 'installing', 'permission', 'installer'].includes(phase.value)) {
      updateDialogOpen.value = true;
    }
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
      <div class="card-heading"><span class="heading-icon">↻</span><div><h3>检查更新</h3><p>从 GitHub Release 获取正式版本</p></div></div>
      <button v-if="['idle','latest'].includes(phase) || (phase === 'error' && !checkResult?.available)" type="button" class="primary-action" :disabled="!getServiceRegistry().updates.available" @click="checkForUpdate">{{ getServiceRegistry().updates.available ? '检查更新' : '仅在 Android 应用中可用' }}</button>

      <div v-if="phase === 'checking'" class="state-box info">正在读取最新 Release 信息…</div>
      <div v-else-if="phase === 'latest'" class="state-box ok">当前已是最新版本，无需更新。</div>
      <div v-if="checkResult?.available" class="compact-update">
        <div class="compact-copy"><span>{{ phaseTitle }}</span><strong>v{{ checkResult.manifest.versionName }}</strong></div>
        <div v-if="phase !== 'available'" class="compact-progress" aria-hidden="true"><span :style="{ width: `${progress.percent}%` }"></span></div>
        <button type="button" class="compact-open" @click="updateDialogOpen = true">{{ phase === 'available' ? '查看更新' : `查看进度 ${progress.percent}%` }}</button>
      </div>

      <div v-if="phase === 'error' && error && !checkResult?.available" class="state-box error">{{ error }}</div>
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

    <Teleport to="body">
      <Transition name="update-dialog">
        <div v-if="updateDialogOpen && checkResult?.available" class="update-dialog-mask" @click.self="updateDialogOpen = false">
          <section class="update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-dialog-title">
            <header class="dialog-head">
              <span class="dialog-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" /></svg></span>
              <div class="dialog-title"><span>发现新版本</span><h2 id="update-dialog-title">AI-Memo <strong>v{{ checkResult.manifest.versionName }}</strong></h2></div>
              <button type="button" class="dialog-close" aria-label="关闭更新卡片" @click="updateDialogOpen = false">×</button>
            </header>

            <div class="version-route">
              <span>当前 v{{ installed.versionName }}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M14 7l5 5-5 5" /></svg>
              <span class="latest-version">最新 v{{ checkResult.manifest.versionName }}</span>
              <small>{{ formatBytes(checkResult.manifest.size) }}</small>
            </div>

            <section class="notes-panel">
              <h3>更新内容</h3>
              <p>{{ checkResult.manifest.notes || '本次更新包含体验优化与问题修复，建议下载安装。' }}</p>
            </section>

            <section class="progress-panel" :class="{ active: phase === 'downloading', complete: ['ready', 'installing', 'installer'].includes(phase), failed: phase === 'error' }">
              <div class="progress-title"><span>{{ phaseTitle }}</span><strong>{{ progress.percent }}%</strong></div>
              <div class="dialog-progress-track" role="progressbar" aria-label="更新下载进度" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="progress.percent"><span :style="{ width: `${progress.percent}%` }"></span></div>
              <div class="progress-meta"><span>{{ formatBytes(progress.downloaded) }} / {{ formatBytes(progress.total || checkResult.manifest.size) }}</span><span>{{ phaseHint }}</span></div>
            </section>

            <div v-if="error" class="dialog-error" role="alert">{{ error }}</div>
            <p v-if="phase === 'permission'" class="dialog-hint permission">请在系统页面允许本应用安装未知应用，返回后点击“继续安装”。</p>
            <p v-else-if="phase !== 'installer'" class="dialog-hint">下载与校验都在后台完成；只有大小、SHA-256 和版本号全部通过才会打开系统安装器。</p>

            <footer class="dialog-actions">
              <button type="button" class="dialog-secondary" @click="updateDialogOpen = false">{{ phase === 'downloading' ? '后台下载' : '稍后再说' }}</button>
              <button v-if="['available', 'downloading', 'permission', 'installer', 'error'].includes(phase)" type="button" class="dialog-primary" :class="{ cancel: phase === 'downloading' }" @click="startOrContinueUpdate">{{ actionLabel }}</button>
            </footer>
          </section>
        </div>
      </Transition>
    </Teleport>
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
.compact-update { display: grid; grid-template-areas: "copy button" "bar bar"; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 7px 9px; padding: 10px 11px; border: 1px solid rgba(79, 140, 255, .2); border-radius: 15px; background: linear-gradient(135deg, rgba(79, 140, 255, .1), rgba(111, 184, 238, .08) 58%, rgba(16, 155, 128, .07)); }
.compact-copy { grid-area: copy; display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.compact-copy span { color: var(--color-muted); font-size: 10.5px; }
.compact-copy strong { color: #355fa9; font-size: 13.5px; }
.compact-open { grid-area: button; min-height: 32px; padding: 0 11px; border: 1px solid rgba(79, 140, 255, .26); border-radius: 11px; background: rgba(79, 140, 255, .11); color: #376bc8; font-size: 11.5px; font-weight: 700; cursor: pointer; transition: transform .15s ease, background .15s ease; }
.compact-open:active { transform: scale(.95); }
.compact-progress { grid-area: bar; height: 5px; overflow: hidden; border-radius: 999px; background: rgba(79, 140, 255, .13); }
.compact-progress span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #4f8cff, #58c2ce); transition: width .2s ease; }
.update-dialog-mask { position: fixed; inset: 0; z-index: 82; display: flex; align-items: center; justify-content: center; padding: calc(var(--safe-top) + 16px) 16px calc(var(--safe-bottom) + 16px); background: rgba(19, 28, 48, .38); backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px); }
.update-dialog { display: flex; flex-direction: column; gap: 13px; width: min(100%, 440px); max-height: 100%; padding: 18px; overflow-y: auto; border: 1px solid rgba(255, 255, 255, .82); border-radius: 27px; background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 50%, #eaf8f7 100%); box-shadow: 0 28px 76px rgba(24, 39, 78, .32), 0 2px 10px rgba(24, 39, 78, .1); color: var(--color-ink); }
.dialog-head { display: flex; align-items: center; gap: 11px; }
.dialog-icon { display: grid; place-items: center; flex: none; width: 43px; height: 43px; border-radius: 15px; background: linear-gradient(135deg, #4f8cff, #56b9d8); color: #fff; box-shadow: 0 9px 22px rgba(79, 140, 255, .28); }
.dialog-icon svg { width: 23px; height: 23px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.dialog-title { flex: 1; min-width: 0; }
.dialog-title > span { color: var(--color-muted); font-size: 10.5px; font-weight: 650; letter-spacing: .08em; }
.dialog-title h2 { margin: 2px 0 0; color: var(--color-ink); font-size: 18px; line-height: 1.25; }
.dialog-title h2 strong { color: #3c73d8; font-weight: 750; overflow-wrap: anywhere; }
.dialog-close { display: grid; place-items: center; flex: none; width: 32px; height: 32px; padding: 0; border: 1px solid rgba(110, 128, 165, .16); border-radius: 50%; background: rgba(255, 255, 255, .58); color: var(--color-muted); font-size: 21px; line-height: 1; cursor: pointer; transition: transform .15s ease, background .15s ease; }
.dialog-close:active { transform: scale(.9); }
.version-route { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; padding: 9px 11px; border: 1px solid rgba(79, 140, 255, .16); border-radius: 14px; background: rgba(255, 255, 255, .48); color: var(--color-muted); font-size: 11px; }
.version-route svg { width: 15px; height: 15px; fill: none; stroke: #6487cb; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.version-route .latest-version { color: #376bc8; font-weight: 750; }
.version-route small { margin-left: auto; color: var(--color-muted); font-size: 10px; }
.notes-panel { padding: 12px 13px; border: 1px solid rgba(117, 111, 190, .15); border-radius: 16px; background: rgba(255, 255, 255, .46); }
.notes-panel h3 { margin: 0 0 6px; color: var(--color-ink); font-size: 12.5px; font-weight: 750; }
.notes-panel p { max-height: 168px; margin: 0; padding-right: 3px; overflow-y: auto; color: var(--color-ink); font-size: 12px; line-height: 1.62; white-space: pre-wrap; overflow-wrap: anywhere; opacity: .84; }
.progress-panel { display: flex; flex-direction: column; gap: 8px; padding: 12px 13px; border: 1px solid rgba(79, 140, 255, .18); border-radius: 16px; background: linear-gradient(135deg, rgba(79, 140, 255, .1), rgba(92, 194, 206, .08)); }
.progress-title { display: flex; align-items: center; justify-content: space-between; gap: 10px; color: var(--color-ink); font-size: 12px; font-weight: 650; }
.progress-title strong { color: #376bc8; font-size: 15px; font-variant-numeric: tabular-nums; }
.dialog-progress-track { height: 10px; overflow: hidden; border-radius: 999px; background: rgba(79, 140, 255, .16); box-shadow: inset 0 1px 2px rgba(38, 52, 96, .08); }
.dialog-progress-track span { position: relative; display: block; height: 100%; overflow: hidden; border-radius: inherit; background: linear-gradient(90deg, #4f8cff, #5cbddf 58%, #3fc0a6); transition: width .22s ease; }
.progress-panel.active .dialog-progress-track span::after { position: absolute; inset: 0; background: linear-gradient(105deg, transparent 20%, rgba(255,255,255,.48) 48%, transparent 76%); animation: updateShimmer 1.15s linear infinite; content: ""; }
.progress-panel.complete { border-color: rgba(16, 155, 128, .24); background: linear-gradient(135deg, rgba(16, 155, 128, .11), rgba(79, 140, 255, .08)); }
.progress-panel.failed { border-color: rgba(220, 38, 38, .2); background: linear-gradient(135deg, rgba(220, 38, 38, .08), rgba(245, 158, 11, .07)); }
.progress-meta { display: flex; flex-direction: column; gap: 3px; color: var(--color-muted); font-size: 10px; line-height: 1.48; }
.progress-meta span:first-child { font-variant-numeric: tabular-nums; }
.dialog-error { padding: 9px 11px; border-radius: 12px; background: rgba(220, 38, 38, .1); color: #b42318; font-size: 11px; line-height: 1.5; overflow-wrap: anywhere; }
.dialog-hint { margin: -2px 2px 0; color: var(--color-muted); font-size: 10.5px; line-height: 1.5; }
.dialog-hint.permission { color: #9a5b08; }
.dialog-actions { display: grid; grid-template-columns: minmax(0, .82fr) minmax(0, 1.18fr); gap: 8px; margin-top: 1px; }
.dialog-secondary, .dialog-primary { min-height: 42px; padding: 0 12px; border-radius: 14px; font-size: 12.5px; font-weight: 700; cursor: pointer; transition: transform .15s ease, filter .15s ease, background .15s ease; }
.dialog-secondary { border: 1px solid rgba(112, 129, 166, .2); background: rgba(255, 255, 255, .58); color: var(--color-ink); }
.dialog-primary { border: 1px solid transparent; background: linear-gradient(135deg, #4f8cff, #4ba8d5); color: #fff; box-shadow: 0 9px 22px rgba(79, 140, 255, .26); }
.dialog-primary.cancel { background: rgba(255, 255, 255, .58); color: var(--color-ink); box-shadow: none; }
.dialog-secondary:active, .dialog-primary:active { transform: scale(.965); }
.update-dialog-enter-active, .update-dialog-leave-active { transition: opacity .18s ease; }
.update-dialog-enter-active .update-dialog, .update-dialog-leave-active .update-dialog { transition: transform .22s cubic-bezier(.2, .8, .2, 1), opacity .18s ease; }
.update-dialog-enter-from, .update-dialog-leave-to { opacity: 0; }
.update-dialog-enter-from .update-dialog, .update-dialog-leave-to .update-dialog { opacity: 0; transform: translateY(12px) scale(.965); }
@keyframes updateShimmer { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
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
[data-theme="dark"] .compact-copy strong, [data-theme="dark"] .dialog-title h2 strong, [data-theme="dark"] .progress-title strong, [data-theme="dark"] .version-route .latest-version { color: #9fc4ff; }
[data-theme="dark"] .compact-open { color: #a9c8ff; }
[data-theme="dark"] .state-box.ok, [data-theme="dark"] .source-message { color: #7de4cf !important; }
[data-theme="dark"] .update-dialog { border-color: rgba(255,255,255,.14); background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%); box-shadow: 0 28px 76px rgba(0,0,0,.55); color: #edf2f7; }
[data-theme="dark"] .dialog-close, [data-theme="dark"] .dialog-secondary, [data-theme="dark"] .dialog-primary.cancel { border-color: rgba(255,255,255,.12); background: rgba(255,255,255,.08); color: #edf2f7; }
[data-theme="dark"] .version-route, [data-theme="dark"] .notes-panel { border-color: rgba(255,255,255,.09); background: rgba(255,255,255,.055); }
[data-theme="dark"] .notes-panel h3, [data-theme="dark"] .notes-panel p { color: #edf2f7; }
[data-theme="dark"] .dialog-error { background: rgba(248,113,113,.14); color: #ffb4b9; }
[data-theme="dark"] .dialog-hint.permission { color: #f5cc7a; }
@media (prefers-reduced-motion: reduce) { .primary-action, .secondary-action, .compact-progress span, .dialog-progress-track span, .update-dialog, .update-dialog-mask { transition: none; } .progress-panel.active .dialog-progress-track span::after { animation: none; } }
</style>
