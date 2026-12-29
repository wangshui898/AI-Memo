<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import BackupPanel from '@/components/BackupPanel.vue';
import InitializationPanel from '@/components/InitializationPanel.vue';
import WebdavConfigPanel from '@/components/WebdavConfigPanel.vue';
import SettingInfo from '@/components/SettingInfo.vue';
import { getServiceRegistry } from '@/services/runtime';
import { localBackupDirectoryHint } from '@/native/localBackupBridge';
import { DEFAULT_LOCAL_BACKUP_DIRECTORY, normalizeLocalBackupDirectory } from '@/services';
import type { BackupScope } from '@/utils/backupNaming';
import { useAppStore } from '@/stores/app';
import { useAssistantStore } from '@/stores/assistant';
import { useMemoStore } from '@/stores/memo';
import { usePreferencesStore } from '@/stores/preferences';

const props = withDefaults(defineProps<{ initialKind?: BackupScope }>(), { initialKind: 'config' });
const activeKind = ref<BackupScope>(props.initialKind);
const localDirectory = ref(DEFAULT_LOCAL_BACKUP_DIRECTORY);
const directoryInput = ref(DEFAULT_LOCAL_BACKUP_DIRECTORY);
const directoryBusy = ref(false);
const directoryFeedback = ref<{ ok: boolean; message: string } | null>(null);
const webdavReady = ref(false);
const webdavState = ref<'unconfigured' | 'checking' | 'connected' | 'failed'>('checking');
const webdavMessage = ref('正在检测连接…');
let webdavCheckToken = 0;

const directoryHint = computed(() => localBackupDirectoryHint(localDirectory.value));
const preferences = usePreferencesStore();
const webdavLabel = computed(() => webdavState.value === 'connected' ? '已连接' : webdavState.value === 'checking' ? '检测中' : webdavState.value === 'failed' ? '未连通' : '未配置');

async function loadWebdavState() {
  const token = ++webdavCheckToken;
  try {
    const config = await getServiceRegistry().webdav.getConfig();
    if (!config.baseUrl.trim() || !config.username.trim() || !config.password) {
      if (token !== webdavCheckToken) return;
      webdavReady.value = false;
      webdavState.value = 'unconfigured';
      webdavMessage.value = '尚未配置';
      return;
    }
    webdavReady.value = false;
    webdavState.value = 'checking';
    webdavMessage.value = '正在检测连接…';
    const checked = await getServiceRegistry().webdav.testConnection(config);
    if (token !== webdavCheckToken) return;
    webdavReady.value = checked.ok;
    webdavState.value = checked.ok ? 'connected' : 'failed';
    webdavMessage.value = checked.message || (checked.ok ? '连接成功' : '连接失败');
  } catch (cause) {
    if (token !== webdavCheckToken) return;
    webdavReady.value = false;
    webdavState.value = 'failed';
    webdavMessage.value = cause instanceof Error ? cause.message : '连接检测失败';
  }
}

async function loadLocalDirectory() {
  localDirectory.value = await getServiceRegistry().backup.getLocalBackupDirectory();
  directoryInput.value = localDirectory.value;
}

async function saveDirectory() {
  if (directoryBusy.value) return;
  directoryBusy.value = true;
  directoryFeedback.value = null;
  try {
    const normalized = normalizeLocalBackupDirectory(directoryInput.value);
    localDirectory.value = await getServiceRegistry().backup.setLocalBackupDirectory(normalized);
    directoryInput.value = localDirectory.value;
    directoryFeedback.value = { ok: true, message: `本地备份目录已保存：${localBackupDirectoryHint(localDirectory.value)}` };
  } catch (cause) {
    directoryFeedback.value = { ok: false, message: cause instanceof Error ? cause.message : '保存备份目录失败。' };
  } finally { directoryBusy.value = false; }
}

async function resetDirectory() {
  if (directoryBusy.value) return;
  directoryBusy.value = true;
  directoryFeedback.value = null;
  try {
    localDirectory.value = await getServiceRegistry().backup.setLocalBackupDirectory(DEFAULT_LOCAL_BACKUP_DIRECTORY);
    directoryInput.value = localDirectory.value;
    directoryFeedback.value = { ok: true, message: '已恢复默认本地备份目录 AI-Memo。' };
  } catch (cause) {
    directoryFeedback.value = { ok: false, message: cause instanceof Error ? cause.message : '恢复默认目录失败。' };
  } finally { directoryBusy.value = false; }
}

