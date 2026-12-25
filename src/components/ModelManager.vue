<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import type { AiModel } from '@/types/models';

const service = () => getServiceRegistry().models;
const models = ref<AiModel[]>([]);
const hasKey = ref<Record<string, boolean>>({});
const loading = ref(true);
const error = ref('');
const showForm = ref(false);
const editingId = ref<string | null>(null);
const saving = ref(false);
const testingId = ref<string | null>(null);
const testResult = ref<Record<string, string>>({});

const form = reactive({
  name: '',
  baseUrl: '',
  modelName: '',
  apiType: 'openai',
  apiKey: '',
  temperature: null as number | null,
  maxTokens: null as number | null,
  timeout: null as number | null,
  extraParams: '',
  isEnabled: true,
  isDefault: false,
});

const isEdit = computed(() => Boolean(editingId.value));

async function load() {
  loading.value = true;
  try {
    models.value = await service().list();
    const keys: Record<string, boolean> = {};
    for (const model of models.value) {
      keys[model.id] = await service().hasApiKey(model.id);
    }
    hasKey.value = keys;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载模型失败。';
  } finally {
    loading.value = false;
  }
}

function resetForm() {
  Object.assign(form, {
    name: '',
    baseUrl: '',
    modelName: '',
    apiType: 'openai',
    apiKey: '',
    temperature: null,
    maxTokens: null,
    timeout: null,
    extraParams: '',
    isEnabled: true,
    isDefault: false,
  });
}

function openCreate() {
  editingId.value = null;
  resetForm();
  showForm.value = true;
}

function openEdit(model: AiModel) {
  editingId.value = model.id;
  Object.assign(form, {
    name: model.name,
    baseUrl: model.baseUrl,
    modelName: model.modelName,
    apiType: model.apiType,
    apiKey: '',
    temperature: model.temperature,
    maxTokens: model.maxTokens,
    timeout: model.timeout,
    extraParams: model.extraParams ?? '',
    isEnabled: model.isEnabled === 1,
    isDefault: model.isDefault === 1,
  });
  showForm.value = true;
}

async function save() {
  error.value = '';
  saving.value = true;
  try {
    if (editingId.value) {
      await service().update(editingId.value, { ...form, apiKey: form.apiKey || undefined });
    } else {
      await service().create(form);
    }
    showForm.value = false;
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存失败。';
  } finally {
    saving.value = false;
  }
}

async function setDefault(id: string) {
  try {
    await service().setDefault(id);
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '设置默认失败。';
  }
}

async function toggleEnabled(model: AiModel) {
  try {
    await service().setEnabled(model.id, model.isEnabled !== 1);
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '切换状态失败。';
  }
}

async function removeModel(model: AiModel) {
  if (!window.confirm(`删除模型「${model.name}」？关联智能体会切回默认模型，密钥也会被清除。`)) {
    return;
  }
  try {
    await service().remove(model.id);
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除失败。';
  }
}

async function test(model: AiModel) {
  testingId.value = model.id;
  testResult.value[model.id] = '测试中…';
  try {
    const result = await service().testConnection(model.id, form.apiKey ? { apiKey: form.apiKey } : undefined);
    testResult.value[model.id] = `${result.latencyMs}ms · ${result.message}`;
  } finally {
    testingId.value = null;
  }
}

onMounted(load);
</script>

