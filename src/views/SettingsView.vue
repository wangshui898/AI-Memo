<script setup lang="ts">
import { ref } from 'vue';
import AppearancePanel from '@/components/AppearancePanel.vue';
import AgentManager from '@/components/AgentManager.vue';
import CategoryManager from '@/components/CategoryManager.vue';
import ModelManager from '@/components/ModelManager.vue';
import PromptSettings from '@/components/PromptSettings.vue';
import { usePreferencesStore } from '@/stores/preferences';

type Section = 'models' | 'agents' | 'prompts' | 'categories' | 'style' | 'backup' | 'webdav' | 'icon';
const preferences = usePreferencesStore();
const activeSection = ref<Section | null>(null);
const avatarInput = ref<HTMLInputElement | null>(null);
const avatarMessage = ref('');

const rows: Array<{ id: Section | 'avatar'; icon: string; title: string; desc: string }> = [
  { id: 'avatar', icon: '👤', title: '用户头像', desc: '从相册选择喜欢的头像' },
  { id: 'models', icon: '🧠', title: '模型管理', desc: '添加 OpenAI 兼容模型、测试连接与默认模型' },
  { id: 'agents', icon: '🤖', title: '智能体与模型', desc: '每个智能体可选择使用的模型和工具权限' },
  { id: 'prompts', icon: '✍️', title: '提示词配置', desc: '修改智能体提示词、恢复预制提示词' },
  { id: 'categories', icon: '🗂️', title: '分类管理', desc: '新增、编辑、排序与删除分类' },
  { id: 'style', icon: '🎨', title: '外观与风格', desc: '主题、主题色、底部导航和首页分类布局' },
  { id: 'backup', icon: '💾', title: '数据备份与恢复', desc: 'JSON 备份、加密备份和恢复' },
  { id: 'webdav', icon: '☁️', title: 'WebDAV 配置', desc: '配置远程备份与连接测试' },
  { id: 'icon', icon: '✨', title: 'APP 图标设置', desc: '切换默认或深蓝图标' },
];

async function chooseAvatar(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  avatarMessage.value = '';
  try {
    const dataUrl = await resizeImage(file, 256);
    preferences.setAvatar(dataUrl);
    avatarMessage.value = '头像已更新。';
  } catch (cause) {
    avatarMessage.value = cause instanceof Error ? cause.message : '头像更新失败。';
  }
}

function resizeImage(file: File, size: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('无法处理图片。'));
      const side = Math.min(image.width, image.height);
      const sx = (image.width - side) / 2;
      const sy = (image.height - side) / 2;
      ctx.drawImage(image, sx, sy, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败。')); };
    image.src = url;
  });
}

function openRow(row: typeof rows[number]) {
  if (row.id === 'avatar') avatarInput.value?.click();
  else activeSection.value = row.id;
}
</script>

<template>
  <section class="page settings-page">
    <input ref="avatarInput" type="file" accept="image/*" hidden @change="chooseAvatar" />

    <template v-if="!activeSection">
      <h1 class="settings-title">设置</h1>
      <div v-if="avatarMessage" class="avatar-notice glass-surface">{{ avatarMessage }}</div>
      <div class="settings-list">
        <button v-for="row in rows" :key="row.id" type="button" class="setting-row glass-surface" @click="openRow(row)">
          <span class="row-icon">{{ row.icon }}</span>
          <span class="row-text"><strong>{{ row.title }}</strong><small>{{ row.desc }}</small></span>
          <span class="chevron">›</span>
        </button>
      </div>
    </template>

    <template v-else>
      <div class="section-header">
        <button type="button" class="back-button" aria-label="返回设置" @click="activeSection = null">‹</button>
        <h1 class="settings-title">{{ rows.find((row) => row.id === activeSection)?.title }}</h1>
      </div>
      <div class="section-content glass-surface">
        <ModelManager v-if="activeSection === 'models'" />
        <AgentManager v-else-if="activeSection === 'agents'" />
        <PromptSettings v-else-if="activeSection === 'prompts'" />
        <CategoryManager v-else-if="activeSection === 'categories'" />
        <AppearancePanel v-else :section="activeSection" />
      </div>
    </template>
  </section>
</template>

<style scoped>
.settings-page { padding-top: 18px; padding-bottom: calc(108px + var(--safe-bottom)); }
.settings-title { margin: 0 0 16px; color: var(--color-ink); font-size: 28px; letter-spacing: .5px; }
.avatar-notice { margin-bottom: 10px; padding: 9px 12px; border-radius: 16px; color: var(--accent); font-size: 12px; }
.settings-list { display: flex; flex-direction: column; gap: 12px; }
.setting-row { display: flex; align-items: center; gap: 13px; width: 100%; min-height: 78px; padding: 15px 17px; border-radius: 24px; color: inherit; text-align: left; cursor: pointer; }
.row-icon { display: grid; place-items: center; flex: 0 0 auto; width: 38px; height: 38px; border-radius: 13px; background: rgba(79,140,255,.12); font-size: 20px; }
.row-text { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 3px; }
.row-text strong { color: var(--color-ink); font-size: 16px; font-weight: 650; }
.row-text small { overflow: hidden; color: var(--color-muted); font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }
.chevron { color: var(--color-muted); font-size: 26px; font-weight: 300; }
.section-header { display: flex; align-items: center; gap: 10px; margin-bottom: 13px; }
.section-header .settings-title { margin: 0; font-size: 22px; }
.back-button { width: 38px; height: 38px; border: 1px solid var(--glass-border); border-radius: 14px; background: var(--glass-bg); color: var(--color-ink); font-size: 28px; line-height: 1; cursor: pointer; backdrop-filter: blur(18px); }
.section-content { padding: 16px; border-radius: 24px; }
</style>