async function afterConfigRestore(scope: BackupScope | 'legacy') {
  if (scope === 'data') return;
  await Promise.all([loadLocalDirectory(), loadWebdavState(), getServiceRegistry().backupAutomation.reloadFromStorage()]);
}

async function afterInitialization(scope: BackupScope) {
  const appStore = useAppStore();
  const assistant = useAssistantStore();
  appStore.setCategoryFilter('all');
  if (scope === 'config') {
    preferences.reloadFromStorage();
    await Promise.all([
      assistant.initialize(),
      loadLocalDirectory(),
      loadWebdavState(),
      getServiceRegistry().backupAutomation.reloadFromStorage(),
    ]);
    return;
  }
  assistant.$reset();
  await useMemoStore().refreshAll();
}

onMounted(() => { void Promise.all([loadLocalDirectory(), loadWebdavState()]); });
</script>

<template>
  <section class="backup-center">
    <details class="config-fold glass-surface">
      <summary>
        <svg class="config-fold-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        <span class="config-fold-icon">⚙️</span>
        <span class="config-fold-copy"><span class="config-fold-title"><strong>备份配置</strong><SettingInfo text="本地目录相对设备 Downloads；WebDAV 支持坚果云、Nextcloud、OwnCloud 等常见服务。密码保存在 Android 安全存储，远程目录不存在时会自动创建。" /></span><small>{{ localDirectory }} · WebDAV：{{ webdavLabel }}</small></span>
      </summary>
      <div class="config-fold-body">
        <section class="directory-card glass-surface">
          <div class="card-heading"><span class="card-icon">📁</span><div class="card-title-line"><h3>本地备份目录</h3><SettingInfo text="可填写 Downloads 下的单级或多级子目录，最多 6 级；默认目录为 AI-Memo。" /></div></div>
          <label class="directory-field"><span>备份目录</span><input v-model="directoryInput" type="text" maxlength="80" placeholder="AI-Memo" @keydown.enter.prevent="saveDirectory" /></label>
          <div class="directory-hint"><span>实际位置</span><code>{{ directoryHint }}</code></div>
          <div class="directory-actions">
            <button type="button" class="small-button primary" :disabled="directoryBusy" @click="saveDirectory">{{ directoryBusy ? '保存中…' : '保存目录' }}</button>
            <button type="button" class="small-button" :disabled="directoryBusy || localDirectory === DEFAULT_LOCAL_BACKUP_DIRECTORY" @click="resetDirectory">恢复默认</button>
          </div>
          <p v-if="directoryFeedback" class="directory-feedback" :class="{ error: !directoryFeedback.ok }">{{ directoryFeedback.message }}</p>
        </section>
        <div class="subsection-label"><span>WebDAV 配置</span><SettingInfo text="支持坚果云、Nextcloud、OwnCloud 等 WebDAV 服务，使用 Android 原生网络访问；密码保存在安全存储，不写入普通备份。" /></div>
        <WebdavConfigPanel @changed="loadWebdavState" />
      </div>
    </details>

    <div class="backup-type-tabs glass-surface" role="tablist" aria-label="备份恢复类型">
      <button type="button" role="tab" :aria-selected="activeKind === 'config'" :class="{ active: activeKind === 'config' }" @click="activeKind = 'config'"><span>🧩</span><strong>配置备份与恢复</strong><small>头像、主题、图标与设置</small></button>
      <button type="button" role="tab" :aria-selected="activeKind === 'data'" :class="{ active: activeKind === 'data' }" @click="activeKind = 'data'"><span>💾</span><strong>数据备份与恢复</strong><small>备忘录、便签与提醒</small></button>
    </div>
    <BackupPanel :key="activeKind" :kind="activeKind" :webdav-ready="webdavReady" :webdav-state="webdavState" :webdav-message="webdavMessage" :local-directory="localDirectory" @restored="afterConfigRestore" />
    <InitializationPanel @initialized="afterInitialization" />
  </section>
</template>

