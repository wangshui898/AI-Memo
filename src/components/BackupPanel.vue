<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import { useMemoStore } from '@/stores/memo';
import { usePreferencesStore } from '@/stores/preferences';
import { useUiStore } from '@/stores/ui';
import { saveLocalBackupFile } from '@/native/localBackupBridge';
import { backupFileNameFormat, type BackupScope } from '@/utils/backupNaming';
import type { WebdavBackupFile } from '@/services';

const props = defineProps<{ kind: BackupScope }>();
const ui = useUiStore();
const preferences = usePreferencesStore();
const memoStore = useMemoStore();
const password = ref('');
const busy = ref<'' | 'local-export' | 'local-import' | 'remote-backup' | 'remote-list' | 'remote-restore'>('');
const webdavReady = ref(false);
const pickerOpen = ref(false);
const remoteFiles = ref<WebdavBackupFile[]>([]);
const selectedFile = ref<string | null>(null);
const feedback = ref<{ tone: 'ok' | 'error' | 'info'; title: string; details: string[] } | null>(null);

const isConfig = computed(() => props.kind === 'config');
const label = computed(() => isConfig.value ? '配置备份' : '数据备份');
const fileFormat = computed(() => backupFileNameFormat(props.kind, password.value.length > 0));
const selectedFileInfo = computed(() => remoteFiles.value.find((file) => file.name === selectedFile.value) ?? null);

function show(tone: 'ok' | 'error' | 'info', title: string, ...details: string[]) {
  feedback.value = { tone, title, details: details.filter(Boolean) };
}

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback;
}

function formatFileTime(timestamp: number | null): string {
  if (!timestamp) return '时间未知';
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(timestamp));
}

async function refreshWebdavState() {
  const config = await getServiceRegistry().webdav.getConfig();
  webdavReady.value = Boolean(config.baseUrl && config.username && config.password);
}

async function refreshAfterRestore(scope: BackupScope | 'legacy') {
  if (scope === 'config' || scope === 'legacy') preferences.reloadFromStorage();
  if (scope === 'config' || scope === 'legacy') await refreshWebdavState();
  if (scope === 'data' || scope === 'legacy') await memoStore.refreshAll();
}

async function exportLocal() {
  if (busy.value) return;
  busy.value = 'local-export';
  feedback.value = null;
  try {
    const exported = await getServiceRegistry().backup.exportScopedBackup(props.kind, password.value);
    const saved = await saveLocalBackupFile(exported.fileName, exported.json);
    show('ok', `${label.value}导出完成`, `文件名：${saved.fileName}`, `保存路径：${saved.path}`);
  } catch (cause) { show('error', '本地导出失败', errorMessage(cause, '导出失败，请重试。')); }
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
  } catch (cause) { show('error', '本地恢复失败', errorMessage(cause, '恢复失败，请检查文件和密码。')); }
  finally { busy.value = ''; input.value = ''; }
}

async function backupToWebdav() {
  if (busy.value) return;
  if (!webdavReady.value) { show('error', 'WebDAV 尚未配置', '请先到“WebDAV 配置”填写地址、用户名和密码并测试连接。'); return; }
  busy.value = 'remote-backup';
  feedback.value = null;
  try {
    const exported = await getServiceRegistry().backup.exportScopedBackup(props.kind, password.value);
    const uploaded = await getServiceRegistry().webdav.uploadBackup(exported.fileName, exported.json);
    show('ok', 'WebDAV 备份完成', `文件名：${uploaded.fileName}`, `远程位置：${uploaded.remotePath}`);
  } catch (cause) { show('error', 'WebDAV 备份失败', errorMessage(cause, '上传失败，请检查网络和 WebDAV 配置。')); }
  finally { busy.value = ''; }
}

async function openRemoteRestore() {
  if (busy.value) return;
  if (!webdavReady.value) { show('error', 'WebDAV 尚未配置', '请先完成 WebDAV 配置。'); return; }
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
  } catch (cause) { show('error', '读取远程备份列表失败', errorMessage(cause, '请检查网络、目录权限和 WebDAV 配置。')); }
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
  } catch (cause) { show('error', 'WebDAV 恢复失败', errorMessage(cause, '恢复失败，文件未通过校验或密码错误。')); }
  finally { busy.value = ''; }
}

