<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import { useMemoStore } from '@/stores/memo';
import { usePreferencesStore } from '@/stores/preferences';
import { useUiStore } from '@/stores/ui';
import { localBackupDirectoryHint, saveLocalBackupFile } from '@/native/localBackupBridge';
import { backupFailureTargetLabel } from '@/services';
import { backupFileNameFormat, type BackupScope } from '@/utils/backupNaming';
import SettingInfo from '@/components/SettingInfo.vue';
import type {
  BackupAutomationSnapshot, BackupInterval, BackupMode, WebdavBackupFile,
} from '@/services';

const props = defineProps<{
  kind: BackupScope;
  webdavReady: boolean;
  webdavState: 'unconfigured' | 'checking' | 'connected' | 'failed';
  webdavMessage?: string;
  localDirectory: string;
}>();
const emit = defineEmits<{ (event: 'restored', scope: BackupScope | 'legacy'): void }>();
const ui = useUiStore();
const preferences = usePreferencesStore();
const memoStore = useMemoStore();
const password = ref('');
const busy = ref<'' | 'local-export' | 'local-import' | 'remote-backup' | 'remote-list' | 'remote-restore'>('');
const pickerOpen = ref(false);
const remoteFiles = ref<WebdavBackupFile[]>([]);
const selectedFile = ref<string | null>(null);
const feedback = ref<{ tone: 'ok' | 'error' | 'info'; title: string; details: string[] } | null>(null);
const automationSnapshot = ref<BackupAutomationSnapshot | null>(null);
const automationBusy = ref(false);
const automationError = ref('');
const destinationNotice = ref('');
let unsubscribeAutomation: (() => void) | null = null;
let feedbackTimer: ReturnType<typeof setTimeout> | null = null;

const isConfig = computed(() => props.kind === 'config');
const label = computed(() => isConfig.value ? '配置备份' : '数据备份');
const fileFormat = computed(() => backupFileNameFormat(props.kind, password.value.length > 0));
const selectedFileInfo = computed(() => remoteFiles.value.find((file) => file.name === selectedFile.value) ?? null);
const automationPlan = computed(() => automationSnapshot.value?.plans[props.kind] ?? { mode: 'manual' as BackupMode, interval: 'daily' as BackupInterval, targets: { local: true, webdav: false } });
const automationRuntime = computed(() => automationSnapshot.value?.state[props.kind] ?? null);
const automationRunning = computed(() => Boolean(automationSnapshot.value?.running[props.kind]));
const hasAutomationResult = computed(() => {
  const runtime = automationRuntime.value;
  return Boolean(runtime && (runtime.lastOutcome || runtime.lastFailures.length || runtime.lastError || runtime.lastLocalFile || runtime.lastRemoteFile));
});
const automationTargets = computed(() => automationPlan.value.targets);
const hasAutomationTarget = computed(() => automationTargets.value.local || automationTargets.value.webdav);
const modeOptions: Array<{ mode: BackupMode; title: string }> = [
  { mode: 'manual', title: '手动' },
  { mode: 'interval', title: '定时' },
  { mode: 'on_change', title: '自动' },
];
const intervalOptions: Array<{ value: BackupInterval; label: string }> = [
  { value: 'hourly', label: '每小时' },
  { value: 'daily', label: '每日' },
  { value: 'weekly', label: '每周' },
];

function intervalLabel(value: BackupInterval): string {
  return intervalOptions.find((item) => item.value === value)?.label ?? '每日';
}

function formatAutomationTime(timestamp: number | null): string {
  if (!timestamp) return '尚未执行';
  return new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(timestamp)).replace(/\//g, '-');
}

const nextIntervalTime = computed(() => {
  const runtime = automationRuntime.value;
  if (automationPlan.value.mode !== 'interval' || !runtime?.lastAttemptAt) return null;
  const delays: Record<BackupInterval, number> = { hourly: 60 * 60_000, daily: 24 * 60 * 60_000, weekly: 7 * 24 * 60 * 60_000 };
  return runtime.lastAttemptAt + delays[automationPlan.value.interval];
});

const automationStateText = computed(() => {
  const plan = automationPlan.value;
  if (!hasAutomationTarget.value) return '请选择备份位置。';
  if (plan.mode === 'manual') return '手动模式不会自动创建备份。需要时使用下方本地或 WebDAV 按钮。';
  if (plan.mode === 'interval') {
    const next = nextIntervalTime.value;
    return `每${intervalLabel(plan.interval)}自动备份${next ? ` · 下次 ${formatAutomationTime(next)}` : ''}`;
  }
  return automationRuntime.value?.dirty ? '检测到改动，即将自动备份。' : '等待下次自动备份。';
});

