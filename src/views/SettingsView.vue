<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { usePreferencesStore } from '@/stores/preferences';
import { setBackHandler } from '@/utils/backHandler';
import AppearancePanel from '@/components/AppearancePanel.vue';
import AgentManager from '@/components/AgentManager.vue';
import AvatarDisplay from '@/components/AvatarDisplay.vue';
import AvatarSettings from '@/components/AvatarSettings.vue';
import CategoryManager from '@/components/CategoryManager.vue';
import ModelManager from '@/components/ModelManager.vue';
import PermissionSettings from '@/components/PermissionSettings.vue';
import PromptSettings from '@/components/PromptSettings.vue';
import StatisticsPanel from '@/components/StatisticsPanel.vue';

type Section = 'avatar' | 'categories' | 'style' | 'icon' | 'webdav' | 'backup' | 'models' | 'agents' | 'prompts' | 'statistics' | 'permissions';
const router = useRouter();
const preferences = usePreferencesStore();
const activeSection = ref<Section | null>(null);

let disposeBack: (() => void) | null = null;
watch(activeSection, (value) => {
  disposeBack?.(); disposeBack = null;
  if (value) disposeBack = setBackHandler(() => { activeSection.value = null; return true; });
});
onBeforeUnmount(() => disposeBack?.());

const rows: Array<{ id: Section; title: string }> = [
  { id: 'avatar', title: '用户头像' },
  { id: 'categories', title: '分类管理' },
  { id: 'style', title: '外观与布局' },
  { id: 'icon', title: 'APP 图标设置' },
  { id: 'webdav', title: 'WebDAV 配置' },
  { id: 'backup', title: '数据备份与恢复' },
  { id: 'models', title: '大模型配置' },
  { id: 'agents', title: '智能体配置' },
  { id: 'prompts', title: '提示词配置' },
  { id: 'statistics', title: '统计功能' },
  { id: 'permissions', title: '权限检查' },
];

function goBack() {
  if (activeSection.value) activeSection.value = null;
  else void router.push({ name: 'memo' });
}
</script>

<template>
  <section class="page settings-page">
    <header class="settings-header">
      <button type="button" class="round-back" aria-label="返回" @click="goBack">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" /></svg>
      </button>
      <h1 class="settings-title">{{ activeSection ? rows.find((row) => row.id === activeSection)?.title : '设置' }}</h1>
    </header>

    <template v-if="!activeSection">
      <div class="settings-list">
        <button v-for="row in rows" :key="row.id" type="button" class="setting-row glass-surface" @click="activeSection = row.id">
          <span v-if="row.id === 'avatar'" class="row-avatar"><AvatarDisplay :avatar="preferences.avatar" :size="40" /></span>
          <span class="row-text"><strong>{{ row.title }}</strong></span>
          <span class="chevron">›</span>
        </button>
      </div>
    </template>

    <template v-else>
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
.settings-page { position: relative; padding-top: 14px; padding-bottom: calc(108px + var(--safe-bottom)); }
.settings-header { display: flex; align-items: center; gap: 14px; margin-bottom: 18px; }
.round-back { display: grid; place-items: center; flex: 0 0 auto; width: 48px; height: 48px; padding: 0; border: 1px solid rgba(255,255,255,.86); border-radius: 50%; background: rgba(255,255,255,.45); color: #1d2636; cursor: pointer; box-shadow: 0 8px 24px rgba(75,98,140,.13); backdrop-filter: blur(22px) saturate(150%); -webkit-backdrop-filter: blur(22px) saturate(150%); }
.round-back svg { width: 26px; height: 26px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.settings-title { margin: 0; color: var(--color-ink); font-size: 27px; font-weight: 650; letter-spacing: .5px; }
.settings-list { display: flex; flex-direction: column; gap: 13px; }
.setting-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 76px; padding: 14px 20px; border-radius: 24px; color: inherit; text-align: left; cursor: pointer; }
.row-avatar { display: grid; place-items: center; flex: 0 0 auto; margin-right: 4px; }
.row-text { display: flex; flex: 1; min-width: 0; align-items: center; }
.row-text strong { color: var(--color-ink); font-size: 18px; font-weight: 500; }
.chevron { color: #39465a; font-size: 29px; font-weight: 300; line-height: 1; }
.section-content { padding: 0; background: transparent; }
:deep(.model-row), :deep(.agent-row), :deep(.category-row), :deep(.prompt-row), :deep(.order-row), :deep(.upload-row) { background: transparent !important; box-shadow: none !important; border: 0 !important; border-bottom: 1px solid var(--color-line) !important; border-radius: 0 !important; backdrop-filter: none !important; }
:deep(.section-heading p), :deep(.hint) { display: none; }
:deep(.modal-grid) { display: flex !important; flex-direction: column !important; gap: 0 !important; }
:deep(.modal-field-row), :deep(.field-row) { display: flex !important; flex-direction: column !important; }
[data-theme="dark"] .round-back { background: rgba(30,41,59,.55); border-color: rgba(255,255,255,.12); color: #eef4ff; }
[data-theme="dark"] .chevron { color: #cbd5e1; }
</style>