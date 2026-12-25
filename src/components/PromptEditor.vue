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
const instruction = ref('');
const instructionNotice = ref('');

function friendlyText(raw: string): string {
  return raw
    .replace(/\{\{>\s*include\s+"[^"]+"\s*\}\}/g, '')
    .replace(/\{\{[^}]+\}\}/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function load() {
  const services = getServiceRegistry();
  prompt.value = await services.prompts.getByAgent(props.agent.id);
  content.value = friendlyText(prompt.value?.customPrompt ?? prompt.value?.defaultPrompt ?? '');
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
    await getServiceRegistry().prompts.saveCustom(props.agent.id, friendlyText(content.value), '自然语言修改');
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存失败。';
  } finally { saving.value = false; }
}

async function restore() {
  error.value = '';
  saving.value = true;
  try {
    await getServiceRegistry().prompts.restoreDefault(props.agent.id);
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '恢复失败。';
  } finally { saving.value = false; }
}

function addInstruction() {
  const text = instruction.value.trim();
  if (!text) return;
  content.value = `${content.value.trim()}\n\n补充要求：${text}`.trim();
  instruction.value = '';
  instructionNotice.value = '已加入提示词，点击“保存新版本”后生效。';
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
    <div class="friendly-tip">用普通中文描述这个智能体该做什么、怎么回答即可。安全规则、可用分类、当前时间等系统信息会自动附加，不需要写变量或模板代码。</div>
    <div class="tabs">
      <button type="button" :class="{ active: activeTab === 'edit' }" @click="activeTab = 'edit'">编辑提示词</button>
      <button type="button" :class="{ active: activeTab === 'history' }" @click="activeTab = 'history'">历史版本</button>
    </div>

    <template v-if="activeTab === 'edit'">
      <div class="chat-adjust">
        <input v-model="instruction" type="text" placeholder="像聊天一样补充要求，例如：回答更简洁，遇到模糊时间先问我" @keyup.enter="addInstruction" />
        <button type="button" class="mini-button" @click="addInstruction">加入提示词</button>
      </div>
      <div v-if="instructionNotice" class="instruction-notice">{{ instructionNotice }}</div>
      <textarea v-model="content" rows="11" placeholder="例如：你是我的工作助手，请把任务整理得简洁清晰，信息不完整时先向我确认。"></textarea>

      <details class="advanced-preview">
        <summary>高级：查看系统整理后的完整提示词</summary>
        <pre>{{ preview }}</pre>
      </details>

      <div class="actions">
        <button type="button" class="button button-secondary" :disabled="saving" @click="restore">恢复预制提示词</button>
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
.friendly-tip { padding: 9px 11px; border-radius: 11px; background: rgba(79,140,255,.09); color: #52627a; font-size: 12px; line-height: 1.6; }
.tabs { display: flex; gap: 8px; }
.tabs button { border: 0; border-bottom: 2px solid transparent; background: none; padding: 6px 2px; color: var(--color-muted); cursor: pointer; }
.tabs button.active { color: var(--color-brand); border-color: var(--color-brand); }
.chat-adjust { display: flex; gap: 7px; }
.chat-adjust input { flex: 1; min-width: 0; border: 1px solid var(--color-line); border-radius: 11px; padding: 9px 10px; font: inherit; font-size: 12px; outline: 0; }
.mini-button { border: 0; border-radius: 11px; padding: 0 12px; background: rgba(79,140,255,.14); color: var(--accent); font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; }
.instruction-notice { color: #21836f; font-size: 11px; }
textarea { width: 100%; min-height: 190px; border: 1px solid var(--color-line); border-radius: 12px; padding: 11px; font: inherit; line-height: 1.65; resize: vertical; }
.advanced-preview { padding: 8px 10px; border: 1px solid var(--color-line); border-radius: 10px; }
.advanced-preview summary { color: var(--color-muted); font-size: 11px; cursor: pointer; }
.advanced-preview pre { margin: 8px 0 0; white-space: pre-wrap; font: inherit; font-size: 11px; line-height: 1.55; max-height: 220px; overflow-y: auto; color: var(--color-muted); }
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