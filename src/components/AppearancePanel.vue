<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import { navEntries } from '@/router';
import { usePreferencesStore } from '@/stores/preferences';

const preferences = usePreferencesStore();
const message = ref('');
const busy = ref(false);
const webdav = ref({ baseUrl: '', username: '', password: '', remoteDir: 'ai-memo', autoBackupEnabled: false });
const webdavMessage = ref('');

async function loadWebdav() {
  webdav.value = await getServiceRegistry().webdav.getConfig();
}

async function saveWebdav() {
  await getServiceRegistry().webdav.setConfig(webdav.value);
  webdavMessage.value = 'WebDAV 配置已保存。';
}

async function testWebdav() {
  const result = await getServiceRegistry().webdav.testConnection();
  webdavMessage.value = result.message;
}

async function uploadBackup() {
  try {
    const json = await getServiceRegistry().backup.exportJson();
    const name = `ai-memo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const ok = await getServiceRegistry().webdav.upload(name, json);
    webdavMessage.value = ok ? '备份已上传。' : '备份上传失败。';
  } catch (cause) {
    webdavMessage.value = cause instanceof Error ? cause.message : '上传失败。';
  }
}

async function exportBackup() {
  busy.value = true;
  message.value = '';
  try {
    const json = await getServiceRegistry().backup.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ai-memo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    message.value = '备份已导出。';
  } catch (cause) {
    message.value = cause instanceof Error ? cause.message : '导出失败。';
  } finally {
    busy.value = false;
  }
}

async function importBackup(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) {
    return;
  }
  busy.value = true;
  message.value = '';
  try {
    await getServiceRegistry().backup.importJson(await file.text());
    message.value = '备份已恢复，数据已重载。';
  } catch (cause) {
    message.value = cause instanceof Error ? cause.message : '导入失败。';
  } finally {
    busy.value = false;
  }
}

function moveNav(index: number, direction: -1 | 1) {
  const next = [...preferences.navOrder];
  const target = index + direction;
  if (target < 0 || target >= next.length) {
    return;
  }
  [next[index], next[target]] = [next[target] as string, next[index] as string];
  preferences.setNavOrder(next);
}

onMounted(loadWebdav);
</script>

<template>
  <section class="appearance-panel">
    <h2>外观与导航</h2>
    <p>主题、强调色、底部导航顺序与显示。</p>
    <div v-if="message" class="notice">{{ message }}</div>

    <label class="field">
      <span>主题</span>
      <select :value="preferences.theme" @change="preferences.setTheme(($event.target as HTMLSelectElement).value as 'light' | 'dark' | 'system')">
        <option value="system">跟随系统</option>
        <option value="light">浅色</option>
        <option value="dark">深色</option>
      </select>
    </label>

    <label class="field">
      <span>主题色</span>
      <input type="color" :value="preferences.accent" @input="preferences.setAccent(($event.target as HTMLInputElement).value)" />
    </label>

    <div class="nav-rows">
      <div v-for="(id, index) in preferences.navOrder" :key="id" class="nav-row">
        <span>{{ navEntries.find((entry) => entry.path.slice(1) === id)?.label ?? id }}</span>
        <div class="row-actions">
          <button type="button" :disabled="index === 0" @click="moveNav(index, -1)">↑</button>
          <button type="button" :disabled="index === preferences.navOrder.length - 1" @click="moveNav(index, 1)">↓</button>
          <button type="button" :disabled="preferences.navOrder.length - preferences.hiddenNav.length <= 1 && !preferences.hiddenNav.includes(id)" @click="preferences.toggleNav(id)">
            {{ preferences.hiddenNav.includes(id) ? '显示' : '隐藏' }}
          </button>
        </div>
      </div>
      <button type="button" class="text-action" @click="preferences.resetNavigation">恢复默认导航</button>
    </div>

    <h3>数据备份</h3>
    <p>导出 JSON 备份；导入会完整覆盖当前数据。</p>
    <div class="backup-actions">
      <button type="button" class="button button-primary" :disabled="busy" @click="exportBackup">导出备份</button>
      <label class="button button-secondary">
        导入备份
        <input type="file" accept="application/json,.json" hidden @change="importBackup" />
      </label>
    </div>

    <h3>WebDAV 同步（P2）</h3>
    <div v-if="webdavMessage" class="notice">{{ webdavMessage }}</div>
    <label class="field"><span>WebDAV 地址</span><input v-model="webdav.baseUrl" type="text" placeholder="https://dav.example.com" /></label>
    <label class="field"><span>用户名</span><input v-model="webdav.username" type="text" /></label>
    <label class="field"><span>密码</span><input v-model="webdav.password" type="password" /></label>
    <label class="field"><span>远程目录</span><input v-model="webdav.remoteDir" type="text" /></label>
    <div class="backup-actions">
      <button type="button" class="button button-primary" @click="saveWebdav">保存配置</button>
      <button type="button" class="button button-secondary" @click="testWebdav">测试连接</button>
      <button type="button" class="button button-secondary" @click="uploadBackup">上传备份</button>
    </div>
  </section>
</template>

<style scoped>
.appearance-panel h2, .appearance-panel h3 { color: var(--color-navy); }
.appearance-panel p { color: var(--color-muted); font-size: 12px; margin: 0 0 12px; }
.notice { margin-bottom: 10px; padding: 8px 10px; border-radius: 8px; background: #e8f3f1; color: var(--color-brand); font-size: 12px; }
.field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; font-size: 12px; font-weight: 600; }
.field select, .field input { width: 100%; border: 1px solid var(--color-line); border-radius: 9px; padding: 9px 10px; background: #fff; color: var(--color-ink); }
.nav-rows { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
.nav-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 10px; border: 1px solid var(--color-line); border-radius: 10px; }
.nav-row span { color: var(--color-ink); font-size: 13px; }
.row-actions { display: flex; gap: 5px; }
.row-actions button { border: 1px solid var(--color-line); border-radius: 7px; background: #fff; color: var(--color-brand); padding: 4px 7px; cursor: pointer; }
.row-actions button:disabled { opacity: 0.4; cursor: not-allowed; }
.text-action { border: 0; background: none; color: var(--color-brand); cursor: pointer; font-size: 12px; }
.backup-actions { display: flex; flex-wrap: wrap; gap: 9px; }
.button { display: inline-flex; align-items: center; border: 1px solid transparent; border-radius: 9px; padding: 8px 13px; cursor: pointer; font-size: 13px; }
.button:disabled { opacity: 0.6; cursor: not-allowed; }
.button-primary { background: var(--color-brand); color: #fff; }
.button-secondary { border-color: var(--color-line); background: #fff; color: var(--color-ink); }
</style>