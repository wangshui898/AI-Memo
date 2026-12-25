<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import PromptEditor from './PromptEditor.vue';
import { toolDefinitions } from '@/ai';
import { getServiceRegistry } from '@/services/runtime';
import { setBackHandler } from '@/utils/backHandler';
import { useUiStore } from '@/stores/ui';
import type { AiAgent, AiModel } from '@/types/models';

const service = () => getServiceRegistry().agents;
const ui = useUiStore();
const agents = ref<AiAgent[]>([]);
const models = ref<AiModel[]>([]);
const loading = ref(true);
const error = ref('');
const showForm = ref(false);
const editingId = ref<string | null>(null);
const saving = ref(false);
const promptAgent = ref<AiAgent | null>(null);

const form = reactive({
  name: '',
  description: '',
  icon: '🤖',
  modelId: '' as string,
  allowed: [] as string[],
  temperature: null as number | null,
  maxTokens: null as number | null,
  timeout: null as number | null,
  isEnabled: true,
  autoRouteEnabled: true,
});

async function load() {
  loading.value = true;
  try {
    agents.value = await service().list();
    models.value = await getServiceRegistry().models.list();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载智能体失败。';
  } finally {
    loading.value = false;
  }
}

function resetForm() {
  Object.assign(form, {
    name: '',
    description: '',
    icon: '🤖',
    modelId: '',
    allowed: toolDefinitions.filter((tool) => tool.riskLevel !== 'dangerous').map((tool) => tool.name),
    temperature: null,
    maxTokens: null,
    timeout: null,
    isEnabled: true,
    autoRouteEnabled: true,
  });
}

function openCreate() {
  editingId.value = null;
  resetForm();
  showForm.value = true;
}

function openEdit(agent: AiAgent) {
  editingId.value = agent.id;
  const permissions = service().parsePermissions(agent.toolPermissions);
  Object.assign(form, {
    name: agent.name,
    description: agent.description,
    icon: agent.icon,
    modelId: agent.modelId ?? '',
    allowed: permissions.allowed,
    temperature: agent.temperature,
    maxTokens: agent.maxTokens,
    timeout: agent.timeout,
    isEnabled: agent.isEnabled === 1,
    autoRouteEnabled: agent.autoRouteEnabled === 1,
  });
  showForm.value = true;
}

async function save() {
  error.value = '';
  if (!form.name.trim()) {
    error.value = '请填写智能体名称。';
    return;
  }
  saving.value = true;
  try {
    const payload = {
      name: form.name,
      description: form.description,
      icon: form.icon,
      modelId: form.modelId || null,
      toolPermissions: { v: 1, allowed: form.allowed },
      temperature: form.temperature,
      maxTokens: form.maxTokens,
      timeout: form.timeout,
      isEnabled: form.isEnabled,
      autoRouteEnabled: form.autoRouteEnabled,
    };
    if (editingId.value) {
      await service().update(editingId.value, payload);
    } else {
      await service().create(payload);
    }
    showForm.value = false;
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存失败。';
  } finally {
    saving.value = false;
  }
}

async function toggle(agent: AiAgent) {
  try {
    await service().setEnabled(agent.id, agent.isEnabled !== 1);
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '切换失败。';
  }
}

async function clone(agent: AiAgent) {
  try {
    await service().clone(agent.id);
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '克隆失败。';
  }
}

async function remove(agent: AiAgent) {
  if (!(await ui.confirm({ title: '删除自定义智能体', message: `确定删除「${agent.name}」吗？`, confirmText: '删除', danger: true }))) {
    return;
  }
  try {
    await service().remove(agent.id);
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除失败。';
  }
}

let disposeBack: (() => void) | null = null;
onMounted(() => {
  disposeBack = setBackHandler(() => { if (promptAgent.value) { promptAgent.value = null; return true; } if (showForm.value) { showForm.value = false; return true; } return false; });
  void load();
});
onBeforeUnmount(() => disposeBack?.());
</script>