const webdavTargetHint = computed(() => {
  if (props.webdavState === 'connected') return '已连接';
  if (props.webdavState === 'checking') return '正在检测连接…';
  if (props.webdavState === 'failed') return '尚未连通成功';
  return '尚未配置';
});

function automationModeLabel(): string {
  const runtime = automationRuntime.value;
  if (runtime?.lastMode === 'interval') return `定时备份${runtime.lastInterval ? `（${intervalLabel(runtime.lastInterval)}）` : ''}`;
  if (runtime?.lastMode === 'on_change') return '自动备份';
  if (runtime?.lastMode === 'manual') return '手动备份';
  return runtime?.lastTrigger === 'interval' ? '定时备份' : runtime?.lastTrigger === 'change' ? '自动备份' : '自动备份';
}

function automationOutcome(): 'success' | 'partial' | 'failed' | null {
  const runtime = automationRuntime.value;
  if (!runtime?.lastAttemptAt) return null;
  if (runtime.lastOutcome) return runtime.lastOutcome;
  if (runtime.lastError) return runtime.lastSuccessAt === runtime.lastAttemptAt ? 'partial' : 'failed';
  return runtime.lastSuccessAt ? 'success' : null;
}

function automationResultTitle(): string {
  const mode = automationModeLabel();
  const outcome = automationOutcome();
  if (outcome === 'success') return `${mode}完成`;
  if (outcome === 'partial') return `${mode}部分完成`;
  return `${mode}失败`;
}

function applyAutomationSnapshot(snapshot: BackupAutomationSnapshot) {
  automationSnapshot.value = snapshot;
}

async function refreshAutomation(): Promise<void> {
  applyAutomationSnapshot(await getServiceRegistry().backupAutomation.getSnapshot());
}

async function chooseMode(mode: BackupMode): Promise<void> {
  if (automationBusy.value || automationPlan.value.mode === mode) return;
  automationBusy.value = true;
  automationError.value = '';
  destinationNotice.value = '';
  try {
    applyAutomationSnapshot(await getServiceRegistry().backupAutomation.setPlan(props.kind, { mode }));
  } catch (cause) {
    automationError.value = errorMessage(cause, '保存备份模式失败。');
  } finally { automationBusy.value = false; }
}

async function chooseInterval(interval: BackupInterval): Promise<void> {
  if (automationBusy.value || (automationPlan.value.mode === 'interval' && automationPlan.value.interval === interval)) return;
  automationBusy.value = true;
  automationError.value = '';
  try {
    applyAutomationSnapshot(await getServiceRegistry().backupAutomation.setPlan(props.kind, { mode: 'interval', interval }));
  } catch (cause) {
    automationError.value = errorMessage(cause, '保存备份间隔失败。');
  } finally { automationBusy.value = false; }
}

async function toggleTarget(target: 'local' | 'webdav'): Promise<void> {
  automationError.value = '';
  destinationNotice.value = '';
  if (target === 'webdav' && !props.webdavReady) {
    destinationNotice.value = props.webdavState === 'checking'
      ? '正在检测 WebDAV 连接，请稍候。'
      : props.webdavState === 'unconfigured'
        ? 'WebDAV 尚未配置，请展开上方“备份配置”填写地址、用户名和密码并保存。'
        : `WebDAV 尚未连通成功${props.webdavMessage ? `：${props.webdavMessage}` : '，请检查网络或到备份配置中重新保存测试。'}`;
    return;
  }
  if (automationBusy.value) return;
  automationBusy.value = true;
  try {
    const targets = { ...automationTargets.value, [target]: !automationTargets.value[target] };
    applyAutomationSnapshot(await getServiceRegistry().backupAutomation.setPlan(props.kind, { targets }));
  } catch (cause) {
    automationError.value = errorMessage(cause, '保存备份位置失败。');
  } finally { automationBusy.value = false; }
}

onMounted(async () => {
  try {
    await refreshAutomation();
    unsubscribeAutomation = getServiceRegistry().backupAutomation.subscribe(applyAutomationSnapshot);
  } catch (cause) {
    automationError.value = errorMessage(cause, '读取自动备份设置失败。');
  }
});
onBeforeUnmount(() => {
  unsubscribeAutomation?.(); unsubscribeAutomation = null;
  if (feedbackTimer !== null) clearTimeout(feedbackTimer);
  feedbackTimer = null;
});

function clearFeedbackTimer() {
  if (feedbackTimer !== null) clearTimeout(feedbackTimer);
  feedbackTimer = null;
}

function dismissFeedback() {
  clearFeedbackTimer();
  feedback.value = null;
}

