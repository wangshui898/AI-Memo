<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { PROVIDER_PRESETS, SPEECH_PROVIDER_PRESETS, findProvider, providerForModelRecord } from '@/constants/modelPresets';
import { getServiceRegistry } from '@/services/runtime';
import { setBackHandler } from '@/utils/backHandler';
import { useUiStore } from '@/stores/ui';
import ModelBrandIcon from '@/components/ModelBrandIcon.vue';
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
const testResult = ref<Record<string, string>>({});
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
    void refreshModels(model);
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
  editingId.value = null;
  resetForm();
  showForm.value = true;
}

function openEdit(model: AiModel) {
  editingId.value = model.id;
  Object.assign(formCatalog, { models: [], message: '点击刷新可重新获取厂商当前可用模型。', loading: false });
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

async function refreshModels(model: AiModel) {
  catalogs.value[model.id] = { ...(catalogs.value[model.id] ?? { models: [], message: '' }), loading: true, message: '正在更新模型列表…' };
  const result = await service().fetchAvailableModels(model.id);
  catalogs.value[model.id] = { models: result.models, message: result.message, loading: false };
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

async function changeModelName(model: AiModel, event: Event) {
  const value = (event.target as HTMLSelectElement).value;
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
  testResult.value[model.id] = '测试中…';
  try {
    const result = await service().testConnection(model.id);
    testResult.value[model.id] = `${result.latencyMs}ms · ${result.message}`;
  } finally { testingId.value = null; }
}

let disposeBack: (() => void) | null = null;
onMounted(() => {
  disposeBack = setBackHandler(() => { if (showForm.value) { showForm.value = false; return true; } return false; });
  void load();
});
onBeforeUnmount(() => disposeBack?.());
</script>

<template>
  <section class="model-manager">
    <div class="section-heading">
      <div><h2>模型配置</h2><p>对话模型负责理解与整理，语音识别模型只负责把录音转成文字。</p></div>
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
      <article v-for="model in visibleModels" :key="model.id" class="model-row" :class="{ disabled: model.isEnabled !== 1, 'is-default': model.isDefault === 1 }">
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
          <label class="model-select-field">
            <span>当前模型</span>
            <span class="model-select-control">
              <select class="row-model-select" :value="model.modelName" aria-label="切换具体模型" @change="changeModelName(model, $event)">
                <option v-for="name in [...new Set([model.modelName, ...(catalogs[model.id]?.models ?? [])])]" :key="name" :value="name">{{ name }}</option>
              </select>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
            </span>
          </label>
          <button type="button" class="refresh-button" :disabled="catalogs[model.id]?.loading" @click="refreshModels(model)">
            <svg :class="{ spinning: catalogs[model.id]?.loading }" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 8a7.5 7.5 0 1 0 .4 7M19 4v4h-4" /></svg>
            <span>{{ catalogs[model.id]?.loading ? '刷新中…' : '刷新模型' }}</span>
          </button>
        </div>

        <div class="model-meta">
          <p class="catalog-message" :title="model.baseUrl">{{ catalogs[model.id]?.message || model.baseUrl }}</p>
          <span v-if="testResult[model.id]" class="test-result">{{ testResult[model.id] }}</span>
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

    <section v-if="activePurpose === 'speech' && !loading" class="speech-input-settings">
      <div>
        <h3>语音输入</h3>
        <p>录音只作为临时音频发送给语音识别模型，识别文字会作为普通对话消息保存；音频不会写入历史、备份或日志。</p>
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
          <span>模型厂商 / 品牌图标</span>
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
        <p v-if="selectedProvider" class="provider-desc">{{ selectedProvider.description }}<template v-if="selectedProvider.baseUrl"> · {{ selectedProvider.baseUrl }}</template></p>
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
            <span>具体模型</span>
            <button type="button" class="form-refresh-button" :disabled="!canRefreshFormCatalog" @click="refreshFormModels">{{ formCatalog.loading ? '刷新中…' : '刷新可用模型' }}</button>
          </div>
          <select v-if="formModelOptions.length" v-model="form.modelName">
            <option value="" disabled>请选择厂商当前可用的模型</option>
            <option v-for="choice in formModelOptions" :key="choice.id" :value="choice.id">{{ choice.label }}</option>
          </select>
          <input v-else v-model="form.modelName" type="text" :placeholder="form.purpose === 'speech' ? '填写 Key 后刷新，或手动填写语音模型 ID' : selectedProvider?.id === 'doubao' ? '填写 Key 后刷新，或手动填写方舟接入点 ID' : '填写 Key 后刷新，或手动填写模型 ID'" />
          <p class="form-catalog-message">{{ formCatalog.message || (isEdit ? '点击刷新可重新获取厂商当前可用模型。' : '先填写 API Key，再刷新厂商当前可用模型；应用不再显示内置预置模型。') }}</p>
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
.section-heading h2 { margin: 0 0 3px; color: var(--color-ink); font-size: 18px; }
.section-heading p { margin: 0; color: var(--color-muted); font-size: 12px; }
.button { border: 1px solid transparent; border-radius: 14px; padding: 10px 16px; font-weight: 650; cursor: pointer; }
.button.small { padding: 7px 11px; font-size: 12px; }
.button:disabled { opacity: .6; cursor: not-allowed; }
.button-primary { background: var(--accent); color: #fff; box-shadow: 0 8px 20px rgba(79, 110, 247, .24); }
.button-secondary { border: 1px solid var(--glass-border); background: var(--control-bg); color: var(--color-ink); }
.notice { margin-bottom: 10px; padding: 8px 10px; border-radius: 8px; font-size: 12px; }
.notice.error { background: #fff3f2; color: #b42318; }
.empty-card { padding: 24px 16px; border: 1px dashed var(--color-line); border-radius: 12px; color: var(--color-muted); text-align: center; font-size: 13px; }
.model-list { display: flex; flex-direction: column; gap: 12px; }
.model-row { position: relative; display: flex; flex-direction: column; gap: 12px; padding: 15px !important; overflow: hidden; border: 1px solid rgba(255, 255, 255, .78) !important; border-radius: 22px !important; background: linear-gradient(145deg, rgba(248, 251, 255, .93) 0%, rgba(243, 246, 255, .86) 52%, rgba(237, 249, 247, .91) 100%) !important; box-shadow: 0 12px 30px rgba(38, 52, 96, .11) !important; backdrop-filter: blur(22px) saturate(145%) !important; -webkit-backdrop-filter: blur(22px) saturate(145%) !important; transition: transform .18s ease, border-color .18s ease, box-shadow .18s ease, opacity .18s ease; }
.model-row::before { position: absolute; top: 18px; bottom: 18px; left: 0; width: 3px; border-radius: 0 4px 4px 0; background: linear-gradient(180deg, #4f8cff, #7568df 55%, #3bbfa6); content: ""; opacity: .76; }
.model-row::after { position: absolute; top: -34px; right: -26px; width: 120px; height: 120px; border-radius: 50%; background: radial-gradient(circle, rgba(103, 174, 238, .18), transparent 68%); content: ""; pointer-events: none; }
.model-row.is-default { border-color: rgba(79, 140, 255, .32) !important; box-shadow: 0 14px 34px rgba(79, 140, 255, .14) !important; }
.model-row.disabled { opacity: .66; }
.model-card-head, .model-picker-row, .model-meta, .model-actions { position: relative; z-index: 1; }
.model-card-head { display: flex; align-items: center; gap: 11px; }
.model-brand-wrap { display: grid; flex: 0 0 auto; place-items: center; width: 46px; height: 46px; border: 1px solid rgba(255, 255, 255, .9); border-radius: 15px; background: linear-gradient(145deg, rgba(255, 255, 255, .82), rgba(239, 244, 255, .64)); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .85), 0 6px 14px rgba(48, 72, 126, .1); }
.model-identity { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 4px; }
.model-title { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.model-title strong { overflow: hidden; color: var(--color-ink); font-size: 15.5px; font-weight: 750; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
.tag { display: inline-flex; align-items: center; gap: 4px; min-height: 19px; padding: 0 7px; border-radius: 999px; background: rgba(79, 140, 255, .14); color: var(--accent); font-size: 9.5px; font-weight: 700; line-height: 1; }
.tag.default { border: 1px solid rgba(79, 140, 255, .22); background: linear-gradient(135deg, rgba(79, 140, 255, .18), rgba(112, 102, 218, .14)); color: #426fd1; box-shadow: 0 3px 8px rgba(79, 140, 255, .1); }
.tag.default i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 2px rgba(79, 140, 255, .12); }
.tag.muted { background: rgba(148, 163, 184, .18); color: var(--color-muted); }
.key-state { display: inline-flex; align-items: center; gap: 5px; width: fit-content; color: #16866f; font-size: 10px; font-weight: 600; line-height: 1.2; }
.key-state i { width: 6px; height: 6px; border-radius: 50%; background: #18a384; box-shadow: 0 0 0 2px rgba(24, 163, 132, .12); }
.key-state.missing { color: #a16207; }
.key-state.missing i { background: #d99a1b; box-shadow: 0 0 0 2px rgba(217, 154, 27, .13); }
.model-picker-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 8px; }
.model-select-field { display: flex; min-width: 0; flex-direction: column; gap: 4px; color: var(--color-muted); font-size: 9.5px; font-weight: 650; letter-spacing: .18px; }
.model-select-control { position: relative; display: block; }
.row-model-select { width: 100%; height: 40px; min-width: 0; padding: 0 34px 0 11px; appearance: none; -webkit-appearance: none; border: 1px solid rgba(79, 110, 247, .2); border-radius: 13px; outline: 0; background: rgba(255, 255, 255, .58); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .65); color: var(--color-ink); font: inherit; font-size: 12px; font-weight: 650; text-overflow: ellipsis; cursor: pointer; transition: border-color .16s ease, box-shadow .16s ease, background .16s ease; }
.row-model-select:focus { border-color: rgba(79, 140, 255, .55); background: rgba(255, 255, 255, .78); box-shadow: 0 0 0 3px rgba(79, 140, 255, .1); }
.model-select-control svg { position: absolute; top: 50%; right: 11px; width: 14px; height: 14px; fill: none; stroke: #65739a; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; transform: translateY(-50%); }
.refresh-button { display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 40px; padding: 0 11px; border: 1px solid rgba(79, 110, 247, .25); border-radius: 13px; background: linear-gradient(135deg, rgba(79, 140, 255, .13), rgba(100, 112, 220, .1)); color: #3d6ecb; font: inherit; font-size: 11.5px; font-weight: 700; white-space: nowrap; cursor: pointer; transition: transform .15s ease, background .15s ease, opacity .15s ease; }
.refresh-button svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.refresh-button svg.spinning { animation: modelRefreshSpin .85s linear infinite; }
.refresh-button:active:not(:disabled) { transform: scale(.95); }
.refresh-button:disabled { opacity: .55; cursor: wait; }
.model-meta { display: flex; flex-direction: column; gap: 6px; padding: 9px 10px; border: 1px solid rgba(79, 110, 247, .1); border-radius: 13px; background: rgba(255, 255, 255, .35); }
.catalog-message { overflow: hidden; margin: 0; color: var(--color-muted); font-size: 10px; line-height: 1.45; text-overflow: ellipsis; white-space: nowrap; }
.test-result { width: fit-content; max-width: 100%; padding: 4px 7px; border-radius: 8px; background: rgba(16, 155, 128, .1); color: #177a67; font-size: 10px; font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; }
.model-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 6px; padding-top: 10px; border-top: 1px solid var(--separator); }
.text-action { display: inline-flex; align-items: center; justify-content: center; min-height: 29px; padding: 0 10px; border: 1px solid var(--glass-border); border-radius: 999px; background: var(--control-bg); color: var(--color-muted); font: inherit; font-size: 11px; font-weight: 650; line-height: 1; cursor: pointer; transition: transform .15s ease, background .15s ease, color .15s ease, opacity .15s ease; }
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
[data-theme="dark"] .row-model-select { border-color: rgba(127, 166, 255, .17); background: rgba(255, 255, 255, .07); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .06); }
[data-theme="dark"] .row-model-select:focus { background: rgba(255, 255, 255, .1); }
[data-theme="dark"] .model-select-control svg { stroke: #a8b6d2; }
[data-theme="dark"] .refresh-button { border-color: rgba(127, 166, 255, .24); background: linear-gradient(135deg, rgba(79, 140, 255, .18), rgba(100, 112, 220, .14)); color: #a9c8ff; }
[data-theme="dark"] .model-meta { border-color: rgba(255, 255, 255, .07); background: rgba(255, 255, 255, .04); }
[data-theme="dark"] .test-result { background: rgba(16, 155, 128, .16); color: #7de4cf; }
[data-theme="dark"] .text-action.test { color: #6fd8c4; }
[data-theme="dark"] .text-action.set-default { color: #a9c8ff; }
@keyframes modelRefreshSpin { to { transform: rotate(360deg); } }
.model-purpose-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-bottom: 9px; padding: 4px; border: 1px solid var(--color-line); border-radius: 15px; background: var(--surface-tint); }
.model-purpose-tabs button { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-width: 0; padding: 9px 10px; border: 1px solid transparent; border-radius: 11px; background: transparent; color: var(--color-muted); text-align: left; cursor: pointer; }
.model-purpose-tabs button strong { color: var(--color-ink); font-size: 13px; font-weight: 650; }
.model-purpose-tabs button span { overflow: hidden; max-width: 100%; font-size: 9.5px; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.model-purpose-tabs button.active { border-color: rgba(79, 110, 247, .24); background: rgba(79, 110, 247, .11); color: var(--accent); box-shadow: 0 4px 12px rgba(60, 88, 180, .08); }
.purpose-status { margin-bottom: 12px; padding: 9px 11px; border: 1px solid rgba(220, 38, 38, .2); border-radius: 12px; background: var(--danger-surface); color: var(--danger-ink); font-size: 11.5px; font-weight: 550; line-height: 1.55; }
.purpose-status.ready { border-color: rgba(16, 185, 129, .22); background: rgba(16, 185, 129, .09); color: #24755f; }
.purpose-status.loading { border-color: var(--color-line); background: var(--surface-tint); color: var(--color-muted); }
[data-theme="dark"] .purpose-status.ready { color: #6ee7b7; }
.speech-input-settings { margin-top: 15px; padding: 14px; border: 1px solid var(--color-line); border-radius: 16px; background: var(--glass-surface, var(--surface-tint)); }
.speech-input-settings h3 { margin: 0 0 4px; color: var(--color-ink); font-size: 14px; }
.speech-input-settings > div > p { margin: 0; color: var(--color-muted); font-size: 11px; line-height: 1.6; }
.speech-setting-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; margin-top: 12px; }
.speech-setting-row label { display: flex; flex-direction: column; gap: 5px; color: var(--color-muted); font-size: 10.5px; }
.speech-setting-row select { width: 100%; min-width: 0; padding: 8px 9px; border: 1px solid var(--color-line); border-radius: 10px; background: var(--control-bg, #fff); color: var(--color-ink); font: inherit; font-size: 12px; }
.speech-cap-note { margin: 10px 0 0 !important; color: var(--color-muted) !important; font-size: 10.5px !important; line-height: 1.55 !important; }
.speech-setting-notice { margin: 7px 0 0 !important; color: var(--accent) !important; font-size: 11px !important; }
.modal-mask { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; padding: 16px; background: rgba(30,41,59,.32); backdrop-filter: blur(8px); }
.modal-card { width: min(100%, 440px); max-height: 90vh; overflow-y: auto; padding: 20px; border-radius: 22px; background: #fff; box-shadow: 0 24px 60px rgba(20,35,70,.25); }
.modal-card h3 { margin: 0 0 15px; color: var(--color-ink); font-size: 19px; }
.modal-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 13px; color: var(--color-ink); font-size: 13px; font-weight: 600; }
.modal-field input, .modal-field select { width: 100%; border: 1px solid var(--color-line); border-radius: 10px; padding: 10px 11px; background: #fff; color: var(--color-ink); font: inherit; font-weight: 400; }
.provider-picker { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; max-height: 224px; padding: 2px 3px 4px 0; overflow-y: auto; overscroll-behavior: contain; }
.provider-option { display: flex; align-items: center; gap: 6px; min-width: 0; padding: 7px; border: 1px solid var(--glass-border); border-radius: 13px; background: var(--control-bg); color: var(--color-ink); cursor: pointer; text-align: left; transition: border-color .15s ease, background .15s ease, transform .15s ease; }
.provider-option:active { transform: scale(.97); }
.provider-option.active { border-color: rgba(79, 110, 247, .55); background: rgba(79, 110, 247, .11); box-shadow: 0 0 0 2px rgba(79, 110, 247, .08); }
.provider-option > span:last-child { flex: 1; min-width: 0; overflow: hidden; font-size: 11.5px; font-weight: 550; line-height: 1.25; text-overflow: ellipsis; white-space: nowrap; }
.provider-desc { margin: -8px 0 13px; color: var(--color-muted); font-size: 11px; line-height: 1.5; }
.model-field-head { display: flex; align-items: center; justify-content: space-between; gap: 9px; }
.form-refresh-button { min-height: 30px; padding: 0 10px; border: 1px solid rgba(79, 110, 247, .24); border-radius: 10px; background: rgba(79, 110, 247, .09); color: var(--accent); font: inherit; font-size: 11px; font-weight: 650; cursor: pointer; transition: transform .15s ease, opacity .15s ease, background .15s ease; }
.form-refresh-button:active:not(:disabled) { transform: scale(.95); }
.form-refresh-button:disabled { opacity: .42; cursor: not-allowed; }
.form-catalog-message { margin: 0; color: var(--color-muted); font-size: 10.5px; font-weight: 400; line-height: 1.5; }
.advanced-box { margin: 4px 0 14px; padding: 10px 12px; border: 1px solid var(--color-line); border-radius: 12px; }
.advanced-box summary { color: var(--color-muted); font-size: 12px; cursor: pointer; }
.advanced-box[open] summary { margin-bottom: 12px; }
.vertical-fields { display: flex; flex-direction: column; }
.modal-actions { display: flex; justify-content: flex-end; gap: 9px; }
@media (max-width: 420px) { .provider-picker { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 420px) {
  .model-row { padding: 14px !important; }
  .model-picker-row { grid-template-columns: minmax(0, 1fr); }
  .refresh-button { width: 100%; }
  .model-actions { justify-content: flex-start; }
}
@media (prefers-reduced-motion: reduce) {
  .model-row, .refresh-button, .text-action { transition: none; }
  .refresh-button svg.spinning { animation: none; }
}
</style>