<template>
  <section class="agent-manager">
    <div class="section-heading">
      <div>
        <h2>智能体管理</h2>
        <p>内置 6 个预设智能体；自定义智能体可编辑、克隆和软删除。</p>
      </div>
      <button type="button" class="button button-primary small" @click="openCreate">＋ 新建智能体</button>
    </div>

    <div v-if="error" class="notice error">{{ error }}</div>
    <div v-if="loading" class="empty-card">正在加载智能体…</div>

    <div v-else class="agent-list">
      <article v-for="agent in agents" :key="agent.id" class="agent-row" :class="{ disabled: agent.isEnabled !== 1 }">
        <div class="agent-main">
          <span class="agent-icon">{{ agent.icon }}</span>
          <div>
            <div class="agent-title">
              <strong>{{ agent.name }}</strong>
              <span v-if="agent.isBuiltin === 1" class="tag">内置</span>
              <span v-if="agent.isDefault === 1" class="tag">兜底</span>
              <span v-if="agent.isEnabled !== 1" class="tag muted">已停用</span>
            </div>
            <p>{{ agent.description || '暂无描述' }}</p>
          </div>
        </div>
        <div class="agent-actions">
          <button type="button" class="text-action" @click="promptAgent = agent">提示词</button>
          <button v-if="agent.isBuiltin !== 1" type="button" class="text-action" @click="clone(agent)">克隆</button>
          <button type="button" class="text-action" @click="openEdit(agent)">编辑</button>
          <button v-if="agent.isBuiltin !== 1 || agent.isDefault !== 1" type="button" class="text-action" @click="toggle(agent)">{{ agent.isEnabled === 1 ? '停用' : '启用' }}</button>
          <button v-if="agent.isBuiltin !== 1" type="button" class="text-action danger" @click="remove(agent)">删除</button>
        </div>
      </article>
    </div>

    <div v-if="promptAgent" class="prompt-modal-mask" @click.self="promptAgent = null">
      <div class="prompt-modal-card">
        <PromptEditor :agent="promptAgent" @close="promptAgent = null" />
      </div>
    </div>

    <div v-if="showForm" class="modal-mask" @click.self="showForm = false">
      <form class="modal-card" @submit.prevent="save">
        <h3>{{ editingId ? '编辑智能体' : '新建智能体' }}</h3>
        <label class="modal-field"><span>名称</span><input v-model="form.name" type="text" maxlength="30" /></label>
        <label class="modal-field"><span>图标</span><input v-model="form.icon" type="text" maxlength="8" /></label>
        <label class="modal-field"><span>描述</span><textarea v-model="form.description" rows="2"></textarea></label>
        <label class="modal-field"><span>模型</span>
          <select v-model="form.modelId">
            <option value="">跟随默认模型</option>
            <option v-for="model in models" :key="model.id" :value="model.id" :disabled="model.isEnabled !== 1">{{ model.name }}</option>
          </select>
        </label>
        <div class="modal-grid">
          <label class="modal-field"><span>Temperature</span><input v-model.number="form.temperature" type="number" min="0" max="2" step="0.1" /></label>
          <label class="modal-field"><span>Max Tokens</span><input v-model.number="form.maxTokens" type="number" min="1" /></label>
          <label class="modal-field"><span>超时(ms)</span><input v-model.number="form.timeout" type="number" min="1000" /></label>
        </div>
        <label class="check-line"><input v-model="form.isEnabled" type="checkbox" /><span>启用</span></label>
        <label class="check-line"><input v-model="form.autoRouteEnabled" type="checkbox" /><span>允许自动路由</span></label>
        <div class="modal-actions">
          <button type="button" class="button button-secondary" :disabled="saving" @click="showForm = false">取消</button>
          <button type="submit" class="button button-primary" :disabled="saving">{{ saving ? '保存中…' : '保存' }}</button>
        </div>
      </form>
    </div>
  </section>
</template>

<style scoped>
.section-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 13px; }
.section-heading h2 { margin: 0 0 3px; color: var(--color-navy); font-size: 18px; }
.section-heading p { margin: 0; color: var(--color-muted); font-size: 12px; }
.button { border: 1px solid transparent; border-radius: 10px; padding: 9px 15px; cursor: pointer; }
.button.small { padding: 7px 11px; font-size: 12px; }
.button-primary { background: var(--color-brand); color: #fff; }
.button-secondary { border-color: var(--color-line); background: #fff; color: var(--color-ink); }
.notice { padding: 8px 10px; border-radius: 8px; font-size: 12px; margin-bottom: 10px; }
.notice.error { background: #fff3f2; color: #b42318; }
.empty-card { padding: 24px 16px; border: 1px dashed var(--color-line); border-radius: 12px; color: var(--color-muted); text-align: center; font-size: 13px; }
.agent-list { display: flex; flex-direction: column; gap: 9px; }
.agent-row { display: flex; justify-content: space-between; gap: 10px; padding: 12px; border: 1px solid var(--color-line); border-radius: 12px; background: #fff; }
.agent-row.disabled { opacity: 0.68; }
.agent-main { display: flex; gap: 10px; min-width: 0; }
.agent-icon { font-size: 24px; }
.agent-title { display: flex; gap: 7px; align-items: center; }
.agent-title strong { color: var(--color-navy); }
.agent-main p { margin: 4px 0 0; color: var(--color-muted); font-size: 12px; }
.tag { padding: 1px 6px; border-radius: 999px; background: #e8f3f1; color: var(--color-brand); font-size: 10px; }
.tag.muted { background: #e9edf1; color: var(--color-muted); }
.agent-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 2px; align-items: flex-start; }
.text-action { border: 0; background: none; color: var(--color-brand); font-size: 12px; cursor: pointer; }
.text-action.danger { color: #b42318; }
.prompt-modal-mask { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 14px; background: rgba(30,41,59,.34); backdrop-filter: blur(8px); }
.prompt-modal-card { width: min(100%, 520px); max-height: 90vh; overflow-y: auto; }
.prompt-modal-card :deep(.prompt-editor) { background: #fff !important; border-radius: 22px !important; box-shadow: 0 24px 60px rgba(20,35,70,.28) !important; backdrop-filter: none !important; }
.modal-mask { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 18px; background: rgb(16 24 40 / 45%); }
.modal-card { width: min(100%, 460px); max-height: 88vh; overflow-y: auto; padding: 18px; border-radius: 16px; background: #fff; }
.modal-card h3 { margin: 0 0 13px; color: var(--color-navy); }
.modal-field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 11px; font-size: 12px; font-weight: 600; }
.modal-field input, .modal-field textarea, .modal-field select { width: 100%; border: 1px solid var(--color-line); border-radius: 9px; padding: 9px 10px; font: inherit; font-weight: 400; }
.modal-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.tool-permissions { margin: 2px 0 12px; padding: 10px; border: 1px solid var(--color-line); border-radius: 10px; max-height: 210px; overflow-y: auto; }
.field-label { display: block; margin-bottom: 6px; color: var(--color-ink); font-size: 12px; font-weight: 600; }
.check-line { display: flex; align-items: center; gap: 7px; margin: 5px 0; font-size: 12px; }
.check-line small { color: #b45309; }
.modal-actions { display: flex; justify-content: flex-end; gap: 9px; }
</style>