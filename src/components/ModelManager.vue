<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { PROVIDER_PRESETS, SPEECH_PROVIDER_PRESETS, findProvider, providerForModelRecord } from '@/constants/modelPresets';
import { getServiceRegistry } from '@/services/runtime';
import { setBackHandler } from '@/utils/backHandler';
import { useUiStore } from '@/stores/ui';
import ModelBrandIcon from '@/components/ModelBrandIcon.vue';
import SettingInfo from '@/components/SettingInfo.vue';
import type { AiModel, ModelPurpose } from '@/types/models';
import type { SpeechLanguage, SpeechMaxDuration } from '@/services';

interface CatalogState { models: string[]; message: string; loading: boolean }

const service = () => getServiceRegistry().models;
const ui = useUiStore();
const models = ref<AiModel[]>([]);
const hasKey = ref<Record<string, boolean>>({});
const catalogs = ref<Record<string, CatalogState>>({});
const loading = ref(true);
const error = ref('');
const showForm = ref(false);
const editingId = ref<string | null>(null);
const saving = ref(false);
const testingId = ref<string | null>(null);
const openCatalogId = ref<string | null>(null);
const modelToast = ref<{ message: string; tone: 'ok' | 'error' } | null>(null);
let modelToastTimer: number | null = null;
const autoRefreshed = new Set<string>();
const activePurpose = ref<ModelPurpose>('chat');
const formCatalog = reactive<CatalogState>({ models: [], message: '', loading: false });
const speechSettings = reactive({ language: 'zh' as SpeechLanguage, maxDurationSeconds: 60 as SpeechMaxDuration });
const speechNotice = ref('');

const form = reactive({
  providerId: '',
  name: '',
  purpose: 'chat' as ModelPurpose,
  baseUrl: '',
  modelName: '',
  apiType: 'openai',
  apiKey: '',
  temperature: null as number | null,
  maxTokens: null as number | null,
  timeout: null as number | null,
  isEnabled: true,
  isDefault: false,
});

const isEdit = computed(() => Boolean(editingId.value));
const presetList = computed(() => (form.purpose === 'speech' ? SPEECH_PROVIDER_PRESETS : PROVIDER_PRESETS));
const visibleModels = computed(() => models.value.filter((model) => model.purpose === activePurpose.value));
const selectedProvider = computed(() => findProvider(form.providerId, presetList.value));
const formModelOptions = computed(() => {
  const options = formCatalog.models.map((id) => ({ id, label: id }));
  if (form.modelName && !options.some((item) => item.id === form.modelName)) {
    options.unshift({ id: form.modelName, label: form.modelName });
  }
  return options;
});
const canRefreshFormCatalog = computed(() => {
  if (formCatalog.loading || !form.baseUrl.trim()) return false;
  return Boolean(form.apiKey.trim()) || Boolean(editingId.value);
});
const needsManualEndpoint = computed(() => form.providerId === 'custom' || !selectedProvider.value?.baseUrl);
const activePurposeLabel = computed(() => (activePurpose.value === 'speech' ? '语音识别模型' : '对话模型'));
const usableCount = computed(() => visibleModels.value.filter((model) => model.isEnabled === 1 && hasKey.value[model.id]).length);
const defaultSpeechModel = computed(() => {
  const enabled = models.value.filter((model) => model.purpose === 'speech' && model.isEnabled === 1);
  return enabled.find((model) => model.isDefault === 1) ?? enabled[0] ?? null;
});
const speechCapabilityNote = computed(() => {
  const model = defaultSpeechModel.value;
  if (!model) return '';
  const preset = providerForModelRecord(model, SPEECH_PROVIDER_PRESETS);
  if (!preset?.speech) return '';
  const notes: string[] = [];
  if (preset.speech.maxAudioSeconds < speechSettings.maxDurationSeconds) {
    notes.push(`当前默认模型单段最长 ${preset.speech.maxAudioSeconds} 秒，实际录音会按该上限执行。`);
  }
  if (!preset.speech.supportsLanguage) notes.push('当前默认模型自动识别语言，不会向接口传递语言选项。');
  return notes.join(' ');
});
const purposeHint = computed(() => {
  if (loading.value) return '正在读取模型配置…';
  if (activePurpose.value === 'chat') {
    return usableCount.value > 0
      ? `有 ${usableCount.value} 个已启用且保存密钥的对话模型，供备忘录智能体理解文字并整理参数。`
      : '对话模型未就绪：AI 对话和语音转写后的备忘录整理不可用；仍可手动添加备忘录和便签。';
  }
  return usableCount.value > 0
    ? `有 ${usableCount.value} 个已启用且保存密钥的语音识别模型，只负责把录音转成文字。`
    : '语音识别模型未就绪：语音输入不可用；仍可使用键盘输入和手动添加备忘录。';
});

function providerFor(model: AiModel) {
  return providerForModelRecord(model, model.purpose === 'speech' ? SPEECH_PROVIDER_PRESETS : PROVIDER_PRESETS);
}

function autoRefreshCatalogs() {
  for (const model of models.value) {
    if (model.purpose !== 'chat' || model.isEnabled !== 1 || !hasKey.value[model.id] || autoRefreshed.has(model.id)) continue;
    autoRefreshed.add(model.id);
    void refreshModels(model, false);
  }
}

