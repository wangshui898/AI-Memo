<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { usePreferencesStore } from '@/stores/preferences';
import { setBackHandler } from '@/utils/backHandler';
import AppearancePanel from '@/components/AppearancePanel.vue';
import AboutPanel from '@/components/AboutPanel.vue';
import AlarmSettingsPanel from '@/components/AlarmSettingsPanel.vue';
import AppIconPanel from '@/components/AppIconPanel.vue';
import AssistantConfig from '@/components/AssistantConfig.vue';
import AvatarDisplay from '@/components/AvatarDisplay.vue';
import AvatarSettings from '@/components/AvatarSettings.vue';
import BackupCenterPanel from '@/components/BackupCenterPanel.vue';
import CategoryManager from '@/components/CategoryManager.vue';
import ModelManager from '@/components/ModelManager.vue';
import PermissionSettings from '@/components/PermissionSettings.vue';
import StatisticsPanel from '@/components/StatisticsPanel.vue';
import { appIconUrl } from '@/constants/appIcons';
import { iconBridge, type IconStyle } from '@/native/iconBridge';

type Section = 'avatar' | 'categories' | 'style' | 'alarm' | 'icon' | 'backup' | 'models' | 'assistant' | 'about' | 'statistics' | 'permissions';
const router = useRouter();
const route = useRoute();
const preferences = usePreferencesStore();
const sectionIds: Section[] = ['avatar', 'categories', 'style', 'models', 'assistant', 'alarm', 'icon', 'backup', 'statistics', 'permissions', 'about'];
const backupAliases = new Set(['backup', 'webdav', 'config-backup', 'data-backup']);
const rawSection = typeof route.query.section === 'string' ? route.query.section : '';
const requestedRaw = backupAliases.has(rawSection) ? 'backup' : route.query.section;
const requestedSection = typeof requestedRaw === 'string' && sectionIds.includes(requestedRaw as Section) ? requestedRaw as Section : null;
const initialBackupKind = rawSection === 'data-backup' ? 'data' as const : 'config' as const;
const activeSection = ref<Section | null>(requestedSection);
const currentIconStyle = ref<IconStyle>(iconBridge.getStyle());

let disposeBack: (() => void) | null = null;
watch(activeSection, (value) => {
  disposeBack?.(); disposeBack = null;
  if (value) disposeBack = setBackHandler(() => { activeSection.value = null; return true; });
});
onBeforeUnmount(() => disposeBack?.());

const rows: Array<{ id: Section; icon: string; title: string }> = [
  { id: 'avatar', icon: '👤', title: '用户头像' },
  { id: 'categories', icon: '🗂️', title: '分类管理' },
  { id: 'style', icon: '🎨', title: '外观与布局' },
  { id: 'models', icon: '🧠', title: '模型配置' },
  { id: 'assistant', icon: '🤖', title: '智能体设置' },
  { id: 'alarm', icon: '⏰', title: '闹钟设置' },
  { id: 'icon', icon: '✨', title: 'APP 图标设置' },
  { id: 'backup', icon: '💾', title: '备份与恢复' },
  { id: 'statistics', icon: '📊', title: '统计功能' },
  { id: 'permissions', icon: '🛡️', title: '权限检查' },
  { id: 'about', icon: 'ℹ️', title: '关于 AI-Memo' },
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
          <span v-if="row.id === 'avatar'" class="row-avatar"><AvatarDisplay :avatar="preferences.avatar" :size="32" /></span>
          <span v-else-if="row.id === 'icon'" class="row-icon app-icon-preview"><img :src="appIconUrl(currentIconStyle)" alt="" /></span>
          <span v-else class="row-icon">{{ row.icon }}</span>
          <span class="row-text"><strong>{{ row.title }}</strong></span>
          <span class="chevron">›</span>
        </button>
      </div>
    </template>

    <template v-else>
      <div class="section-content">
        <AvatarSettings v-if="activeSection === 'avatar'" />
        <CategoryManager v-else-if="activeSection === 'categories'" />
        <AlarmSettingsPanel v-else-if="activeSection === 'alarm'" />
        <ModelManager v-else-if="activeSection === 'models'" />
        <AssistantConfig v-else-if="activeSection === 'assistant'" />
        <AboutPanel v-else-if="activeSection === 'about'" />
        <AppIconPanel v-else-if="activeSection === 'icon'" @changed="currentIconStyle = $event" />
        <StatisticsPanel v-else-if="activeSection === 'statistics'" />
        <PermissionSettings v-else-if="activeSection === 'permissions'" />
        <BackupCenterPanel v-else-if="activeSection === 'backup'" :initial-kind="initialBackupKind" />
        <AppearancePanel v-else-if="activeSection === 'style'" :section="activeSection" />
      </div>
    </template>
  </section>
</template>

<style scoped>
.settings-page { position: relative; padding-top: calc(var(--safe-top) + 14px); padding-bottom: calc(var(--nav-clearance) + 8px); }
.settings-header { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
.round-back { display: grid; place-items: center; flex: 0 0 auto; width: 38px; height: 38px; padding: 0; border: 1px solid rgba(255,255,255,.86); border-radius: 50%; background: rgba(255,255,255,.45); color: #1d2636; cursor: pointer; box-shadow: 0 8px 24px rgba(75,98,140,.13); backdrop-filter: blur(22px) saturate(150%); -webkit-backdrop-filter: blur(22px) saturate(150%); }
.round-back svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.settings-title { margin: 0; color: var(--color-ink); font-size: calc(20px * var(--font-scale-title)); font-weight: 600; letter-spacing: .2px; }
.settings-list { display: flex; flex-direction: column; gap: 11px; }
.setting-row { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 62px !important; padding: 11px 17px !important; border-radius: 21px !important; color: inherit; text-align: left; cursor: pointer; }
.row-avatar { display: grid; place-items: center; flex: 0 0 auto; margin-right: 4px; }
.row-icon { display: grid; place-items: center; flex: 0 0 auto; width: 32px; min-height: 32px; height: auto; border-radius: 11px; background: rgba(79,140,255,.1); font-size: calc(17px * var(--font-scale-heading)); }
.row-icon.app-icon-preview { padding: 2px; overflow: hidden; background: rgba(255,255,255,.7); }
.row-icon.app-icon-preview img { display: block; width: 100%; height: 100%; border-radius: 9px; object-fit: cover; }
.row-text { display: flex; flex: 1; min-width: 0; align-items: center; }
.row-text strong { color: var(--color-ink); font-size: calc(14px * var(--font-scale-body)); font-weight: 500; }
.chevron { color: #39465a; font-size: calc(23px * var(--font-scale-title)); font-weight: 300; line-height: 1; }
.section-content { padding: 0; background: transparent; }
:deep(.agent-row), :deep(.category-row), :deep(.prompt-row), :deep(.order-row), :deep(.upload-row) { background: transparent !important; box-shadow: none !important; border: 0 !important; border-bottom: 1px solid var(--color-line) !important; border-radius: 0 !important; backdrop-filter: none !important; }
:deep(.section-heading p), :deep(.hint) { display: none; }
:deep(.modal-grid) { display: flex !important; flex-direction: column !important; gap: 0 !important; }
:deep(.modal-field-row), :deep(.field-row) { display: flex !important; flex-direction: column !important; }
[data-theme="dark"] .round-back { background: rgba(30,41,59,.55); border-color: rgba(255,255,255,.12); color: #eef4ff; }
[data-theme="dark"] .chevron { color: #cbd5e1; }
</style>