<template>
  <section class="model-manager">
    <div class="section-heading">
      <div>
        <h2>大模型管理</h2>
        <p>OpenAI 兼容接口；API Key 只写入安全存储，不进入数据库或日志。</p>
      </div>
      <button type="button" class="button button-primary small" @click="openCreate">＋ 新增模型</button>
    </div>

    <div v-if="error" class="notice error">{{ error }}</div>
    <div v-if="loading" class="empty-card">正在加载模型…</div>
    <div v-else-if="models.length === 0" class="empty-card">还没有模型。添加一个兼容 OpenAI 的模型后即可开始对话。</div>

    <div v-else class="model-list">
      <article v-for="model in models" :key="model.id" class="model-row" :class="{ disabled: model.isEnabled !== 1 }">
        <div class="model-main">
          <div class="model-title">
            <strong>{{ model.name }}</strong>
            <span v-if="model.isDefault === 1" class="tag">默认</span>
            <span v-if="model.isEnabled !== 1" class="tag muted">已停用</span>
          </div>
          <p>{{ model.baseUrl }} · {{ model.modelName }}</p>
          <span class="key-state">{{ hasKey[model.id] ? 'API Key 已保存' : '未配置 API Key' }}</span>
          <span v-if="testResult[model.id]" class="test-result">{{ testResult[model.id] }}</span>
        </div>
        <div class="model-actions">
          <button type="button" class="text-action" :disabled="testingId === model.id" @click="test(model)">测试</button>
          <button v-if="model.isDefault !== 1" type="button" class="text-action" @click="setDefault(model.id)">设默认</button>
          <button type="button" class="text-action" @click="toggleEnabled(model)">{{ model.isEnabled === 1 ? '停用' : '启用' }}</button>
          <button type="button" class="text-action" @click="openEdit(model)">编辑</button>
          <button type="button" class="text-action danger" @click="removeModel(model)">删除</button>
        </div>
      </article>
    </div>

    <div v-if="showForm" class="modal-mask" @click.self="showForm = false">
      <form class="modal-card" @submit.prevent="save">
        <h3>{{ isEdit ? '编辑模型' : '新增模型' }}</h3>
        <label class="modal-field"><span>显示名称</span><input v-model="form.name" type="text" placeholder="DeepSeek / Qwen" /></label>
        <label class="modal-field"><span>Base URL</span><input v-model="form.baseUrl" type="text" placeholder="https://api.example.com/v1" /></label>
        <label class="modal-field"><span>Model Name</span><input v-model="form.modelName" type="text" placeholder="deepseek-chat" /></label>
        <label class="modal-field"><span>API Key</span><input v-model="form.apiKey" type="password" :placeholder="isEdit ? '留空则保留已保存的密钥' : 'sk-…'" /></label>
        <div class="modal-grid">
          <label class="modal-field"><span>Temperature</span><input v-model.number="form.temperature" type="number" min="0" max="2" step="0.1" /></label>
          <label class="modal-field"><span>Max Tokens</span><input v-model.number="form.maxTokens" type="number" min="1" /></label>
          <label class="modal-field"><span>超时(ms)</span><input v-model.number="form.timeout" type="number" min="1000" /></label>
        </div>
        <label class="modal-field"><span>API 类型</span><input v-model="form.apiType" type="text" /></label>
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
.section-heading p { margin: 0; color: var(--color-muted); font-size: 12px; line-height: 1.55; }
.button { border: 1px solid transparent; border-radius: 10px; padding: 9px 15px; cursor: pointer; }
.button.small { padding: 7px 11px; font-size: 12px; }
.button:disabled { opacity: 0.6; cursor: not-allowed; }
.button-primary { background: var(--color-brand); color: #fff; }
.button-secondary { border-color: var(--color-line); background: #fff; color: var(--color-ink); }
.notice { margin-bottom: 10px; padding: 8px 10px; border-radius: 8px; font-size: 12px; }
.notice.error { background: #fff3f2; color: #b42318; }
.empty-card { padding: 24px 16px; border: 1px dashed var(--color-line); border-radius: 12px; color: var(--color-muted); text-align: center; font-size: 13px; }
.model-list { display: flex; flex-direction: column; gap: 9px; }
.model-row { display: flex; justify-content: space-between; gap: 10px; padding: 12px; border: 1px solid var(--color-line); border-radius: 12px; background: #fff; }
.model-row.disabled { opacity: 0.68; }
.model-main { min-width: 0; }
.model-title { display: flex; align-items: center; gap: 7px; }
.model-title strong { color: var(--color-navy); }
.model-main p { margin: 4px 0 0; color: var(--color-muted); font-size: 12px; }
.tag { padding: 1px 6px; border-radius: 999px; background: #e8f3f1; color: var(--color-brand); font-size: 10px; }
.tag.muted { background: #e9edf1; color: var(--color-muted); }
.key-state { display: inline-block; margin-top: 6px; color: var(--color-brand); font-size: 11px; }
.test-result { display: block; margin-top: 4px; color: var(--color-muted); font-size: 11px; }
.model-actions { display: flex; align-items: flex-start; flex-wrap: wrap; gap: 2px; justify-content: flex-end; }
.text-action { border: 0; background: none; color: var(--color-brand); font-size: 12px; cursor: pointer; }
.text-action.danger { color: #b42318; }
.modal-mask { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 18px; background: rgb(16 24 40 / 45%); }
.modal-card { width: min(100%, 430px); max-height: 88vh; overflow-y: auto; padding: 18px; border-radius: 16px; background: #fff; }
.modal-card h3 { margin: 0 0 13px; color: var(--color-navy); }
.modal-field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 11px; font-size: 12px; font-weight: 600; }
.modal-field input { width: 100%; border: 1px solid var(--color-line); border-radius: 9px; padding: 9px 10px; font: inherit; font-weight: 400; }
.modal-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; }
.modal-actions { display: flex; justify-content: flex-end; gap: 9px; margin-top: 4px; }
</style>