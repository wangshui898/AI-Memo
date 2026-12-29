<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useUpdateStore } from '@/stores/update';
import { setBackHandler } from '@/utils/backHandler';

const store = useUpdateStore();
const { phase, checkResult, error, progress, dialogOpen, dialogKind } = storeToRefs(store);
const visible = computed(() => dialogOpen.value && Boolean(checkResult.value?.available));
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
const secondaryLabel = computed(() => {
  if (phase.value === 'downloading') return '后台下载';
  if (dialogKind.value === 'major' && phase.value === 'available') return '7天内不再提醒';
  return '稍后再说';
});

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '大小未知';
  if (value === 0) return '0 KB';
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)} MB`;
  return `${Math.ceil(value / 1024)} KB`;
}

function close(): void {
  store.closeUpdateDialog();
}

async function handleSecondary(): Promise<void> {
  if (dialogKind.value === 'major' && phase.value === 'available') {
    await store.snoozeMajorUpdate();
    return;
  }
  close();
}

async function startOrContinue(): Promise<void> {
  if (phase.value === 'downloading') {
    await store.cancelDownload();
    return;
  }
  if (phase.value === 'permission' || phase.value === 'installer') {
    await store.launchInstaller();
    return;
  }
  await store.downloadAndInstall();
}

let disposeBack: (() => void) | null = null;
watch(visible, (open) => {
  disposeBack?.();
  disposeBack = open ? setBackHandler(() => { close(); return true; }) : null;
});
onBeforeUnmount(() => disposeBack?.());
</script>

<template>
  <Teleport to="body">
    <Transition name="update-dialog">
      <div v-if="visible && checkResult" class="update-dialog-mask" @click.self="close">
        <section class="update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-dialog-title">
          <header class="dialog-head">
            <span class="dialog-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" /></svg></span>
            <div class="dialog-title"><span>{{ dialogKind === 'major' ? '重要更新' : '发现新版本' }}</span><h2 id="update-dialog-title">AI-Memo <strong>v{{ checkResult.manifest.versionName }}</strong></h2></div>
            <button type="button" class="dialog-close" aria-label="关闭更新卡片" @click="close">×</button>
          </header>

          <div class="version-route">
            <span>当前 v{{ checkResult.current.versionName }}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M14 7l5 5-5 5" /></svg>
            <span class="latest-version">最新 v{{ checkResult.manifest.versionName }}</span>
            <small>{{ formatBytes(checkResult.manifest.size) }}</small>
          </div>

          <section class="notes-panel">
            <h3>更新内容</h3>
            <p>{{ checkResult.manifest.notes || '本次更新包含体验优化与问题修复，建议下载安装。' }}</p>
          </section>

          <section v-if="phase !== 'available'" class="progress-panel" :class="{ active: phase === 'downloading', complete: ['ready', 'installing', 'installer'].includes(phase), failed: phase === 'error' }">
            <div class="progress-title"><span>{{ phaseTitle }}</span><strong>{{ progress.percent }}%</strong></div>
            <div class="dialog-progress-track" role="progressbar" aria-label="更新下载进度" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="progress.percent"><span :style="{ width: `${progress.percent}%` }"></span></div>
            <div class="progress-meta">{{ formatBytes(progress.downloaded) }} / {{ formatBytes(progress.total || checkResult.manifest.size) }}</div>
          </section>

          <div v-if="error" class="dialog-error" role="alert">{{ error }}</div>
          <p v-if="phase === 'permission'" class="dialog-hint permission">请在系统页面允许本应用安装未知应用，返回后点击“继续安装”。</p>

          <footer class="dialog-actions">
            <button type="button" class="dialog-secondary" @click="handleSecondary">{{ secondaryLabel }}</button>
            <button v-if="['available', 'downloading', 'permission', 'installer', 'error'].includes(phase)" type="button" class="dialog-primary" :class="{ cancel: phase === 'downloading' }" @click="startOrContinue">{{ actionLabel }}</button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.update-dialog-mask { position: fixed; inset: 0; z-index: 82; display: flex; align-items: center; justify-content: center; padding: calc(var(--safe-top) + 16px) 16px calc(var(--safe-bottom) + 16px); background: rgba(19, 28, 48, .38); backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px); }
.update-dialog { display: flex; flex-direction: column; gap: 13px; width: min(100%, 440px); max-height: 100%; padding: 18px; overflow-y: auto; border: 1px solid rgba(255, 255, 255, .82); border-radius: 27px; background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 50%, #eaf8f7 100%); box-shadow: 0 28px 76px rgba(24, 39, 78, .32), 0 2px 10px rgba(24, 39, 78, .1); color: var(--color-ink); }
.dialog-head { display: flex; align-items: center; gap: 11px; }
.dialog-icon { display: grid; place-items: center; flex: none; width: 43px; height: 43px; border-radius: 15px; background: linear-gradient(135deg, #4f8cff, #56b9d8); color: #fff; box-shadow: 0 9px 22px rgba(79, 140, 255, .28); }
.dialog-icon svg { width: 23px; height: 23px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.dialog-title { flex: 1; min-width: 0; }
.dialog-title > span { color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); font-weight: 650; letter-spacing: .08em; }
.dialog-title h2 { margin: 2px 0 0; color: var(--color-ink); font-size: calc(18px * var(--font-scale-heading)); line-height: 1.25; }
.dialog-title h2 strong { color: #3c73d8; font-weight: 750; overflow-wrap: anywhere; }
.dialog-close { display: grid; place-items: center; flex: none; width: 32px; min-height: 32px; height: auto; padding: 0; border: 1px solid rgba(110, 128, 165, .16); border-radius: 50%; background: rgba(255, 255, 255, .58); color: var(--color-muted); font-size: calc(21px * var(--font-scale-title)); line-height: 1; cursor: pointer; transition: transform .15s ease, background .15s ease; }
.dialog-close:active { transform: scale(.9); }
.version-route { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; padding: 9px 11px; border: 1px solid rgba(79, 140, 255, .16); border-radius: 14px; background: rgba(255, 255, 255, .48); color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); }
.version-route svg { width: 15px; height: 15px; fill: none; stroke: #6487cb; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.version-route .latest-version { color: #376bc8; font-weight: 750; }
.version-route small { margin-left: auto; color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); }
.notes-panel { padding: 12px 13px; border: 1px solid rgba(117, 111, 190, .15); border-radius: 16px; background: rgba(255, 255, 255, .46); }
.notes-panel h3 { margin: 0 0 6px; color: var(--color-ink); font-size: calc(12.5px * var(--font-scale-control)); font-weight: 750; }
.notes-panel p { max-height: 168px; margin: 0; padding-right: 3px; overflow-y: auto; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); line-height: 1.62; white-space: pre-wrap; overflow-wrap: anywhere; opacity: .84; }
.progress-panel { display: flex; flex-direction: column; gap: 8px; padding: 12px 13px; border: 1px solid rgba(79, 140, 255, .18); border-radius: 16px; background: linear-gradient(135deg, rgba(79, 140, 255, .1), rgba(92, 194, 206, .08)); }
.progress-title { display: flex; align-items: center; justify-content: space-between; gap: 10px; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); font-weight: 650; }
.progress-title strong { color: #376bc8; font-size: calc(15px * var(--font-scale-body)); font-variant-numeric: tabular-nums; }
.dialog-progress-track { height: 10px; overflow: hidden; border-radius: 999px; background: rgba(79, 140, 255, .16); box-shadow: inset 0 1px 2px rgba(38, 52, 96, .08); }
.dialog-progress-track span { position: relative; display: block; height: 100%; overflow: hidden; border-radius: inherit; background: linear-gradient(90deg, #4f8cff, #5cbddf 58%, #3fc0a6); transition: width .22s ease; }
.progress-panel.active .dialog-progress-track span::after { position: absolute; inset: 0; background: linear-gradient(105deg, transparent 20%, rgba(255,255,255,.48) 48%, transparent 76%); animation: updateShimmer 1.15s linear infinite; content: ""; }
.progress-panel.complete { border-color: rgba(16, 155, 128, .24); background: linear-gradient(135deg, rgba(16, 155, 128, .11), rgba(79, 140, 255, .08)); }
.progress-panel.failed { border-color: rgba(220, 38, 38, .2); background: linear-gradient(135deg, rgba(220, 38, 38, .08), rgba(245, 158, 11, .07)); }
.progress-meta { color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); line-height: 1.4; font-variant-numeric: tabular-nums; }
.dialog-error { padding: 9px 11px; border-radius: 12px; background: rgba(220, 38, 38, .1); color: #b42318; font-size: calc(11px * var(--font-scale-caption)); line-height: 1.5; overflow-wrap: anywhere; }
.dialog-hint { margin: -2px 2px 0; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.5; }
.dialog-hint.permission { color: #9a5b08; }
.dialog-actions { display: grid; grid-template-columns: minmax(0, .82fr) minmax(0, 1.18fr); gap: 8px; margin-top: 1px; }
.dialog-secondary, .dialog-primary { min-height: 42px; padding: 0 12px; border-radius: 14px; font-size: calc(12.5px * var(--font-scale-control)); font-weight: 700; cursor: pointer; transition: transform .15s ease, filter .15s ease, background .15s ease; }
.dialog-secondary { border: 1px solid rgba(112, 129, 166, .2); background: rgba(255, 255, 255, .58); color: var(--color-ink); }
.dialog-primary { border: 1px solid transparent; background: linear-gradient(135deg, #4f8cff, #4ba8d5); color: #fff; box-shadow: 0 9px 22px rgba(79, 140, 255, .26); }
.dialog-primary.cancel { background: rgba(255, 255, 255, .58); color: var(--color-ink); box-shadow: none; }
.dialog-secondary:active, .dialog-primary:active { transform: scale(.965); }
.update-dialog-enter-active, .update-dialog-leave-active { transition: opacity .18s ease; }
.update-dialog-enter-active .update-dialog, .update-dialog-leave-active .update-dialog { transition: transform .22s cubic-bezier(.2, .8, .2, 1), opacity .18s ease; }
.update-dialog-enter-from, .update-dialog-leave-to { opacity: 0; }
.update-dialog-enter-from .update-dialog, .update-dialog-leave-to .update-dialog { opacity: 0; transform: translateY(12px) scale(.965); }
@keyframes updateShimmer { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
[data-theme="dark"] .dialog-title h2 strong, [data-theme="dark"] .progress-title strong, [data-theme="dark"] .version-route .latest-version { color: #9fc4ff; }
[data-theme="dark"] .update-dialog { border-color: rgba(255,255,255,.14); background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%); box-shadow: 0 28px 76px rgba(0,0,0,.55); color: #edf2f7; }
[data-theme="dark"] .dialog-close, [data-theme="dark"] .dialog-secondary, [data-theme="dark"] .dialog-primary.cancel { border-color: rgba(255,255,255,.12); background: rgba(255,255,255,.08); color: #edf2f7; }
[data-theme="dark"] .version-route, [data-theme="dark"] .notes-panel { border-color: rgba(255,255,255,.09); background: rgba(255,255,255,.055); }
[data-theme="dark"] .notes-panel h3, [data-theme="dark"] .notes-panel p { color: #edf2f7; }
[data-theme="dark"] .dialog-error { background: rgba(248,113,113,.14); color: #ffb4b9; }
[data-theme="dark"] .dialog-hint.permission { color: #f5cc7a; }
@media (prefers-reduced-motion: reduce) { .dialog-progress-track span, .update-dialog, .update-dialog-mask { transition: none; } .progress-panel.active .dialog-progress-track span::after { animation: none; } }
</style>