function autoDismissFeedback(delay = 3000) {
  clearFeedbackTimer();
  feedbackTimer = setTimeout(() => { feedback.value = null; feedbackTimer = null; }, delay);
}

function show(tone: 'ok' | 'error' | 'info', title: string, ...details: string[]) {
  clearFeedbackTimer();
  feedback.value = { tone, title, details: details.filter(Boolean) };
}

async function dismissAutomationResult(): Promise<void> {
  try { applyAutomationSnapshot(await getServiceRegistry().backupAutomation.dismissResult(props.kind)); }
  catch (cause) { automationError.value = errorMessage(cause, '清除备份提示失败。'); }
}

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback;
}

function formatFileTime(timestamp: number | null): string {
  if (!timestamp) return '时间未知';
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(timestamp));
}

async function refreshAfterRestore(scope: BackupScope | 'legacy') {
  if (scope === 'config' || scope === 'legacy') preferences.reloadFromStorage();
  if (scope === 'data' || scope === 'legacy') await memoStore.refreshAll();
  emit('restored', scope);
}

async function exportLocal() {
  if (busy.value) return;
  busy.value = 'local-export';
  feedback.value = null;
  try {
    const exported = await getServiceRegistry().backup.exportScopedBackup(props.kind, password.value);
    const saved = await saveLocalBackupFile(exported.fileName, exported.json, props.localDirectory);
    show('ok', `手动备份 · ${label.value}导出完成`, `文件名：${saved.fileName}`, `保存路径：${saved.path}`);
    autoDismissFeedback();
  } catch (cause) {
    show('error', '手动备份 · 本地备份失败', `原因：${errorMessage(cause, '导出失败，请重试。')}`, '请检查本地备份目录、存储写入权限和剩余空间。');
  }
  finally { busy.value = ''; }
}

async function importLocal(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || busy.value) return;
  busy.value = 'local-import';
  feedback.value = null;
  try {
    const result = await getServiceRegistry().backup.importBackup(await file.text(), password.value, props.kind);
    await refreshAfterRestore(result.scope);
    show('ok', `${label.value}恢复完成`, `来源文件：${file.name}`, result.scope === 'legacy' ? '已按旧版全量备份恢复。' : '');
  } catch (cause) { show('error', '手动恢复 · 本地导入失败', `原因：${errorMessage(cause, '恢复失败，请检查文件和密码。')}`, '请确认选择的是对应类型的未损坏备份文件，加密文件需输入原密码。'); }
  finally { busy.value = ''; input.value = ''; }
}

async function backupToWebdav() {
  if (busy.value) return;
  if (!props.webdavReady) {
    show('error', '手动备份 · WebDAV 备份失败', `原因：${props.webdavState === 'checking' ? 'WebDAV 正在检测连接' : 'WebDAV 尚未配置或未连通'}`, '请展开上方“备份配置”检查地址、用户名和密码，并确认测试连接成功。');
    return;
  }
  busy.value = 'remote-backup';
  feedback.value = null;
  try {
    const exported = await getServiceRegistry().backup.exportScopedBackup(props.kind, password.value);
    const uploaded = await getServiceRegistry().webdav.uploadBackup(exported.fileName, exported.json);
    show('ok', '手动备份 · WebDAV 备份完成', `文件名：${uploaded.fileName}`, `远程位置：${uploaded.remotePath}`);
    autoDismissFeedback();
  } catch (cause) {
    show('error', '手动备份 · WebDAV 备份失败', `原因：${errorMessage(cause, '上传失败，请检查网络和 WebDAV 配置。')}`, '请确认 WebDAV 已连通、账号认证有效且远程目录有写入权限。');
  }
  finally { busy.value = ''; }
}

async function openRemoteRestore() {
  if (busy.value) return;
  if (!props.webdavReady) { show('error', '手动恢复 · WebDAV 恢复失败', `原因：${props.webdavState === 'checking' ? 'WebDAV 正在检测连接' : 'WebDAV 尚未配置或未连通'}`, '请先确认 WebDAV 测试连接成功。'); return; }
  busy.value = 'remote-list';
  feedback.value = null;
  try {
    remoteFiles.value = await getServiceRegistry().webdav.listBackupFiles(props.kind);
    selectedFile.value = null;
    if (!remoteFiles.value.length) {
      show('info', `WebDAV 上没有${label.value}`, `当前只列出 ${backupFileNameFormat(props.kind)} 格式的文件。`);
      return;
    }
    pickerOpen.value = true;
  } catch (cause) { show('error', '手动恢复 · 读取 WebDAV 备份列表失败', `原因：${errorMessage(cause, '请检查网络、目录权限和 WebDAV 配置。')}`); }
  finally { busy.value = ''; }
}

