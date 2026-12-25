<script setup lang="ts">
import { ref } from 'vue';
import AgentManager from '@/components/AgentManager.vue';
import AppearancePanel from '@/components/AppearancePanel.vue';
import CategoryManager from '@/components/CategoryManager.vue';
import ModelManager from '@/components/ModelManager.vue';

const activeTab = ref<'categories' | 'models' | 'agents' | 'appearance'>('models');

const tabs = [
  { id: 'models' as const, label: '模型' },
  { id: 'agents' as const, label: '智能体' },
  { id: 'categories' as const, label: '分类' },
  { id: 'appearance' as const, label: '外观' },
];
</script>

<template>
  <section class="page settings-page">
    <h1 class="page-title">设置</h1>
    <p class="page-subtitle">模型与 API Key、智能体与提示词、备忘录分类。</p>

    <nav class="settings-tabs" aria-label="设置分类">
      <button v-for="tab in tabs" :key="tab.id" type="button" :class="{ active: activeTab === tab.id }" @click="activeTab = tab.id">
        {{ tab.label }}
      </button>
    </nav>

    <div class="settings-card">
      <ModelManager v-if="activeTab === 'models'" />
      <AgentManager v-else-if="activeTab === 'agents'" />
      <CategoryManager v-else-if="activeTab === 'categories'" />
      <AppearancePanel v-else />
    </div>
  </section>
</template>

<style scoped>
.settings-page { padding-bottom: calc(88px + var(--safe-bottom)); }
.settings-tabs { display: flex; gap: 8px; margin-bottom: 12px; }
.settings-tabs button { border: 1px solid var(--color-line); border-radius: 999px; background: var(--color-surface); color: var(--color-muted); padding: 7px 15px; cursor: pointer; }
.settings-tabs button.active { border-color: var(--color-brand); background: var(--color-brand); color: #fff; }
.settings-card { padding: 16px; border: 1px solid var(--color-line); border-radius: 16px; background: #fff; }
</style>