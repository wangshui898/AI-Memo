<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { getServiceRegistry } from '@/services/runtime';

const form = reactive({ baseUrl: '', username: '', password: '', remoteDir: 'ai-memo', autoBackupEnabled: false });
const emit = defineEmits<{ (event: 'changed'): void }>();
const busy = ref<'' | 'save' | 'test'>('');
const feedback = ref<{ ok: boolean; message: string } | null>(null);

function currentConfig() {
  if (!form.baseUrl.trim() || !form.username.trim()) {
    feedback.value = { ok: false, message: '请填写 WebDAV 地址和用户名。' };
    return null;
  }
  if (!/^https?:\/\//i.test(form.baseUrl.trim())) {
    feedback.value = { ok: false, message: 'WebDAV 地址必须以 http:// 或 https:// 开头。' };
    return null;
  }
  return { ...form, baseUrl: form.baseUrl.trim(), username: form.username.trim(), remoteDir: form.remoteDir.trim() };
}

async function save() {
  if (busy.value) return;
  const config = currentConfig();
  if (!config) return;
  busy.value = 'save';
  try {
    await getServiceRegistry().webdav.setConfig(config);
    feedback.value = { ok: true, message: 'WebDAV 配置已保存，密码已写入安全存储。' };
    emit('changed');
  } catch (cause) { feedback.value = { ok: false, message: cause instanceof Error ? cause.message : '保存失败。' }; }
  finally { busy.value = ''; }
}

async function test() {
  if (busy.value) return;
  const config = currentConfig();
  if (!config) return;
  busy.value = 'test';
  feedback.value = null;
  try {
    const result = await getServiceRegistry().webdav.testConnection(config);
    feedback.value = { ok: result.ok, message: result.message };
  } catch (cause) { feedback.value = { ok: false, message: cause instanceof Error ? cause.message : '连接测试失败。' }; }
  finally { busy.value = ''; }
}

onMounted(async () => {
  try { Object.assign(form, await getServiceRegistry().webdav.getConfig()); }
  catch (cause) { feedback.value = { ok: false, message: cause instanceof Error ? cause.message : '读取 WebDAV 配置失败。' }; }
});
</script>

<template>
  <section class="webdav-panel">
    <div class="webdav-intro glass-surface"><span>☁️</span><p>Android 使用原生网络请求连接 WebDAV，不受浏览器跨域限制。支持坚果云、Nextcloud、OwnCloud 等常见 WebDAV 服务，密码会迁移并保存到 Android 安全存储。</p></div>
    <form class="webdav-form glass-surface" @submit.prevent="save">
      <label class="glass-field"><span>WebDAV 地址</span><input v-model="form.baseUrl" type="url" inputmode="url" autocomplete="url" placeholder="https://dav.example.com/dav/" /></label>
      <label class="glass-field"><span>用户名</span><input v-model="form.username" type="text" autocomplete="username" placeholder="登录用户名" /></label>
      <label class="glass-field"><span>密码 / 应用密码</span><input v-model="form.password" type="password" autocomplete="current-password" placeholder="保存在 Android 安全存储，不写入普通备份" /></label>
      <label class="glass-field"><span>远程备份目录</span><input v-model="form.remoteDir" type="text" placeholder="ai-memo" /><small>若目录不存在，测试连接或首次使用时由原生客户端自动创建。</small></label>
      <div v-if="feedback" class="webdav-feedback" :class="{ error: !feedback.ok }">{{ feedback.message }}</div>
      <div class="webdav-actions">
        <button type="button" class="webdav-button" :disabled="Boolean(busy)" @click="test">{{ busy === 'test' ? '测试中…' : '测试连接' }}</button>
        <button type="submit" class="webdav-button primary" :disabled="Boolean(busy)">{{ busy === 'save' ? '保存中…' : '保存配置' }}</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.webdav-panel { display: flex; flex-direction: column; gap: 12px; }
.webdav-intro { display: flex; align-items: flex-start; gap: 10px; padding: 12px 13px; border-radius: 18px; }
.webdav-intro > span { font-size: 20px; line-height: 1.2; }
.webdav-intro p { margin: 0; color: var(--color-muted); font-size: 11px; line-height: 1.6; }
.webdav-form { display: flex; flex-direction: column; gap: 12px; padding: 15px; border-radius: 21px; }
.glass-field { display: flex; flex-direction: column; gap: 5px; color: var(--color-ink); font-size: 12px; font-weight: 650; }
.glass-field input { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; outline: 0; background: var(--field-bg); padding: 10px 11px; color: var(--color-ink); font: inherit; font-weight: 400; }
.glass-field input:focus { border-color: rgba(79, 140, 255, .55); box-shadow: 0 0 0 3px rgba(79, 140, 255, .11); }
.glass-field small { color: var(--color-muted); font-size: 10px; font-weight: 400; line-height: 1.45; }
.webdav-feedback { padding: 9px 11px; border-radius: 12px; background: rgba(16, 155, 128, .1); color: #0f8b74; font-size: 11.5px; line-height: 1.5; }
.webdav-feedback.error { background: var(--danger-surface); color: var(--danger-ink); }
.webdav-actions { display: flex; gap: 9px; }
.webdav-button { flex: 1; min-height: 40px; border: 1px solid var(--glass-border); border-radius: 14px; background: var(--control-bg); color: var(--color-ink); font-size: 12.5px; font-weight: 650; cursor: pointer; }
.webdav-button.primary { border-color: transparent; background: var(--accent); color: #fff; box-shadow: 0 7px 18px rgba(79, 110, 247, .22); }
.webdav-button:disabled { opacity: .5; cursor: wait; }
</style>