async function restoreSelected() {
  const selected = selectedFile.value;
  if (!selected || busy.value) return;
  const info = selectedFileInfo.value;
  if (!(await ui.confirm({
    title: `恢复${label.value}`,
    message: isConfig.value
      ? `将从“${selected}”恢复外观、头像、导航、快捷配置等设置。当前配置会被覆盖，备忘录与便签数据不受影响。`
      : `将从“${selected}”恢复备忘录、便签、分类、提醒与历史数据。当前业务数据会被覆盖，外观与模型配置不受影响。`,
    confirmText: '开始恢复',
    danger: true,
  }))) return;
  busy.value = 'remote-restore';
  feedback.value = null;
  try {
    if (info?.encrypted && !password.value) throw new Error('所选文件是加密备份，请先在上方输入备份密码。');
    const json = await getServiceRegistry().webdav.download(selected);
    const result = await getServiceRegistry().backup.importBackup(json, password.value, props.kind);
    await refreshAfterRestore(result.scope);
    pickerOpen.value = false;
    show('ok', `${label.value}恢复完成`, `来源文件：${selected}`);
  } catch (cause) { show('error', '手动恢复 · WebDAV 恢复失败', `原因：${errorMessage(cause, '恢复失败，文件未通过校验或密码错误。')}`, '请检查所选文件格式、备份密码和 WebDAV 网络连接。'); }
  finally { busy.value = ''; }
}

</script>

