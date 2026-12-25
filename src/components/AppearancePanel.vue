<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import { navEntries } from '@/router';
import { usePreferencesStore } from '@/stores/preferences';
import { iconBridge } from '@/native/iconBridge';
import type { Category } from '@/types/models';

const props = defineProps<{ section?: 'style' | 'backup' | 'webdav' | 'icon' }>();
const preferences = usePreferencesStore();
const message = ref('');
const busy = ref(false);
const backupPassword = ref('');
const webdav = ref({ baseUrl: '', username: '', password: '', remoteDir: 'ai-memo', autoBackupEnabled: false });
const webdavMessage = ref('');
const iconMessage = ref('');
const categories = ref<Category[]>([]);

const orderedCategories = computed(() => {
  const order = preferences.categoryOrder;
  return [...categories.value].sort((a, b) => {
    const ai = order.indexOf(a.id);
    const bi = order.indexOf(b.id);
    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
  });
});

async function loadData() {
  webdav.value = await getServiceRegistry().webdav.getConfig();
  categories.value = await getServiceRegistry().category.listEnabled();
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

async function changeIcon(style: 'default' | 'alt') {
  try {
    await iconBridge.setIcon(style);
    iconMessage.value = '图标已切换，桌面图标可能稍后刷新。';
  } catch (cause) {
    iconMessage.value = cause instanceof Error ? cause.message : '图标切换失败。';
  }
}

async function exportBackup() {
  busy.value = true;
  message.value = '';
  try {
    const json = await getServiceRegistry().backup.exportJson();
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-memo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    message.value = '备份已导出。';
  } catch (cause) {
    message.value = cause instanceof Error ? cause.message : '导出失败。';
  } finally { busy.value = false; }
}

async function importBackup(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  busy.value = true;
  try {
    await getServiceRegistry().backup.importJson(await file.text());
    message.value = '备份已恢复。';
  } catch (cause) { message.value = cause instanceof Error ? cause.message : '导入失败。'; }
  finally { busy.value = false; }
}

async function exportEncryptedBackup() {
  busy.value = true;
  try {
    const json = await getServiceRegistry().backup.exportEncrypted(backupPassword.value);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-memo-backup-encrypted-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    message.value = '加密备份已导出。';
  } catch (cause) { message.value = cause instanceof Error ? cause.message : '导出失败。'; }
  finally { busy.value = false; }
}

async function importEncryptedBackup(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  busy.value = true;
  try {
    await getServiceRegistry().backup.importEncrypted(await file.text(), backupPassword.value);
    message.value = '加密备份已恢复。';
  } catch (cause) { message.value = cause instanceof Error ? cause.message : '解密失败。'; }
  finally { busy.value = false; }
}

function moveNav(index: number, direction: -1 | 1) {
  const next = [...preferences.navOrder];
  const target = index + direction;
  if (target < 0 || target >= next.length) return;
  [next[index], next[target]] = [next[target] as string, next[index] as string];
  preferences.setNavOrder(next);
}

function moveCategory(index: number, direction: -1 | 1) {
  const list = orderedCategories.value.map((item) => item.id);
  const target = index + direction;
  if (target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target] as string, list[index] as string];
  preferences.setCategoryOrder(list);
}

onMounted(loadData);
</script>