async function load() {
  loading.value = true;
  try {
    const [loadedModels, savedSpeechSettings] = await Promise.all([
      service().list(),
      getServiceRegistry().speechInput.getSettings(),
    ]);
    models.value = loadedModels;
    openCatalogId.value = null;
    Object.assign(speechSettings, savedSpeechSettings);
    const keys: Record<string, boolean> = {};
    const nextCatalogs: Record<string, CatalogState> = { ...catalogs.value };
    for (const model of models.value) {
      keys[model.id] = await service().hasApiKey(model.id);
      if (!nextCatalogs[model.id]) {
        nextCatalogs[model.id] = { models: [], message: '', loading: false };
      }
    }
    hasKey.value = keys;
    catalogs.value = nextCatalogs;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载模型失败。';
  } finally {
    loading.value = false;
    autoRefreshCatalogs();
  }
}

function resetForm(purpose: ModelPurpose = activePurpose.value) {
  Object.assign(form, { providerId: '', name: '', purpose, baseUrl: '', modelName: '', apiType: 'openai', apiKey: '', temperature: null, maxTokens: null, timeout: null, isEnabled: true, isDefault: false });
  Object.assign(formCatalog, { models: [], message: '', loading: false });
}

function openCreate() {
  closeCatalogMenu();
  editingId.value = null;
  resetForm();
  showForm.value = true;
}

function openEdit(model: AiModel) {
  closeCatalogMenu();
  editingId.value = model.id;
  Object.assign(formCatalog, { models: [], message: '', loading: false });
  const provider = providerFor(model);
  Object.assign(form, {
    providerId: provider?.id ?? 'custom', name: model.name, purpose: model.purpose, baseUrl: model.baseUrl, modelName: model.modelName, apiType: model.apiType, apiKey: '',
    temperature: model.temperature, maxTokens: model.maxTokens, timeout: model.timeout, isEnabled: model.isEnabled === 1, isDefault: model.isDefault === 1,
  });
  showForm.value = true;
}

function selectProvider(id: string) {
  form.providerId = id;
  form.apiKey = '';
  error.value = '';
  const provider = findProvider(id, presetList.value);
  if (!provider) {
    Object.assign(form, { name: '', baseUrl: '', apiType: 'openai', modelName: '', temperature: null, maxTokens: null, timeout: null });
    Object.assign(formCatalog, { models: [], message: '', loading: false });
    return;
  }
  const first = provider.models[0];
  form.name = provider.name;
  form.baseUrl = provider.baseUrl;
  form.apiType = provider.apiType;
  form.modelName = '';
  form.temperature = first?.temperature ?? null;
  form.maxTokens = first?.maxTokens ?? null;
  form.timeout = first?.timeout ?? null;
  Object.assign(formCatalog, { models: [], message: '', loading: false });
}

function switchPurpose(purpose: ModelPurpose) {
  if (activePurpose.value === purpose) return;
  closeCatalogMenu();
  clearModelToast();
  activePurpose.value = purpose;
  error.value = '';
  speechNotice.value = '';
}

async function saveSpeechSettings() {
  speechNotice.value = '';
  try {
    const saved = await getServiceRegistry().speechInput.saveSettings({ ...speechSettings });
    Object.assign(speechSettings, saved);
    speechNotice.value = '语音输入设置已保存。';
  } catch (cause) {
    speechNotice.value = cause instanceof Error ? cause.message : '保存语音输入设置失败。';
  }
}

async function save() {
  error.value = '';
  if (!form.providerId) { error.value = '请先选择模型厂商。'; return; }
  if (!form.modelName.trim()) { error.value = '请刷新并选择厂商当前可用的具体模型。'; return; }
  saving.value = true;
  try {
    const payload = { ...form, apiKey: form.apiKey || undefined, purpose: editingId.value ? undefined : form.purpose };
    if (editingId.value) await service().update(editingId.value, payload);
    else await service().create(payload);
    showForm.value = false;
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存失败。';
  } finally { saving.value = false; }
}

function showModelToast(message: string, tone: 'ok' | 'error' = 'ok') {
  modelToast.value = { message, tone };
  if (modelToastTimer !== null) window.clearTimeout(modelToastTimer);
  modelToastTimer = window.setTimeout(() => {
    modelToast.value = null;
    modelToastTimer = null;
  }, 2600);
}

function clearModelToast() {
  if (modelToastTimer !== null) window.clearTimeout(modelToastTimer);
  modelToastTimer = null;
  modelToast.value = null;
}

function catalogOptions(model: AiModel): string[] {
  return [...new Set([model.modelName, ...(catalogs.value[model.id]?.models ?? [])].filter(Boolean))];
}

function closeCatalogMenu() {
  openCatalogId.value = null;
}

function toggleCatalogMenu(model: AiModel) {
  openCatalogId.value = openCatalogId.value === model.id ? null : model.id;
}

function onModelCardClickCapture(event: MouseEvent, model: AiModel) {
  if (openCatalogId.value !== model.id) return;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest('.model-select-menu, .model-select-trigger')) return;
  event.preventDefault();
  event.stopPropagation();
  closeCatalogMenu();
}

async function refreshModels(model: AiModel, notify = true) {
  closeCatalogMenu();
  catalogs.value[model.id] = { ...(catalogs.value[model.id] ?? { models: [], message: '' }), loading: true, message: '正在更新模型列表…' };
  try {
    const result = await service().fetchAvailableModels(model.id);
    catalogs.value[model.id] = { models: result.models, message: result.message, loading: false };
    if (notify) showModelToast(result.source === 'remote' ? `已刷新 ${result.models.length} 个可用模型` : result.message, result.source === 'remote' ? 'ok' : 'error');
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '刷新模型列表失败。';
    catalogs.value[model.id] = { models: [], message, loading: false };
    if (notify) showModelToast(message, 'error');
  }
}