<style scoped>
.backup-center { display: flex; flex-direction: column; gap: 12px; }
.config-fold { overflow: hidden; border-radius: 20px; }
.config-fold > summary { display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 10px 12px; color: var(--color-ink); list-style: none; cursor: pointer; user-select: none; }
.config-fold > summary::-webkit-details-marker { display: none; }
.config-fold-icon { display: grid; place-items: center; flex: none; width: 34px; min-height: 34px; height: auto; border-radius: 12px; background: rgba(100, 116, 139, .12); font-size: calc(17px * var(--font-scale-heading)); }
.config-fold-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 2px; }
.config-fold-title { display: flex; align-items: center; gap: 6px; }
.config-fold-copy strong { font-size: calc(13px * var(--font-scale-control)); font-weight: 700; }
.config-fold-copy small { overflow: hidden; color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); line-height: 1.4; text-overflow: ellipsis; white-space: nowrap; }
.config-fold-chevron { flex: none; width: 17px; height: 17px; fill: none; stroke: var(--color-muted); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform .18s ease; }
.config-fold[open] .config-fold-chevron { transform: rotate(90deg); }
.config-fold-body { display: flex; flex-direction: column; gap: 12px; padding: 12px; border-top: 1px solid var(--separator); }
.stage-heading { display: flex; align-items: center; gap: 10px; margin: 3px 2px 0; }
.stage-heading > span { display: grid; place-items: center; flex: none; width: 27px; min-height: 27px; height: auto; border-radius: 10px; background: var(--accent); color: #fff; font-size: calc(12px * var(--font-scale-control)); font-weight: 750; box-shadow: 0 5px 13px rgba(79, 110, 247, .24); }
.stage-heading > div { display: flex; flex-direction: column; gap: 1px; }
.stage-heading strong { color: var(--color-ink); font-size: calc(13.5px * var(--font-scale-control)); }
.stage-heading small { color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); line-height: 1.4; }
.stage-heading.second { margin-top: 9px; }
.directory-card { display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: 21px; }
.card-heading { display: flex; align-items: center; gap: 10px; }
.card-icon { display: grid; place-items: center; flex: none; width: 34px; min-height: 34px; height: auto; border-radius: 12px; background: rgba(245, 158, 11, .13); font-size: calc(17px * var(--font-scale-heading)); }
.card-heading h3 { margin: 0; color: var(--color-ink); font-size: calc(13.5px * var(--font-scale-control)); }
.card-heading p { margin: 2px 0 0; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.4; }
.directory-field { display: flex; flex-direction: column; gap: 5px; color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 600; }
.directory-field input { width: 100%; border: 1px solid var(--glass-border); border-radius: 13px; outline: 0; background: var(--field-bg); padding: 10px 11px; color: var(--color-ink); font: inherit; font-weight: 400; }
.directory-field input:focus { border-color: rgba(79, 140, 255, .55); box-shadow: 0 0 0 3px rgba(79, 140, 255, .11); }
.directory-hint { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); }
.directory-hint code { padding: 3px 7px; border-radius: 7px; background: var(--surface-tint); color: var(--color-ink); font-size: calc(10px * var(--font-scale-caption)); overflow-wrap: anywhere; }
.directory-actions { display: flex; gap: 8px; }
.small-button { flex: 1; min-height: 36px; border: 1px solid var(--glass-border); border-radius: 12px; background: var(--control-bg); color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 650; cursor: pointer; }
.small-button.primary { border-color: transparent; background: var(--accent); color: #fff; }
.small-button:disabled { opacity: .45; cursor: default; }
.directory-feedback { margin: 0; padding: 7px 9px; border-radius: 10px; background: rgba(16, 155, 128, .09); color: #0f8b74; font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.45; }
.directory-feedback.error { background: var(--danger-surface); color: var(--danger-ink); }
.subsection-label { display: flex; align-items: center; gap: 6px; margin: 5px 3px -2px; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); font-weight: 650; letter-spacing: .2px; }
.card-title-line { display: flex; align-items: center; gap: 6px; }
.backup-type-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; padding: 5px; border-radius: 19px; }
.backup-type-tabs button { display: grid; grid-template-columns: auto 1fr; align-items: center; column-gap: 6px; min-width: 0; border: 1px solid transparent; border-radius: 14px; background: transparent; padding: 9px 8px; color: var(--color-muted); text-align: left; cursor: pointer; }
.backup-type-tabs button > span { grid-row: span 2; font-size: calc(17px * var(--font-scale-heading)); }
.backup-type-tabs strong { overflow: hidden; color: inherit; font-size: calc(11.5px * var(--font-scale-control)); text-overflow: ellipsis; white-space: nowrap; }
.backup-type-tabs small { overflow: hidden; color: inherit; font-size: calc(9px * var(--font-scale-caption)); opacity: .78; text-overflow: ellipsis; white-space: nowrap; }
.backup-type-tabs button.active { border-color: rgba(79, 140, 255, .24); background: rgba(79, 140, 255, .12); color: var(--accent); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .22); }
.active-kind-label { margin: 2px 3px -2px; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); font-weight: 700; }
</style>