<template>
  <section class="backup-panel">
    <section class="backup-card glass-surface automation-card">
      <div class="mode-heading"><h3>{{ label }}模式 <SettingInfo :text="`手动：仅在点击操作按钮时执行；定时：按所选间隔自动执行；自动：${isConfig ? '修改配置' : '内容改动'}后约 2.5 秒自动执行，应用关闭期间会在下次启动或回前台补做。`" /></h3><span v-if="automationRunning" class="mode-running">备份中…</span></div>
      <div class="mode-grid" role="radiogroup" :aria-label="`${label}模式`">
        <button v-for="option in modeOptions" :key="option.mode" type="button" role="radio" :aria-checked="automationPlan.mode === option.mode" class="mode-option" :class="{ active: automationPlan.mode === option.mode }" :disabled="automationBusy" @click="chooseMode(option.mode)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path v-if="option.mode === 'manual'" d="M8 4.5v10.4l2.6-2.2 1.9 4.5 1.8-.8-1.9-4.5 3.5-.1L8 4.5Z" /><template v-else-if="option.mode === 'interval'"><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 1.8" /></template><template v-else><path d="M19 8a7 7 0 0 0-12-2L5 8M5 4v4h4M5 16a7 7 0 0 0 12 2l2-2M19 20v-4h-4" /></template></svg>
          <strong>{{ option.title }}</strong>
        </button>
      </div>
      <div v-if="automationPlan.mode === 'interval'" class="interval-picker">
        <span>定时间隔</span>
        <div role="radiogroup" aria-label="定时备份间隔">
          <button v-for="option in intervalOptions" :key="option.value" type="button" role="radio" :aria-checked="automationPlan.interval === option.value" class="interval-option" :class="{ active: automationPlan.interval === option.value }" :disabled="automationBusy" @click="chooseInterval(option.value)">{{ option.label }}</button>
        </div>
      </div>
      <div class="target-heading"><strong>备份位置</strong><SettingInfo text="自动备份只写入勾选的位置，可多选。自动文件为未加密 JSON，不含 API Key 或 WebDAV 密码。" /></div>
      <div class="target-grid">
        <button type="button" class="target-option" :class="{ checked: automationTargets.local }" role="checkbox" :aria-checked="automationTargets.local" :disabled="automationBusy || Boolean(busy)" @click="toggleTarget('local')">
          <span class="target-check" aria-hidden="true"><svg v-if="automationTargets.local" viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7" /></svg></span>
          <span class="target-copy"><strong>本地备份</strong><small>{{ localDirectory }}</small></span>
        </button>
        <button type="button" class="target-option" :class="{ checked: automationTargets.webdav && props.webdavReady, disabled: !props.webdavReady }" role="checkbox" :aria-checked="automationTargets.webdav" :aria-disabled="!props.webdavReady" :disabled="automationBusy || Boolean(busy)" @click="toggleTarget('webdav')">
          <span class="target-check" aria-hidden="true"><svg v-if="automationTargets.webdav" viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7" /></svg></span>
          <span class="target-copy"><strong>WebDAV 备份</strong><small>{{ webdavTargetHint }}</small></span>
        </button>
      </div>
      <p v-if="destinationNotice" class="target-notice" role="status">{{ destinationNotice }}</p>
      <p v-if="automationError" class="automation-error">{{ automationError }}</p>
      <p class="automation-state" :class="{ pending: automationRunning || (automationPlan.mode === 'on_change' && automationRuntime?.dirty), warning: automationPlan.mode !== 'manual' && !hasAutomationTarget }">{{ automationRunning ? '正在自动备份，请稍候…' : automationStateText }}</p>
      <div v-if="hasAutomationResult && automationRuntime" class="automation-result" :class="{ error: automationOutcome() === 'failed', partial: automationOutcome() === 'partial' }">
        <button v-if="automationOutcome() === 'failed' || automationOutcome() === 'partial'" type="button" class="automation-result-close" aria-label="关闭自动备份结果提示" @click="dismissAutomationResult">×</button>
        <strong>{{ automationResultTitle() }} · {{ formatAutomationTime(automationRuntime.lastAttemptAt) }}</strong>
        <small v-if="automationRuntime.lastLocalFile" class="automation-success-line">本地备份完成：{{ automationRuntime.lastLocalFile }}</small>
        <small v-if="automationRuntime.lastRemoteFile" class="automation-success-line">WebDAV 备份完成：{{ automationRuntime.lastRemoteFile }}</small>
        <template v-if="automationRuntime.lastFailures.length">
          <small v-for="failure in automationRuntime.lastFailures" :key="`${failure.target}-${failure.reason}`" class="automation-error-line">{{ backupFailureTargetLabel(failure.target) }}失败：{{ failure.reason }}</small>
        </template>
        <small v-else-if="automationRuntime.lastError" class="automation-error-line">失败信息：{{ automationRuntime.lastError }}</small>
      </div>
    </section>

    <div v-if="feedback" class="backup-feedback glass-surface" :class="feedback.tone" role="status">
      <button v-if="feedback.tone !== 'ok'" type="button" class="feedback-close" aria-label="关闭备份提示" @click="dismissFeedback">×</button>
      <strong>{{ feedback.title }}</strong>
      <span v-for="line in feedback.details" :key="line">{{ line }}</span>
    </div>

    <section v-if="automationTargets.local" class="backup-card glass-surface">
      <div class="card-heading"><span class="card-icon">📱</span><div class="card-title-line"><h3>本地导出与导入</h3><SettingInfo text="导出的 JSON 保存到配置的本地目录；导入时选择备份文件。填写至少 6 位密码可加密，加密文件恢复时需要同一密码。" /></div></div>
      <label class="glass-field"><span>加密密码（可选，至少 6 位）</span><input v-model="password" type="password" autocomplete="new-password" placeholder="留空则导出明文备份" /></label>
      <div class="format-hint"><span>文件名格式</span><code>{{ fileFormat }}</code></div>
      <div class="button-row">
        <button type="button" class="backup-button primary" :disabled="Boolean(busy)" @click="exportLocal">{{ busy === 'local-export' ? '导出中…' : `导出${label}` }}</button>
        <label class="backup-button" :class="{ disabled: Boolean(busy) }">导入{{ label }}<input type="file" accept=".json,application/json" hidden :disabled="Boolean(busy)" @change="importLocal" /></label>
      </div>
      <p class="security-note">{{ localBackupDirectoryHint(localDirectory) }}</p>
    </section>

    <section v-if="automationTargets.webdav && props.webdavReady" class="backup-card glass-surface">
      <div class="card-heading"><span class="card-icon cloud">☁️</span><div class="card-title-line"><h3>WebDAV 云端备份与恢复</h3><SettingInfo text="备份上传到 WebDAV 的当前配置目录；恢复前会先拉取同类型备份列表，选择具体文件后再恢复。" /></div></div>
      <div class="button-row">
        <button type="button" class="backup-button primary" :disabled="Boolean(busy) || !props.webdavReady" @click="backupToWebdav">{{ busy === 'remote-backup' ? '上传中…' : 'WebDAV 备份' }}</button>
        <button type="button" class="backup-button" :disabled="Boolean(busy) || !props.webdavReady" @click="openRemoteRestore">{{ busy === 'remote-list' ? '拉取列表…' : 'WebDAV 恢复' }}</button>
      </div>
    </section>

    <div v-if="pickerOpen" class="backup-picker-layer" @click.self="pickerOpen = false">
      <section class="backup-picker glass-surface" role="dialog" aria-modal="true" :aria-label="`选择要恢复的${label}`">
        <header><div><strong>选择要恢复的{{ label }}</strong><span>{{ remoteFiles.length }} 个文件</span></div><button type="button" aria-label="关闭备份列表" @click="pickerOpen = false">×</button></header>
        <div class="remote-file-list">
          <button v-for="file in remoteFiles" :key="file.name" type="button" class="remote-file" :class="{ selected: selectedFile === file.name }" @click="selectedFile = file.name">
            <span class="file-check" aria-hidden="true">{{ selectedFile === file.name ? '✓' : '' }}</span>
            <span class="file-copy"><strong>{{ file.name }}</strong><small>{{ formatFileTime(file.timestamp) }}<template v-if="file.encrypted"> · 已加密，需要密码</template></small></span>
          </button>
        </div>
        <footer>
          <button type="button" class="backup-button" :disabled="busy === 'remote-restore'" @click="pickerOpen = false">取消</button>
          <button type="button" class="backup-button primary" :disabled="!selectedFile || busy === 'remote-restore'" @click="restoreSelected">{{ busy === 'remote-restore' ? '恢复中…' : '恢复所选文件' }}</button>
        </footer>
      </section>
    </div>
  </section>
