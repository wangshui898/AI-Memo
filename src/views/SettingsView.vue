<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import AppearancePanel from '@/components/AppearancePanel.vue';
import AgentManager from '@/components/AgentManager.vue';
import AvatarSettings from '@/components/AvatarSettings.vue';
import CategoryManager from '@/components/CategoryManager.vue';
import ModelManager from '@/components/ModelManager.vue';
import PermissionSettings from '@/components/PermissionSettings.vue';
import PromptSettings from '@/components/PromptSettings.vue';
import StatisticsPanel from '@/components/StatisticsPanel.vue';

type Section = 'avatar' | 'categories' | 'style' | 'icon' | 'webdav' | 'backup' | 'models' | 'agents' | 'prompts' | 'statistics' | 'permissions';
const router = useRouter();
const activeSection = ref<Section | null>(null);

const rows: Array<{ id: Section; icon: string; title: string; desc: string }> = [
  { id: 'avatar', icon: '👤', title: '头像选择', desc: '选择系统头像或从相册上传' },
  { id: 'categories', icon: '🗂️', title: '分类管理', desc: '新增、编辑、排序与删除分类' },
  { id: 'style', icon: '🎨', title: '外观与风格', desc: '主题、主题色、底部导航和首页分类布局' },
  { id: 'icon', icon: '✨', title: 'APP 图标设置', desc: '切换多种预制图标风格' },
  { id: 'webdav', icon: '☁️', title: 'WebDAV 配置', desc: '配置远程备份与连接测试' },
  { id: 'backup', icon: '💾', title: '数据备份与恢复', desc: '普通备份、加密备份与恢复' },
  { id: 'models', icon: '🧠', title: '大模型配置', desc: '添加模型、连接测试、默认模型' },
  { id: 'agents', icon: '🤖', title: '智能体配置', desc: '选择模型、工具权限与预设智能体' },
  { id: 'prompts', icon: '✍️', title: '提示词配置', desc: '修改每个智能体的提示词或恢复预制提示词' },
  { id: 'statistics', icon: '📊', title: '统计功能', desc: '按时间统计备忘录、便签、提醒、模型请求和智能体路由' },
  { id: 'permissions', icon: '🛡️', title: '权限检查', desc: '检查通知、精确闹钟、后台与麦克风权限' },
];

function openRow(row: typeof rows[number]) {
  activeSection.value = row.id;
}
</script>

<template>
  <section class="page settings-page">
    <button type="button" class="home-button" aria-label="回到主页" @click="router.push({ name: 'memo' })">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 10.6 12 3.5l8.5 7.1M5.8 9.4v10.2h12.4V9.4M9.4 19.6v-5.4h5.2v5.4" /></svg>
    </button>
    <template v-if="!activeSection">
      <h1 class="settings-title">设置</h1>
      <div class="settings-list">
        <button v-for="row in rows" :key="row.id" type="button" class="setting-row" @click="openRow(row)">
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
      <div class="section-content">
        <AvatarSettings v-if="activeSection === 'avatar'" />
        <CategoryManager v-else-if="activeSection === 'categories'" />
        <ModelManager v-else-if="activeSection === 'models'" />
        <AgentManager v-else-if="activeSection === 'agents'" />
        <PromptSettings v-else-if="activeSection === 'prompts'" />
        <StatisticsPanel v-else-if="activeSection === 'statistics'" />
        <PermissionSettings v-else-if="activeSection === 'permissions'" />
        <AppearancePanel v-else :section="activeSection" />
      </div>
    </template>
  </section>
</template>

<style scoped>
.settings-page { position: relative; padding-top: 16px; padding-bottom: calc(108px + var(--safe-bottom)); }
.home-button { position: absolute; top: 12px; right: 16px; z-index: 5; display: grid; place-items: center; width: 40px; height: 40px; border: 0; border-radius: 12px; background: transparent; color: #111827; cursor: pointer; box-shadow: none; }
.home-button svg { width: 25px; height: 25px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.settings-title { margin: 0 0 18px; color: var(--color-ink); font-size: 27px; letter-spacing: .5px; }
.settings-list { display: flex; flex-direction: column; }
.setting-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 68px; padding: 13px 4px; border: 0; border-bottom: 1px solid var(--color-line); background: transparent; color: inherit; text-align: left; cursor: pointer; }
.row-icon { display: grid; place-items: center; flex: 0 0 auto; width: 36px; height: 36px; border-radius: 10px; font-size: 19px; }
.row-text { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 2px; }
.row-text strong { color: var(--color-ink); font-size: 16px; font-weight: 600; }
.row-text small { overflow: hidden; color: var(--color-muted); font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }
.chevron { color: var(--color-muted); font-size: 25px; font-weight: 300; }
.section-header { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.section-header .home-button { position: absolute; top: 12px; right: 16px; z-index: 5; display: grid; place-items: center; width: 40px; height: 40px; border: 0; border-radius: 12px; background: transparent; color: #111827; cursor: pointer; box-shadow: none; }
.home-button svg { width: 25px; height: 25px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.settings-title { margin: 0; font-size: 22px; }
.back-button { width: 38px; height: 38px; border: 0; border-radius: 10px; background: transparent; color: var(--color-ink); font-size: 30px; line-height: 1; cursor: pointer; }
.section-content { padding: 0; background: transparent; }
:deep(.model-row), :deep(.agent-row), :deep(.category-row), :deep(.prompt-row), :deep(.order-row), :deep(.upload-row) { background: transparent !important; box-shadow: none !important; border: 0 !important; border-bottom: 1px solid var(--color-line) !important; border-radius: 0 !important; backdrop-filter: none !important; }
:deep(.section-heading p), :deep(.hint) { display: none; }
:deep(.modal-grid) { display: flex !important; flex-direction: column !important; gap: 0 !important; }
:deep(.modal-field-row), :deep(.field-row) { display: flex !important; flex-direction: column !important; }
</style>