<template>
  <section class="appearance-panel">
    <template v-if="!props.section || props.section === 'style'">
      <h3>外观与主题</h3>
      <label class="field"><span>主题</span><select :value="preferences.theme" @change="preferences.setTheme(($event.target as HTMLSelectElement).value as 'light' | 'dark' | 'system')"><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select></label>
      <label class="field"><span>主题色</span><input type="color" :value="preferences.accent" @input="preferences.setAccent(($event.target as HTMLInputElement).value)" /></label>

      <h3>底部导航</h3>
      <div class="order-list">
        <div v-for="(id, index) in preferences.navOrder" :key="id" class="order-row">
          <span>{{ navEntries.find((entry) => entry.path.slice(1) === id)?.label ?? id }}</span>
          <div class="row-actions"><button type="button" :disabled="index === 0" @click="moveNav(index, -1)">↑</button><button type="button" :disabled="index === preferences.navOrder.length - 1" @click="moveNav(index, 1)">↓</button><button type="button" :disabled="preferences.navOrder.length - preferences.hiddenNav.length <= 1 && !preferences.hiddenNav.includes(id)" @click="preferences.toggleNav(id)">{{ preferences.hiddenNav.includes(id) ? '显示' : '隐藏' }}</button></div>
        </div>
        <button type="button" class="text-action" @click="preferences.resetNavigation">恢复默认导航</button>
      </div>

      <h3>首页分类显示与排序</h3>
      <div v-if="categories.length === 0" class="muted-note">暂无启用分类。</div>
      <div v-else class="order-list">
        <div v-for="(category, index) in orderedCategories" :key="category.id" class="order-row">
          <span>{{ category.icon }} {{ category.name }}</span>
          <div class="row-actions"><button type="button" :disabled="index === 0" @click="moveCategory(index, -1)">↑</button><button type="button" :disabled="index === orderedCategories.length - 1" @click="moveCategory(index, 1)">↓</button><button type="button" @click="preferences.toggleCategory(category.id)">{{ preferences.hiddenCategories.includes(category.id) ? '显示' : '隐藏' }}</button></div>
        </div>
        <button type="button" class="text-action" @click="preferences.resetCategories">恢复默认分类顺序</button>
      </div>
    </template>

    <template v-if="props.section === 'backup'">
      <h3>数据备份与恢复</h3>
      <div v-if="message" class="notice">{{ message }}</div>
      <div class="action-row"><button type="button" class="button primary" :disabled="busy" @click="exportBackup">导出备份</button><label class="button">导入备份<input type="file" accept=".json,application/json" hidden @change="importBackup" /></label></div>
      <label class="field"><span>备份密码（至少 6 位）</span><input v-model="backupPassword" type="password" /></label>
      <div class="action-row"><button type="button" class="button" :disabled="busy" @click="exportEncryptedBackup">导出加密备份</button><label class="button">导入加密备份<input type="file" accept=".json,application/json" hidden @change="importEncryptedBackup" /></label></div>
    </template>

    <template v-if="props.section === 'webdav'">
      <h3>WebDAV 同步</h3>
      <div v-if="webdavMessage" class="notice">{{ webdavMessage }}</div>
      <label class="field"><span>WebDAV 地址</span><input v-model="webdav.baseUrl" type="text" placeholder="https://dav.example.com" /></label>
      <label class="field"><span>用户名</span><input v-model="webdav.username" type="text" /></label>
      <label class="field"><span>密码</span><input v-model="webdav.password" type="password" /></label>
      <label class="field"><span>远程目录</span><input v-model="webdav.remoteDir" type="text" /></label>
      <div class="action-row"><button type="button" class="button primary" @click="saveWebdav">保存配置</button><button type="button" class="button" @click="testWebdav">测试连接</button><button type="button" class="button" @click="uploadBackup">上传备份</button></div>
    </template>

    <template v-if="props.section === 'icon'">
      <h3>APP 图标</h3>
      <div v-if="iconMessage" class="notice">{{ iconMessage }}</div>
      <div class="action-row"><button type="button" class="button" @click="changeIcon('default')">默认图标</button><button type="button" class="button" @click="changeIcon('alt')">深蓝图标</button></div>
      <p class="muted-note">切换后桌面图标可能稍有延迟，请稍后回到桌面查看。</p>
    </template>
  </section>
</template>

<style scoped>
h3 { margin: 16px 0 8px; color: var(--color-ink); font-size: 15px; }
h3:first-child { margin-top: 0; }
.field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 11px; color: var(--color-ink); font-size: 12px; font-weight: 600; }
.field input, .field select { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; padding: 10px 11px; background: rgba(255,255,255,.55); color: var(--color-ink); font: inherit; font-weight: 400; }
.order-list { display: flex; flex-direction: column; gap: 8px; margin-bottom: 13px; }
.order-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border: 1px solid var(--glass-border); border-radius: 16px; background: rgba(255,255,255,.38); }
.order-row > span { color: var(--color-ink); font-size: 13px; }
.row-actions, .action-row { display: flex; flex-wrap: wrap; gap: 7px; }
.row-actions button { border: 1px solid var(--glass-border); border-radius: 10px; padding: 5px 8px; background: rgba(255,255,255,.5); color: var(--accent); cursor: pointer; }
.row-actions button:disabled { opacity: .35; cursor: not-allowed; }
.text-action { align-self: flex-start; border: 0; background: none; color: var(--accent); font-size: 12px; cursor: pointer; }
.button { display: inline-flex; align-items: center; border: 1px solid var(--glass-border); border-radius: 13px; padding: 8px 13px; background: rgba(255,255,255,.5); color: var(--color-ink); font-size: 13px; cursor: pointer; }
.button.primary { border-color: transparent; background: var(--accent); color: #fff; }
.notice { margin-bottom: 10px; padding: 8px 10px; border-radius: 12px; background: rgba(219,234,254,.65); color: var(--accent); font-size: 12px; }
.muted-note { margin: 8px 0 0; color: var(--color-muted); font-size: 12px; line-height: 1.55; }
</style>