</template>

<style scoped>
.backup-panel { display: flex; flex-direction: column; gap: 12px; }
.scope-intro { margin: 0 2px 2px; color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); line-height: 1.65; }
.card-title-line { display: flex; align-items: center; gap: 6px; }
.backup-feedback { position: relative; display: flex; flex-direction: column; gap: 3px; padding: 11px 38px 11px 13px; border-radius: 17px; color: var(--color-muted); font-size: calc(11.5px * var(--font-scale-control)); line-height: 1.5; overflow-wrap: anywhere; }
.feedback-close { position: absolute; top: 7px; right: 8px; display: grid; place-items: center; width: 25px; min-height: 25px; height: auto; padding: 0; border: 0; border-radius: 8px; background: var(--control-bg); color: var(--color-muted); font: inherit; font-size: calc(18px * var(--font-scale-heading)); line-height: 1; cursor: pointer; }
.feedback-close:active { transform: scale(.93); }
.backup-feedback strong { color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); }
.backup-feedback.ok { border-color: rgba(16, 155, 128, .26); }
.backup-feedback.ok strong { color: #0f8b74; }
.backup-feedback.error { border-color: rgba(224, 98, 107, .3); background: var(--danger-surface) !important; }
.backup-feedback.error strong, .backup-feedback.error span { color: var(--danger-ink); }
.backup-card { display: flex; flex-direction: column; gap: 11px; padding: 15px; border-radius: 21px; }
.card-heading { display: flex; align-items: center; gap: 10px; }
.card-icon { display: grid; place-items: center; flex: none; width: 34px; min-height: 34px; height: auto; border-radius: 12px; background: rgba(79, 140, 255, .12); font-size: calc(17px * var(--font-scale-heading)); }
.card-icon.cloud { background: rgba(14, 165, 233, .12); }
.card-heading h3 { margin: 0; color: var(--color-ink); font-size: calc(14px * var(--font-scale-body)); }
.card-heading p { margin: 2px 0 0; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.4; }
.glass-field { display: flex; flex-direction: column; gap: 5px; color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 600; }
.glass-field input { width: 100%; border: 1px solid var(--glass-border); border-radius: 13px; outline: 0; background: var(--field-bg); padding: 10px 11px; color: var(--color-ink); font: inherit; font-weight: 400; }
.glass-field input:focus { border-color: rgba(79, 140, 255, .55); box-shadow: 0 0 0 3px rgba(79, 140, 255, .11); }
.format-hint { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; min-width: 0; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); }
.format-hint code { min-width: 0; padding: 3px 7px; border-radius: 7px; background: var(--surface-tint); color: var(--color-ink); font-size: calc(10px * var(--font-scale-caption)); overflow-wrap: anywhere; }
.button-row { display: flex; flex-wrap: wrap; gap: 8px; }
.backup-button { display: inline-flex; align-items: center; justify-content: center; flex: 1 1 130px; min-height: 39px; border: 1px solid var(--glass-border); border-radius: 13px; background: var(--control-bg); padding: 8px 12px; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); font-weight: 650; text-align: center; cursor: pointer; box-shadow: 0 5px 14px rgba(38, 52, 96, .07); }
.backup-button.primary { border-color: transparent; background: var(--accent); color: #fff; box-shadow: 0 7px 18px rgba(79, 110, 247, .22); }
.backup-button:disabled, .backup-button.disabled { opacity: .48; cursor: default; }
.security-note { margin: 0; color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); line-height: 1.55; }
.automation-card { gap: 10px; }
.mode-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.mode-heading > div { display: flex; flex-direction: column; gap: 2px; }
.mode-heading h3 { margin: 0; color: var(--color-ink); font-size: calc(13.5px * var(--font-scale-control)); }
.mode-heading small { color: var(--color-muted); font-size: calc(9.8px * var(--font-scale-caption)); }
.mode-running { flex: none; padding: 3px 7px; border-radius: 999px; background: rgba(245, 158, 11, .12); color: #9a5b08; font-size: calc(9px * var(--font-scale-caption)); font-weight: 650; }
.mode-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.mode-option { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-width: 0; min-height: 39px; padding: 0 7px; border: 1px solid var(--glass-border); border-radius: 12px; background: var(--control-bg); color: var(--color-muted); font: inherit; cursor: pointer; transition: transform .15s ease, border-color .15s ease, background .15s ease; }
.mode-option svg { flex: none; width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.mode-option strong { overflow: hidden; color: var(--color-ink); font-size: calc(11px * var(--font-scale-caption)); font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.mode-option:active:not(:disabled) { transform: scale(.96); }
.mode-option.active { border-color: rgba(79, 140, 255, .34); background: rgba(79, 140, 255, .13); color: var(--accent); }
.mode-option.active strong { color: var(--accent); }
.mode-option:disabled { opacity: .55; cursor: wait; }
.auto-mode-description { margin: -2px 2px 0; color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); line-height: 1.45; }
.interval-picker { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 9px; border: 1px solid var(--glass-border); border-radius: 13px; background: var(--surface-tint); }
.interval-picker > span { flex: none; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); font-weight: 650; }
.interval-picker > div { display: flex; gap: 4px; min-width: 0; }
.interval-option { min-height: 28px; padding: 0 10px; border: 1px solid var(--glass-border); border-radius: 999px; background: var(--control-bg); color: var(--color-muted); font: inherit; font-size: calc(10.5px * var(--font-scale-caption)); font-weight: 650; cursor: pointer; }
.interval-option.active { border-color: rgba(79, 140, 255, .3); background: rgba(79, 140, 255, .14); color: var(--accent); }
.interval-option:disabled { opacity: .5; cursor: wait; }
.target-heading { display: flex; align-items: center; justify-content: flex-start; gap: 6px; margin-top: 1px; }
.target-heading strong { color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 700; }
.target-heading small { color: var(--color-muted); font-size: calc(9.5px * var(--font-scale-caption)); }
.target-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.target-option { display: flex; align-items: center; gap: 7px; min-width: 0; min-height: 48px; padding: 6px 8px; border: 1px solid var(--glass-border); border-radius: 13px; background: var(--control-bg); color: var(--color-muted); font: inherit; text-align: left; cursor: pointer; transition: transform .15s ease, border-color .15s ease, background .15s ease, opacity .15s ease; }
.target-option:active:not(:disabled) { transform: scale(.975); }
.target-check { display: grid; place-items: center; flex: none; width: 19px; height: 19px; border: 1.5px solid rgba(100, 116, 139, .45); border-radius: 6px; color: #fff; transition: background .15s ease, border-color .15s ease; }
.target-check svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.target-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 1px; }
.target-copy strong { color: var(--color-ink); font-size: calc(11px * var(--font-scale-caption)); font-weight: 700; white-space: nowrap; }
.target-copy small { overflow: hidden; color: var(--color-muted); font-size: calc(8.8px * var(--font-scale-caption)); text-overflow: ellipsis; white-space: nowrap; }
.target-option.checked { border-color: rgba(79, 140, 255, .3); background: rgba(79, 140, 255, .1); }
.target-option.checked .target-check { border-color: var(--accent); background: var(--accent); }
.target-option.disabled { border-color: var(--glass-border); background: rgba(100, 116, 139, .08); opacity: .52; cursor: not-allowed; }
.target-option.disabled .target-check { border-color: rgba(100, 116, 139, .35); background: rgba(100, 116, 139, .18); color: transparent; }
.target-option.disabled .target-copy strong, .target-option.disabled .target-copy small { color: var(--color-muted); }
.target-option:disabled { cursor: wait; }
.target-notice { margin: 0; padding: 7px 9px; border-radius: 10px; background: rgba(245, 158, 11, .11); color: #9a5b08; font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.5; }
.automation-state { margin: 0; padding: 7px 9px; border-radius: 10px; background: var(--surface-tint); color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.5; }
.automation-state.pending { background: rgba(245, 158, 11, .11); color: #9a5b08; }
.automation-state.warning { background: rgba(245, 158, 11, .11); color: #9a5b08; }
.automation-error { margin: 0; padding: 7px 9px; border-radius: 10px; background: var(--danger-surface); color: var(--danger-ink); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.45; }
.automation-result { position: relative; display: flex; flex-direction: column; gap: 2px; padding: 8px 35px 8px 9px; border: 1px solid rgba(16, 155, 128, .2); border-radius: 11px; background: rgba(16, 155, 128, .08); font-size: calc(10px * var(--font-scale-caption)); line-height: 1.45; }
.automation-result-close { position: absolute; top: 5px; right: 6px; display: grid; place-items: center; width: 24px; min-height: 24px; height: auto; padding: 0; border: 0; border-radius: 8px; background: var(--control-bg); color: var(--color-muted); font: inherit; font-size: calc(17px * var(--font-scale-heading)); line-height: 1; cursor: pointer; }
.automation-result-close:active { transform: scale(.93); }
.automation-result strong { color: #0f8b74; font-size: calc(10.5px * var(--font-scale-caption)); }
.automation-result small { color: var(--color-muted); overflow-wrap: anywhere; }
.automation-result .automation-success-line { color: #0f8b74; }
.automation-result.error { border-color: rgba(224, 98, 107, .24); background: var(--danger-surface); }
.automation-result.error strong, .automation-result .automation-error-line { color: var(--danger-ink); }
.automation-result.partial { border-color: rgba(217, 145, 28, .3); background: rgba(245, 158, 11, .09); }
.automation-result.partial strong { color: #9a5b08; }
.automation-result.partial .automation-error-line { color: var(--danger-ink); }
[data-theme="dark"] .automation-result strong { color: #6fd8c4; }
[data-theme="dark"] .automation-result.partial strong { color: #f5cc7a; }
[data-theme="dark"] .automation-result .automation-success-line { color: #6fd8c4; }
[data-theme="dark"] .automation-state.pending { color: #f5cc7a; }
[data-theme="dark"] .automation-state.warning, [data-theme="dark"] .target-notice, [data-theme="dark"] .mode-running { color: #f5cc7a; }
.backup-picker-layer { position: fixed; inset: 0; z-index: 70; display: flex; align-items: flex-end; justify-content: center; padding: 18px 14px calc(var(--safe-bottom) + 14px); background: rgba(15, 23, 42, .28); backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px); }
.backup-picker { display: flex; flex-direction: column; width: min(100%, 520px); max-height: min(68vh, 560px); overflow: hidden; border-radius: 24px; background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 52%, #eaf8f7 100%) !important; }
[data-theme="dark"] .backup-picker { background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%) !important; }
.backup-picker header { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 10px; padding: 13px 12px 11px 16px; border-bottom: 1px solid var(--separator); }
.backup-picker header > div { display: flex; flex-direction: column; gap: 2px; }
.backup-picker header strong { color: var(--color-ink); font-size: calc(14px * var(--font-scale-body)); }
.backup-picker header span { color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); }
.backup-picker header button { display: grid; place-items: center; width: 30px; min-height: 30px; height: auto; border: 0; border-radius: 10px; background: transparent; color: var(--color-muted); font-size: calc(21px * var(--font-scale-title)); cursor: pointer; }
.remote-file-list { display: flex; flex: 1; flex-direction: column; gap: 5px; min-height: 0; padding: 8px; overflow-y: auto; }
.remote-file { display: flex; flex: none; align-items: center; gap: 9px; width: 100%; min-height: 50px; border: 1px solid transparent; border-radius: 14px; background: transparent; padding: 8px 9px; color: var(--color-ink); text-align: left; cursor: pointer; }
.remote-file.selected { border-color: rgba(79, 140, 255, .32); background: rgba(79, 140, 255, .1); }
.file-check { display: grid; place-items: center; flex: none; width: 22px; min-height: 22px; height: auto; border: 1.5px solid rgba(100, 116, 139, .38); border-radius: 50%; color: #fff; font-size: calc(12px * var(--font-scale-control)); font-weight: 700; }
.remote-file.selected .file-check { border-color: var(--accent); background: var(--accent); }
.file-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 3px; }
.file-copy strong { overflow: hidden; font-size: calc(11.5px * var(--font-scale-control)); text-overflow: ellipsis; white-space: nowrap; }
.file-copy small { color: var(--color-muted); font-size: calc(9.5px * var(--font-scale-caption)); }
.backup-picker footer { display: flex; flex: none; gap: 8px; padding: 9px 10px 10px; border-top: 1px solid var(--separator); }
@media (max-width: 390px) { .backup-card { padding: 13px; } .backup-button { flex-basis: 115px; } }
</style>