async function refreshFormModels() {
  if (formCatalog.loading) return;
  Object.assign(formCatalog, { loading: true, message: '正在向厂商刷新当前可用模型…' });
  try {
    const result = await service().fetchAvailableModelsForDraft({ id: editingId.value, baseUrl: form.baseUrl, apiKey: form.apiKey });
    formCatalog.models = result.models;
    formCatalog.message = result.message;
    if (result.models.length && form.modelName && !result.models.includes(form.modelName)) form.modelName = '';
  } catch (cause) {
    formCatalog.models = [];
    formCatalog.message = cause instanceof Error ? cause.message : '刷新模型列表失败。';
  } finally {
    formCatalog.loading = false;
  }
}

async function changeModelName(model: AiModel, value: string) {
  closeCatalogMenu();
  if (value === model.modelName) return;
  try {
    await service().update(model.id, { modelName: value });
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '切换模型失败。'; }
}

async function setDefault(id: string) {
  try { await service().setDefault(id); await load(); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '设置默认失败。'; }
}

async function toggleEnabled(model: AiModel) {
  try { await service().setEnabled(model.id, model.isEnabled !== 1); await load(); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '切换状态失败。'; }
}

async function removeModel(model: AiModel) {
  const message = model.purpose === 'speech'
    ? `删除「${model.name}」？对应的语音识别 API Key 会被清除；如无其他启用语音模型，语音输入将暂不可用。`
    : `删除「${model.name}」？关联智能体会切回默认模型，API Key 也会被清除。`;
  if (!(await ui.confirm({ title: '删除模型', message, confirmText: '删除', danger: true }))) return;
  try { await service().remove(model.id); await load(); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '删除失败。'; }
}

async function test(model: AiModel) {
  testingId.value = model.id;
  try {
    const result = await service().testConnection(model.id);
    showModelToast(`${result.message} · ${result.latencyMs}ms`, result.ok ? 'ok' : 'error');
  } catch (cause) {
    showModelToast(cause instanceof Error ? cause.message : '连接测试失败。', 'error');
  } finally { testingId.value = null; }
}

let disposeBack: (() => void) | null = null;
onMounted(() => {
  disposeBack = setBackHandler(() => {
    if (openCatalogId.value) { closeCatalogMenu(); return true; }
    if (showForm.value) { showForm.value = false; return true; }
    return false;
  });
  void load();
});
onBeforeUnmount(() => {
  disposeBack?.();
  if (modelToastTimer !== null) window.clearTimeout(modelToastTimer);
});
</script>

