<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import type { AiAgent, AiPrompt, AiPromptVersion } from '@/types/models';

const props = defineProps<{ agent: AiAgent }>();
const emit = defineEmits<{ (event: 'close'): void }>();

const prompt = ref<AiPrompt | null>(null);
const versions = ref<AiPromptVersion[]>([]);
const content = ref('');
const preview = ref('');
const saving = ref(false);
const error = ref('');
const activeTab = ref<'edit' | 'history'>('edit');

async function load() {
  const services = getServiceRegistry();
  prompt.value = await services.prompts.getByAgent(props.agent.id);
  content.value = prompt.value?.customPrompt ?? prompt.value?.defaultPrompt ?? '';
  versions.value = await services.prompts.versions(props.agent.id);
  await refreshPreview();
}

async function refreshPreview() {
  const categories = await getServiceRegistry().category.listEnabled();
  preview.value = await getServiceRegistry().prompts.preview(props.agent.id, props.agent.name, categories);
}

async function save() {
  error.value = '';
  saving.value = true;
  try {
    await getServiceRegistry().prompts.saveCustom(props.agent.id, content.value, '手动保存');
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存失败。';
  } finally {
    saving.value = false;
  }
}

async function restore() {
  error.value = '';
  saving.value = true;
  try {
    await getServiceRegistry().prompts.restoreDefault(props.agent.id);
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '恢复失败。';
  } finally {
    saving.value = false;
  }
}

watch(() => props.agent.id, load, { immediate: true });
onMounted(load);
</script>

<template>
  <div class="prompt-editor">
    <div class="prompt-head">
      <h3>提示词 · {{ agent.name }}</h3>
      <button type="button" class="icon-close" @click="emit('close')">×</button>
    </div>
    <div v-if="error" class="notice error">{{ error }}</div>
    <div class="tabs">
      <button type="button" :class="{ active: activeTab === 'edit' }" @click="activeTab = 'edit'">编辑</button>
      <button type="button" :class="{ active: activeTab === 'history' }" @click="activeTab = 'history'">历史版本</button>
    </div>

    <template v-if="activeTab === 'edit'">
      <textarea v-model="content" rows="10" placeholder="输入提示词，支持 {{categories}} 等白名单变量"></textarea>
      <div class="preview-block">
        <div class="preview-title">最终提示词预览</div>
        <pre>{{ preview }}</pre>
      </div>
      <div class="actions">
        <button type="button" class="button button-secondary" :disabled="saving" @click="restore">恢复默认</button>
        <button type="button" class="button button-primary" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存新版本' }}</button>
      </div>
    </template>

    <template v-else>
      <div v-if="versions.length === 0" class="empty">暂无历史版本。</div>
      <div v-else class="version-list">
        <div v-for="version in versions" :key="version.id" class="version-row">
          <span class="version-num">v{{ version.version }}</span>
          <span class="version-meta">{{ version.source }} · {{ new Date(version.createdAt).toLocaleString() }}</span>
          <span v-if="version.isArchived" class="tag">已归档</span>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.prompt-editor { display: flex; flex-direction: column; gap: 10px; padding: 15px; border: 1px solid var(--color-line); border-radius: 14px; background: #fff; }
.prompt-head { display: flex; justify-content: space-between; align-items: center; }
.prompt-head h3 { margin: 0; color: var(--color-navy); font-size: 16px; }
.icon-close { border: 0; background: none; font-size: 22px; color: var(--color-muted); cursor: pointer; }
.notice { padding: 8px 10px; border-radius: 8px; font-size: 12px; }
.notice.error { background: #fff3f2; color: #b42318; }
.tabs { display: flex; gap: 8px; }
.tabs button { border: 0; border-bottom: 2px solid transparent; background: none; padding: 6px 2px; color: var(--color-muted); cursor: pointer; }
.tabs button.active { color: var(--color-brand); border-color: var(--color-brand); }
textarea { width: 100%; min-height: 180px; border: 1px solid var(--color-line); border-radius: 10px; padding: 10px; font: inherit; line-height: 1.6; }
.preview-block { background: var(--color-bg); border-radius: 10px; padding: 10px; }
.preview-title { margin-bottom: 5px; color: var(--color-muted); font-size: 11px; }
pre { margin: 0; white-space: pre-wrap; font: inherit; font-size: 12px; line-height: 1.55; max-height: 240px; overflow-y: auto; }
.actions { display: flex; justify-content: flex-end; gap: 9px; }
.button { border: 1px solid transparent; border-radius: 9px; padding: 8px 13px; cursor: pointer; }
.button:disabled { opacity: 0.6; }
.button-primary { background: var(--color-brand); color: #fff; }
.button-secondary { border-color: var(--color-line); background: #fff; color: var(--color-ink); }
.empty { color: var(--color-muted); font-size: 12px; padding: 12px 0; }
.version-list { display: flex; flex-direction: column; gap: 7px; }
.version-row { display: flex; gap: 10px; align-items: center; padding: 9px 10px; border: 1px solid var(--color-line); border-radius: 9px; font-size: 12px; }
.version-num { color: var(--color-brand); font-weight: 700; }
.version-meta { color: var(--color-muted); }
.tag { padding: 1px 6px; border-radius: 999px; background: #e9edf1; color: var(--color-muted); font-size: 10px; }
</style>