onMounted(() => { void refreshWebdavState(); });
</script>

<template>
  <section class="backup-panel">
    <p class="scope-intro">{{ isConfig ? '备份外观、头像、导航、APP 图标及快捷配置；不会包含备忘录、便签，也不会导出模型 API Key 或 WebDAV 密码。' : '备份备忘录、便签、分类、提醒、闹钟历史与对话等业务数据；外观、头像、模型和 WebDAV 配置保持不变。' }}</p>

    <div v-if="feedback" class="backup-feedback glass-surface" :class="feedback.tone" role="status">
      <strong>{{ feedback.title }}</strong>
      <span v-for="line in feedback.details" :key="line">{{ line }}</span>
    </div>

    <section class="backup-card glass-surface">
      <div class="card-heading"><span class="card-icon">📱</span><div><h3>本地导出与导入</h3><p>文件保存在本机，可自行复制或迁移。</p></div></div>
      <label class="glass-field"><span>加密密码（可选，至少 6 位）</span><input v-model="password" type="password" autocomplete="new-password" placeholder="留空则导出明文备份" /></label>
      <div class="format-hint"><span>文件名格式</span><code>{{ fileFormat }}</code></div>
      <div class="button-row">
        <button type="button" class="backup-button primary" :disabled="Boolean(busy)" @click="exportLocal">{{ busy === 'local-export' ? '导出中…' : `导出${label}` }}</button>
        <label class="backup-button" :class="{ disabled: Boolean(busy) }">导入{{ label }}<input type="file" accept=".json,application/json" hidden :disabled="Boolean(busy)" @change="importLocal" /></label>
      </div>
      <p class="security-note">Android 导出到“下载/AI-Memo”；导入时选择 JSON 文件。加密文件需要同一密码。</p>
    </section>

    <section class="backup-card glass-surface">
      <div class="card-heading"><span class="card-icon cloud">☁️</span><div><h3>WebDAV 云端备份与恢复</h3><p>{{ webdavReady ? '已配置 WebDAV，可直接上传或拉取备份列表。' : '尚未配置 WebDAV。' }}</p></div></div>
      <div class="button-row">
        <button type="button" class="backup-button primary" :disabled="Boolean(busy) || !webdavReady" @click="backupToWebdav">{{ busy === 'remote-backup' ? '上传中…' : 'WebDAV 备份' }}</button>
        <button type="button" class="backup-button" :disabled="Boolean(busy) || !webdavReady" @click="openRemoteRestore">{{ busy === 'remote-list' ? '拉取列表…' : 'WebDAV 恢复' }}</button>
      </div>
      <p class="security-note">备份成功后显示实际文件名；恢复会先拉取匹配的备份列表，不会直接恢复最新文件。</p>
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
.scope-intro { margin: 0 2px 2px; color: var(--color-muted); font-size: 12px; line-height: 1.65; }
.backup-feedback { display: flex; flex-direction: column; gap: 3px; padding: 11px 13px; border-radius: 17px; color: var(--color-muted); font-size: 11.5px; line-height: 1.5; overflow-wrap: anywhere; }
.backup-feedback strong { color: var(--color-ink); font-size: 13px; }
.backup-feedback.ok { border-color: rgba(16, 155, 128, .26); }
.backup-feedback.ok strong { color: #0f8b74; }
.backup-feedback.error { border-color: rgba(224, 98, 107, .3); background: var(--danger-surface) !important; }
.backup-feedback.error strong, .backup-feedback.error span { color: var(--danger-ink); }
.backup-card { display: flex; flex-direction: column; gap: 11px; padding: 15px; border-radius: 21px; }
.card-heading { display: flex; align-items: center; gap: 10px; }
.card-icon { display: grid; place-items: center; flex: none; width: 34px; height: 34px; border-radius: 12px; background: rgba(79, 140, 255, .12); font-size: 17px; }
.card-icon.cloud { background: rgba(14, 165, 233, .12); }
.card-heading h3 { margin: 0; color: var(--color-ink); font-size: 14px; }
.card-heading p { margin: 2px 0 0; color: var(--color-muted); font-size: 10.5px; line-height: 1.4; }
.glass-field { display: flex; flex-direction: column; gap: 5px; color: var(--color-ink); font-size: 11.5px; font-weight: 600; }
.glass-field input { width: 100%; border: 1px solid var(--glass-border); border-radius: 13px; outline: 0; background: var(--field-bg); padding: 10px 11px; color: var(--color-ink); font: inherit; font-weight: 400; }
.glass-field input:focus { border-color: rgba(79, 140, 255, .55); box-shadow: 0 0 0 3px rgba(79, 140, 255, .11); }
.format-hint { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; min-width: 0; color: var(--color-muted); font-size: 10.5px; }
.format-hint code { min-width: 0; padding: 3px 7px; border-radius: 7px; background: var(--surface-tint); color: var(--color-ink); font-size: 10px; overflow-wrap: anywhere; }
.button-row { display: flex; flex-wrap: wrap; gap: 8px; }
.backup-button { display: inline-flex; align-items: center; justify-content: center; flex: 1 1 130px; min-height: 39px; border: 1px solid var(--glass-border); border-radius: 13px; background: var(--control-bg); padding: 8px 12px; color: var(--color-ink); font-size: 12px; font-weight: 650; text-align: center; cursor: pointer; box-shadow: 0 5px 14px rgba(38, 52, 96, .07); }
.backup-button.primary { border-color: transparent; background: var(--accent); color: #fff; box-shadow: 0 7px 18px rgba(79, 110, 247, .22); }
.backup-button:disabled, .backup-button.disabled { opacity: .48; cursor: default; }
.security-note { margin: 0; color: var(--color-muted); font-size: 10px; line-height: 1.55; }
.backup-picker-layer { position: fixed; inset: 0; z-index: 70; display: flex; align-items: flex-end; justify-content: center; padding: 18px 14px calc(var(--safe-bottom) + 14px); background: rgba(15, 23, 42, .28); backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px); }
.backup-picker { display: flex; flex-direction: column; width: min(100%, 520px); max-height: min(68vh, 560px); overflow: hidden; border-radius: 24px; background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 52%, #eaf8f7 100%) !important; }
[data-theme="dark"] .backup-picker { background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%) !important; }
.backup-picker header { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 10px; padding: 13px 12px 11px 16px; border-bottom: 1px solid var(--separator); }
.backup-picker header > div { display: flex; flex-direction: column; gap: 2px; }
.backup-picker header strong { color: var(--color-ink); font-size: 14px; }
.backup-picker header span { color: var(--color-muted); font-size: 10.5px; }
.backup-picker header button { display: grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 10px; background: transparent; color: var(--color-muted); font-size: 21px; cursor: pointer; }
.remote-file-list { display: flex; flex: 1; flex-direction: column; gap: 5px; min-height: 0; padding: 8px; overflow-y: auto; }
.remote-file { display: flex; flex: none; align-items: center; gap: 9px; width: 100%; min-height: 50px; border: 1px solid transparent; border-radius: 14px; background: transparent; padding: 8px 9px; color: var(--color-ink); text-align: left; cursor: pointer; }
.remote-file.selected { border-color: rgba(79, 140, 255, .32); background: rgba(79, 140, 255, .1); }
.file-check { display: grid; place-items: center; flex: none; width: 22px; height: 22px; border: 1.5px solid rgba(100, 116, 139, .38); border-radius: 50%; color: #fff; font-size: 12px; font-weight: 700; }
.remote-file.selected .file-check { border-color: var(--accent); background: var(--accent); }
.file-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 3px; }
.file-copy strong { overflow: hidden; font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }
.file-copy small { color: var(--color-muted); font-size: 9.5px; }
.backup-picker footer { display: flex; flex: none; gap: 8px; padding: 9px 10px 10px; border-top: 1px solid var(--separator); }
@media (max-width: 390px) { .backup-card { padding: 13px; } .backup-button { flex-basis: 115px; } }
</style>