<template>
  <section class="model-manager">
    <div class="section-heading">
      <div class="heading-line"><h2>模型配置</h2><SettingInfo text="对话模型负责理解文字并整理参数；语音识别模型只负责把录音转成文字。两类模型分别保存默认项和 API Key。" /></div>
      <button type="button" class="button button-primary small" @click="openCreate">＋ 添加模型</button>
    </div>

    <div class="model-purpose-tabs" role="tablist" aria-label="模型用途">
      <button type="button" role="tab" :aria-selected="activePurpose === 'chat'" :class="{ active: activePurpose === 'chat' }" @click="switchPurpose('chat')">
        <strong>对话模型</strong><span>必配 · AI 对话与整理</span>
      </button>
      <button type="button" role="tab" :aria-selected="activePurpose === 'speech'" :class="{ active: activePurpose === 'speech' }" @click="switchPurpose('speech')">
        <strong>语音识别模型</strong><span>语音输入必配</span>
      </button>
    </div>
    <div class="purpose-status" :class="{ ready: usableCount > 0 && !loading, loading }" role="status">{{ purposeHint }}</div>

    <div v-if="error" class="notice error">{{ error }}</div>
    <div v-if="loading" class="empty-card">正在加载模型…</div>
    <div v-else-if="visibleModels.length === 0" class="empty-card">还没有{{ activePurposeLabel }}。点击“添加模型”，选择厂商并填入 API Key。</div>

    <div v-else class="model-list">
      <article v-for="model in visibleModels" :key="model.id" class="model-row" :class="{ disabled: model.isEnabled !== 1, 'is-default': model.isDefault === 1, 'menu-open': openCatalogId === model.id }" @click.capture="onModelCardClickCapture($event, model)">
        <header class="model-card-head">
          <span class="model-brand-wrap">
            <ModelBrandIcon :icon-id="providerFor(model)?.iconId" :label="providerFor(model)?.name ?? model.name" :size="38" />
          </span>
          <div class="model-identity">
            <div class="model-title">
              <strong>{{ model.name }}</strong>
              <span v-if="model.isDefault === 1" class="tag default"><i aria-hidden="true"></i>默认</span>
              <span v-if="model.isEnabled !== 1" class="tag muted">已停用</span>
            </div>
            <span class="key-state" :class="{ missing: !hasKey[model.id] }"><i aria-hidden="true"></i>{{ hasKey[model.id] ? 'API Key 已安全保存' : '未配置 API Key' }}</span>
          </div>
        </header>

        <div class="model-picker-row">
          <div class="model-select-control">
            <button type="button" class="model-select-trigger" :class="{ open: openCatalogId === model.id }" :aria-expanded="openCatalogId === model.id" aria-haspopup="listbox" :aria-label="`切换具体模型，当前：${model.modelName}`" @click.stop="toggleCatalogMenu(model)">
              <span>{{ model.modelName }}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
            </button>
            <Teleport to="body"><div v-if="openCatalogId === model.id" class="model-select-dismiss" aria-hidden="true" @click.stop="closeCatalogMenu"></div></Teleport>
            <Transition name="model-menu-pop">
              <div v-if="openCatalogId === model.id" class="model-select-menu" role="listbox" aria-label="可用模型" @click.stop>
                <button v-for="name in catalogOptions(model)" :key="name" type="button" class="model-select-option" :class="{ active: name === model.modelName }" role="option" :aria-selected="name === model.modelName" @click.stop.prevent="changeModelName(model, name)">
                  <span>{{ name }}</span>
                  <svg v-if="name === model.modelName" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7" /></svg>
                </button>
                <p v-if="catalogOptions(model).length === 1" class="model-select-empty">点击右侧刷新获取更多模型</p>
              </div>
            </Transition>
          </div>
          <button type="button" class="refresh-button" :disabled="catalogs[model.id]?.loading" :aria-label="catalogs[model.id]?.loading ? '正在刷新可用模型' : '刷新可用模型'" :title="catalogs[model.id]?.loading ? '正在刷新可用模型' : '刷新可用模型'" @click.stop="refreshModels(model)">
            <svg :class="{ spinning: catalogs[model.id]?.loading }" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 8a7.5 7.5 0 1 0 .4 7M19 4v4h-4" /></svg>
          </button>
        </div>

        <footer class="model-actions">
          <button v-if="model.purpose === 'chat'" type="button" class="text-action test" :disabled="testingId === model.id" @click="test(model)">{{ testingId === model.id ? '测试中…' : '测试' }}</button>
          <button v-if="model.isDefault !== 1" type="button" class="text-action set-default" @click="setDefault(model.id)">设默认</button>
          <button type="button" class="text-action toggle" @click="toggleEnabled(model)">{{ model.isEnabled === 1 ? '停用' : '启用' }}</button>
          <button type="button" class="text-action edit" @click="openEdit(model)">编辑</button>
          <button type="button" class="text-action danger" @click="removeModel(model)">删除</button>
        </footer>
      </article>
    </div>

    <Teleport to="body">
      <Transition name="model-toast">
        <div v-if="modelToast" class="model-toast" :class="modelToast.tone" role="status" aria-live="polite">{{ modelToast.message }}</div>
      </Transition>
    </Teleport>

    <section v-if="activePurpose === 'speech' && !loading" class="speech-input-settings">
      <div>
        <div class="speech-title-line"><h3>语音输入</h3><SettingInfo text="录音只作为临时音频发送给语音识别模型；识别出的文字会作为普通对话消息保存。音频不写入历史、备份或日志。" /></div>
      </div>
      <div class="speech-setting-row">
        <label>
          <span>单次最长录音</span>
          <select v-model.number="speechSettings.maxDurationSeconds" aria-label="单次最长录音" @change="saveSpeechSettings">
            <option :value="30">30 秒</option>
            <option :value="60">60 秒</option>
            <option :value="120">120 秒</option>
          </select>
        </label>
        <label>
          <span>识别语言</span>
          <select v-model="speechSettings.language" aria-label="识别语言" @change="saveSpeechSettings">
            <option value="zh">中文</option>
            <option value="en">英文</option>
            <option value="auto">自动识别</option>
          </select>
        </label>
      </div>
      <p v-if="speechCapabilityNote" class="speech-cap-note">{{ speechCapabilityNote }}</p>
      <p v-if="speechNotice" class="speech-setting-notice">{{ speechNotice }}</p>
    </section>

    <div v-if="showForm" class="modal-mask" @click.self="showForm = false">
      <form class="modal-card model-form-card" @submit.prevent="save">
        <h3>{{ isEdit ? '编辑' : '添加' }}{{ form.purpose === 'speech' ? '语音识别模型' : '对话模型' }}</h3>
        <div class="modal-field">
          <span class="modal-label-line">模型厂商 / 品牌图标<SettingInfo text="厂商模板只提供品牌、协议与默认接口地址；具体模型需要填写 API Key 后从当前厂商刷新获取。" /></span>
          <div class="provider-picker" role="radiogroup" aria-label="模型厂商与品牌图标">
            <button v-for="provider in presetList" :key="provider.id" type="button" class="provider-option" :class="{ active: form.providerId === provider.id }" :aria-checked="form.providerId === provider.id" role="radio" @click="selectProvider(provider.id)">
              <ModelBrandIcon :icon-id="provider.iconId" :label="provider.name" :size="26" />
              <span>{{ provider.name }}</span>
            </button>
            <button type="button" class="provider-option" :class="{ active: form.providerId === 'custom' }" :aria-checked="form.providerId === 'custom'" role="radio" @click="selectProvider('custom')">
              <ModelBrandIcon label="自" :size="26" />
              <span>自定义兼容接口</span>
            </button>
          </div>
        </div>
        <div v-if="selectedProvider" class="provider-desc-line"><code>{{ selectedProvider.baseUrl || '自定义接口地址' }}</code><SettingInfo :text="selectedProvider.description" /></div>
        <label class="modal-field">
          <span>API Key</span>
          <input v-model="form.apiKey" type="password" :placeholder="isEdit ? '留空则保留已保存的密钥' : '只需填入 API Key'" />
        </label>
        <details class="advanced-box" :open="needsManualEndpoint">
          <summary>{{ form.purpose === 'speech' ? '高级设置（接口地址、名称与超时）' : '高级设置（接口地址、名称与生成参数）' }}</summary>
          <label v-if="form.providerId === 'custom'" class="modal-field"><span>显示名称</span><input v-model="form.name" type="text" /></label>
          <label class="modal-field"><span>接口地址 Base URL</span><input v-model="form.baseUrl" type="url" placeholder="https://example.com/v1" /></label>
          <label v-if="form.providerId === 'custom'" class="modal-field"><span>API 类型</span><input v-model="form.apiType" type="text" /></label>
          <div v-if="form.purpose === 'chat'" class="vertical-fields">
            <label class="modal-field"><span>Temperature</span><input v-model.number="form.temperature" type="number" min="0" max="2" step="0.1" /></label>
            <label class="modal-field"><span>Max Tokens</span><input v-model.number="form.maxTokens" type="number" min="1" /></label>
            <label class="modal-field"><span>超时(ms)</span><input v-model.number="form.timeout" type="number" min="1000" /></label>
          </div>
          <label v-if="form.purpose === 'speech'" class="modal-field"><span>超时(ms)</span><input v-model.number="form.timeout" type="number" min="15000" /></label>
        </details>
        <div class="modal-field model-catalog-field">
          <div class="model-field-head">
            <span class="modal-label-line">具体模型<SettingInfo :text="isEdit ? '点击刷新可重新获取厂商当前可用模型。' : '先填写 API Key，再刷新厂商当前可用模型；应用不再显示内置预置模型。'" /></span>
            <button type="button" class="form-refresh-button" :disabled="!canRefreshFormCatalog" @click="refreshFormModels">{{ formCatalog.loading ? '刷新中…' : '刷新可用模型' }}</button>
          </div>
          <select v-if="formModelOptions.length" v-model="form.modelName">
            <option value="" disabled>请选择厂商当前可用的模型</option>
            <option v-for="choice in formModelOptions" :key="choice.id" :value="choice.id">{{ choice.label }}</option>
          </select>
          <input v-else v-model="form.modelName" type="text" :placeholder="form.purpose === 'speech' ? '填写 Key 后刷新，或手动填写语音模型 ID' : selectedProvider?.id === 'doubao' ? '填写 Key 后刷新，或手动填写方舟接入点 ID' : '填写 Key 后刷新，或手动填写模型 ID'" />
          <p v-if="formCatalog.message" class="form-catalog-message">{{ formCatalog.message }}</p>
        </div>
        <div v-if="error" class="notice error">{{ error }}</div>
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
.heading-line, .speech-title-line, .modal-label-line, .provider-desc-line { display: flex; align-items: center; gap: 6px; }
.section-heading h2 { margin: 0 0 3px; color: var(--color-ink); font-size: calc(18px * var(--font-scale-heading)); }
.section-heading p { margin: 0; color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); }
.button { border: 1px solid transparent; border-radius: 14px; padding: 10px 16px; font-weight: 650; cursor: pointer; }
.button.small { padding: 7px 11px; font-size: calc(12px * var(--font-scale-control)); }
.button:disabled { opacity: .6; cursor: not-allowed; }
.button-primary { background: var(--accent); color: #fff; box-shadow: 0 8px 20px rgba(79, 110, 247, .24); }
.button-secondary { border: 1px solid var(--glass-border); background: var(--control-bg); color: var(--color-ink); }
.notice { margin-bottom: 10px; padding: 8px 10px; border-radius: 8px; font-size: calc(12px * var(--font-scale-control)); }
.notice.error { background: #fff3f2; color: #b42318; }
.empty-card { padding: 24px 16px; border: 1px dashed var(--color-line); border-radius: 12px; color: var(--color-muted); text-align: center; font-size: calc(13px * var(--font-scale-control)); }
.model-list { display: flex; flex-direction: column; gap: 12px; }
.model-row { position: relative; display: flex; flex-direction: column; gap: 10px; padding: 14px !important; border: 1px solid rgba(255, 255, 255, .78) !important; border-radius: 22px !important; background: linear-gradient(145deg, rgba(248, 251, 255, .93) 0%, rgba(243, 246, 255, .86) 52%, rgba(237, 249, 247, .91) 100%) !important; box-shadow: 0 10px 26px rgba(38, 52, 96, .1) !important; backdrop-filter: blur(22px) saturate(145%) !important; -webkit-backdrop-filter: blur(22px) saturate(145%) !important; transition: transform .18s ease, border-color .18s ease, box-shadow .18s ease, opacity .18s ease; }
.model-row.menu-open { z-index: 46; }
.model-row::before { position: absolute; top: 18px; bottom: 18px; left: 0; width: 3px; border-radius: 0 4px 4px 0; background: linear-gradient(180deg, #4f8cff, #7568df 55%, #3bbfa6); content: ""; opacity: .76; }
.model-row.is-default { border-color: rgba(79, 140, 255, .32) !important; box-shadow: 0 14px 34px rgba(79, 140, 255, .14) !important; }
.model-row.disabled { opacity: .66; }
.model-card-head, .model-picker-row, .model-actions { position: relative; z-index: 1; }
.model-row.menu-open .model-picker-row { z-index: 3; }
.model-card-head { display: flex; align-items: center; gap: 11px; }
.model-brand-wrap { display: grid; flex: 0 0 auto; place-items: center; width: 42px; height: 42px; border: 1px solid rgba(255, 255, 255, .9); border-radius: 14px; background: linear-gradient(145deg, rgba(255, 255, 255, .82), rgba(239, 244, 255, .64)); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .85), 0 6px 14px rgba(48, 72, 126, .1); }
.model-identity { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 4px; }
.model-title { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.model-title strong { overflow: hidden; color: var(--color-ink); font-size: calc(15.5px * var(--font-scale-body)); font-weight: 750; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
.tag { display: inline-flex; align-items: center; gap: 4px; min-height: 19px; padding: 0 7px; border-radius: 999px; background: rgba(79, 140, 255, .14); color: var(--accent); font-size: calc(9.5px * var(--font-scale-caption)); font-weight: 700; line-height: 1; }
.tag.default { border: 1px solid rgba(79, 140, 255, .22); background: linear-gradient(135deg, rgba(79, 140, 255, .18), rgba(112, 102, 218, .14)); color: #426fd1; box-shadow: 0 3px 8px rgba(79, 140, 255, .1); }
.tag.default i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 2px rgba(79, 140, 255, .12); }
.tag.muted { background: rgba(148, 163, 184, .18); color: var(--color-muted); }
.key-state { display: inline-flex; align-items: center; gap: 5px; width: fit-content; color: #16866f; font-size: calc(10px * var(--font-scale-caption)); font-weight: 600; line-height: 1.2; }
.key-state i { width: 6px; height: 6px; border-radius: 50%; background: #18a384; box-shadow: 0 0 0 2px rgba(24, 163, 132, .12); }
.key-state.missing { color: #a16207; }
.key-state.missing i { background: #d99a1b; box-shadow: 0 0 0 2px rgba(217, 154, 27, .13); }
.model-picker-row { display: grid; grid-template-columns: minmax(0, 1fr) 40px; align-items: center; gap: 8px; }
.model-select-control { position: relative; min-width: 0; }
.model-select-trigger { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 40px; height: auto; min-width: 0; padding: 0 11px 0 12px; border: 1px solid rgba(79, 110, 247, .2); border-radius: 13px; outline: 0; background: rgba(255, 255, 255, .58); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .65); color: var(--color-ink); font: inherit; font-size: calc(12px * var(--font-scale-control)); font-weight: 650; text-align: left; cursor: pointer; transition: border-color .16s ease, box-shadow .16s ease, background .16s ease; }
.model-select-trigger span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.model-select-trigger > svg { flex: none; width: 14px; height: 14px; fill: none; stroke: #65739a; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform .16s ease; }
.model-select-trigger.open, .model-select-trigger:focus-visible { border-color: rgba(79, 140, 255, .55); background: rgba(255, 255, 255, .78); box-shadow: 0 0 0 3px rgba(79, 140, 255, .1); }
.model-select-trigger.open > svg { transform: rotate(180deg); }
.model-select-dismiss { position: fixed; inset: 0; z-index: 44; background: transparent; touch-action: none; }
.model-select-menu { position: absolute; top: calc(100% + 6px); right: 0; left: 0; z-index: 47; display: flex; flex-direction: column; gap: 2px; max-height: 218px; padding: 5px; overflow-y: auto; overscroll-behavior: contain; border: 1px solid rgba(255, 255, 255, .76); border-radius: 14px; background-color: #eef4ff; background-image: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 52%, #eaf8f7 100%); box-shadow: 0 16px 36px rgba(30, 45, 82, .24); }
.model-select-option { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 35px; padding: 6px 9px; border: 1px solid transparent; border-radius: 10px; background: transparent; color: var(--color-ink); font: inherit; font-size: calc(11.5px * var(--font-scale-control)); font-weight: 600; text-align: left; cursor: pointer; transition: background .14s ease, color .14s ease, transform .14s ease; }
.model-select-option span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.model-select-option:active { transform: scale(.985); }
.model-select-option.active { border-color: rgba(109, 91, 208, .24); background: rgba(109, 91, 208, .12); color: #6554bf; font-weight: 750; }
.model-select-option svg { flex: none; width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.model-select-empty { margin: 2px 5px 5px; color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); line-height: 1.45; text-align: center; }
.model-menu-pop-enter-active, .model-menu-pop-leave-active { transition: opacity .13s ease, transform .15s ease; transform-origin: top center; }
.model-menu-pop-enter-from, .model-menu-pop-leave-to { opacity: 0; transform: translateY(-4px) scale(.98); }
.refresh-button { display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; padding: 0; border: 1px solid rgba(79, 110, 247, .25); border-radius: 13px; background: linear-gradient(135deg, rgba(79, 140, 255, .13), rgba(100, 112, 220, .1)); color: #3d6ecb; cursor: pointer; transition: transform .15s ease, background .15s ease, opacity .15s ease; }
.refresh-button svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.refresh-button svg.spinning { animation: modelRefreshSpin .85s linear infinite; }
.refresh-button:active:not(:disabled) { transform: scale(.95); }
.refresh-button:disabled { opacity: .55; cursor: wait; }
.model-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 6px; padding-top: 8px; border-top: 1px solid var(--separator); }
.text-action { display: inline-flex; align-items: center; justify-content: center; min-height: 29px; padding: 0 10px; border: 1px solid var(--glass-border); border-radius: 999px; background: var(--control-bg); color: var(--color-muted); font: inherit; font-size: calc(11px * var(--font-scale-caption)); font-weight: 650; line-height: 1; cursor: pointer; transition: transform .15s ease, background .15s ease, color .15s ease, opacity .15s ease; }
.text-action:active:not(:disabled) { transform: scale(.94); }
.text-action:disabled { opacity: .48; cursor: wait; }
.text-action.test { border-color: rgba(16, 155, 128, .24); background: rgba(16, 155, 128, .11); color: #0f8f79; }
.text-action.set-default { border-color: rgba(79, 140, 255, .24); background: rgba(79, 140, 255, .11); color: #4475d4; }
.text-action.edit { color: var(--color-ink); }
.text-action.danger { border-color: rgba(224, 98, 107, .2); background: var(--danger-surface); color: var(--danger-ink); }
[data-theme="dark"] .model-row { border-color: rgba(255, 255, 255, .12) !important; background: linear-gradient(145deg, rgba(18, 28, 48, .94) 0%, rgba(22, 31, 52, .9) 52%, rgba(17, 38, 39, .93) 100%) !important; box-shadow: 0 14px 34px rgba(0, 0, 0, .28) !important; }
[data-theme="dark"] .model-row.is-default { border-color: rgba(127, 166, 255, .3) !important; }
[data-theme="dark"] .model-brand-wrap { border-color: rgba(255, 255, 255, .1); background: linear-gradient(145deg, rgba(255, 255, 255, .09), rgba(92, 108, 160, .12)); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .1), 0 6px 14px rgba(0, 0, 0, .2); }
[data-theme="dark"] .tag.default { color: #a9c4ff; }
[data-theme="dark"] .key-state { color: #6fd8c4; }
[data-theme="dark"] .key-state.missing { color: #f0b66c; }
[data-theme="dark"] .model-select-trigger { border-color: rgba(127, 166, 255, .17); background: rgba(255, 255, 255, .07); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .06); }
[data-theme="dark"] .model-select-trigger.open, [data-theme="dark"] .model-select-trigger:focus-visible { background: rgba(255, 255, 255, .1); }
[data-theme="dark"] .model-select-trigger > svg { stroke: #a8b6d2; }
[data-theme="dark"] .model-select-menu { border-color: rgba(255, 255, 255, .14); background-color: #0f172a; background-image: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%); box-shadow: 0 16px 36px rgba(0, 0, 0, .46); }
[data-theme="dark"] .model-select-option { color: #edf2f7; }
[data-theme="dark"] .model-select-option.active { border-color: rgba(185, 173, 255, .25); background: rgba(109, 91, 208, .2); color: #c8beff; }
[data-theme="dark"] .refresh-button { border-color: rgba(127, 166, 255, .24); background: linear-gradient(135deg, rgba(79, 140, 255, .18), rgba(100, 112, 220, .14)); color: #a9c8ff; }
[data-theme="dark"] .text-action.test { color: #6fd8c4; }
[data-theme="dark"] .text-action.set-default { color: #a9c8ff; }
.model-toast { position: fixed; top: calc(var(--safe-top) + 72px); left: 50%; z-index: 82; width: max-content; max-width: calc(100vw - 32px); padding: 9px 15px; border: 1px solid rgba(255, 255, 255, .82); border-radius: 999px; background: linear-gradient(145deg, rgba(238, 244, 255, .985), rgba(246, 242, 255, .985) 52%, rgba(234, 248, 247, .985)); box-shadow: 0 12px 30px rgba(38, 52, 96, .22); color: #16866f; font-size: calc(12px * var(--font-scale-control)); font-weight: 650; line-height: 1.45; text-align: center; pointer-events: none; transform: translateX(-50%); }
.model-toast.error { color: #b42318; }
[data-theme="dark"] .model-toast { border-color: rgba(255, 255, 255, .14); background: linear-gradient(145deg, rgba(15, 23, 42, .985), rgba(21, 28, 50, .985) 52%, rgba(17, 33, 36, .985)); box-shadow: 0 12px 30px rgba(0, 0, 0, .42); color: #7de4cf; }
[data-theme="dark"] .model-toast.error { color: #ffb4b9; }
.model-toast-enter-active, .model-toast-leave-active { transition: opacity .18s ease, transform .2s cubic-bezier(.2, .8, .2, 1); }
.model-toast-enter-from, .model-toast-leave-to { opacity: 0; transform: translate(-50%, -8px) scale(.96); }
@keyframes modelRefreshSpin { to { transform: rotate(360deg); } }
.model-purpose-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-bottom: 9px; padding: 4px; border: 1px solid var(--color-line); border-radius: 15px; background: var(--surface-tint); }
.model-purpose-tabs button { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-width: 0; padding: 9px 10px; border: 1px solid transparent; border-radius: 11px; background: transparent; color: var(--color-muted); text-align: left; cursor: pointer; }
.model-purpose-tabs button strong { color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); font-weight: 650; }
.model-purpose-tabs button span { overflow: hidden; max-width: 100%; font-size: calc(9.5px * var(--font-scale-caption)); line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.model-purpose-tabs button.active { border-color: rgba(79, 110, 247, .24); background: rgba(79, 110, 247, .11); color: var(--accent); box-shadow: 0 4px 12px rgba(60, 88, 180, .08); }
.purpose-status { margin-bottom: 12px; padding: 9px 11px; border: 1px solid rgba(220, 38, 38, .2); border-radius: 12px; background: var(--danger-surface); color: var(--danger-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 550; line-height: 1.55; }
.purpose-status.ready { border-color: rgba(16, 185, 129, .22); background: rgba(16, 185, 129, .09); color: #24755f; }
.purpose-status.loading { border-color: var(--color-line); background: var(--surface-tint); color: var(--color-muted); }
[data-theme="dark"] .purpose-status.ready { color: #6ee7b7; }
.speech-input-settings { margin-top: 15px; padding: 14px; border: 1px solid var(--color-line); border-radius: 16px; background: var(--glass-surface, var(--surface-tint)); }
.speech-input-settings h3 { margin: 0 0 4px; color: var(--color-ink); font-size: calc(14px * var(--font-scale-body)); }
.speech-title-line h3 { margin: 0; }
.speech-setting-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; margin-top: 12px; }
.speech-setting-row label { display: flex; flex-direction: column; gap: 5px; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); }
.speech-setting-row select { width: 100%; min-width: 0; padding: 8px 9px; border: 1px solid var(--color-line); border-radius: 10px; background: var(--control-bg, #fff); color: var(--color-ink); font: inherit; font-size: calc(12px * var(--font-scale-control)); }
.speech-cap-note { margin: 10px 0 0 !important; color: var(--color-muted) !important; font-size: calc(10.5px * var(--font-scale-caption)) !important; line-height: 1.55 !important; }
.speech-setting-notice { margin: 7px 0 0 !important; color: var(--accent) !important; font-size: calc(11px * var(--font-scale-caption)) !important; }
.modal-mask { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; padding: 16px; background: rgba(30,41,59,.32); backdrop-filter: blur(8px); }
.modal-card { width: min(100%, 440px); max-height: 90vh; overflow-y: auto; padding: 20px; border-radius: 22px; background: #fff; box-shadow: 0 24px 60px rgba(20,35,70,.25); }
.modal-card h3 { margin: 0 0 15px; color: var(--color-ink); font-size: calc(19px * var(--font-scale-heading)); }
.modal-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 13px; color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); font-weight: 600; }
.modal-field input, .modal-field select { width: 100%; border: 1px solid var(--color-line); border-radius: 10px; padding: 10px 11px; background: #fff; color: var(--color-ink); font: inherit; font-weight: 400; }
.provider-picker { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; max-height: 224px; padding: 2px 3px 4px 0; overflow-y: auto; overscroll-behavior: contain; }
.provider-option { display: flex; align-items: center; gap: 6px; min-width: 0; padding: 7px; border: 1px solid var(--glass-border); border-radius: 13px; background: var(--control-bg); color: var(--color-ink); cursor: pointer; text-align: left; transition: border-color .15s ease, background .15s ease, transform .15s ease; }
.provider-option:active { transform: scale(.97); }
.provider-option.active { border-color: rgba(79, 110, 247, .55); background: rgba(79, 110, 247, .11); box-shadow: 0 0 0 2px rgba(79, 110, 247, .08); }
.provider-option > span:last-child { flex: 1; min-width: 0; overflow: hidden; font-size: calc(11.5px * var(--font-scale-control)); font-weight: 550; line-height: 1.25; text-overflow: ellipsis; white-space: nowrap; }
.provider-desc-line { margin: -8px 0 13px; color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); line-height: 1.5; }
.provider-desc-line code { min-width: 0; overflow: hidden; padding: 2px 6px; border-radius: 7px; background: var(--surface-tint); font-size: calc(10px * var(--font-scale-caption)); text-overflow: ellipsis; white-space: nowrap; }
.model-field-head { display: flex; align-items: center; justify-content: space-between; gap: 9px; }
.form-refresh-button { min-height: 30px; padding: 0 10px; border: 1px solid rgba(79, 110, 247, .24); border-radius: 10px; background: rgba(79, 110, 247, .09); color: var(--accent); font: inherit; font-size: calc(11px * var(--font-scale-caption)); font-weight: 650; cursor: pointer; transition: transform .15s ease, opacity .15s ease, background .15s ease; }
.form-refresh-button:active:not(:disabled) { transform: scale(.95); }
.form-refresh-button:disabled { opacity: .42; cursor: not-allowed; }
.form-catalog-message { margin: 0; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); font-weight: 400; line-height: 1.5; }
.advanced-box { margin: 4px 0 14px; padding: 10px 12px; border: 1px solid var(--color-line); border-radius: 12px; }
.advanced-box summary { color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); cursor: pointer; }
.advanced-box[open] summary { margin-bottom: 12px; }
.vertical-fields { display: flex; flex-direction: column; }
.modal-actions { display: flex; justify-content: flex-end; gap: 9px; }
@media (max-width: 420px) { .provider-picker { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 420px) {
  .model-row { padding: 14px !important; }
  .model-actions { justify-content: flex-start; }
}
@media (prefers-reduced-motion: reduce) {
  .model-row, .model-select-trigger, .model-select-trigger > svg, .model-menu-pop-enter-active, .model-menu-pop-leave-active, .refresh-button, .text-action, .model-toast-enter-active, .model-toast-leave-active { transition: none; }
  .refresh-button svg.spinning { animation: none; }
}
</style>
