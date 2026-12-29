<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { DEFAULT_ASSISTANT_PROMPT, SINGLE_ASSISTANT_ID, buildAssistantSystemPrompt } from '@/ai';
import type { EffectivePrompt, RemotePromptCache, RemotePromptConfig, RemotePromptStatus } from '@/services';
import { getServiceRegistry } from '@/services/runtime';
import type { AiAgent, AiModel, AiPrompt } from '@/types/models';
import SettingInfo from '@/components/SettingInfo.vue';

const loading = ref(true);
const saving = ref(false);
const error = ref('');
const notice = ref('');
const agent = ref<AiAgent | null>(null);
const models = ref<AiModel[]>([]);
const prompt = ref<AiPrompt | null>(null);
const categories = ref<string[]>([]);
const editablePrompt = ref(DEFAULT_ASSISTANT_PROMPT);
const advanced = reactive({ modelId: '', temperature: null as number | null, maxTokens: null as number | null, timeout: null as number | null });
const remoteConfig = reactive<RemotePromptConfig>({ enabled: false, url: '', proxyPrefix: '' });
const savedRemoteConfig = ref<RemotePromptConfig>({ enabled: false, url: '', proxyPrefix: '' });
const remoteStatus = ref<RemotePromptStatus>({ lastAttemptAt: null, lastAttemptStatus: 'idle', lastSuccessAt: null, lastVersion: null, lastError: null });
const remoteCache = ref<RemotePromptCache | null>(null);
const effectivePrompt = ref<EffectivePrompt | null>(null);
const remoteSaving = ref(false);
const remoteSyncing = ref(false);
const remoteNotice = ref('');

const finalPrompt = computed(() => buildAssistantSystemPrompt({
  editablePrompt: effectivePrompt.value?.source === 'remote' && effectivePrompt.value.content
    ? effectivePrompt.value.content
    : editablePrompt.value.trim() || DEFAULT_ASSISTANT_PROMPT,
  categories: categories.value,
}));
const remoteDirty = computed(() => remoteConfig.enabled !== savedRemoteConfig.value.enabled
  || remoteConfig.url.trim() !== savedRemoteConfig.value.url
  || remoteConfig.proxyPrefix.trim() !== savedRemoteConfig.value.proxyPrefix);
const remoteActive = computed(() => effectivePrompt.value?.source === 'remote' && Boolean(effectivePrompt.value.content));
const finalPromptSource = computed(() => remoteActive.value
  ? `当前使用远程提示词${remoteCache.value?.version ? `（${remoteCache.value.version}）` : ''}；下面的本地草稿只在关闭远程或首次离线兜底时生效。`
  : '当前使用本地可编辑提示词；远程未启用或尚未成功拉取时，它就是兜底内容。');
const dirty = computed(() => {
  if (!agent.value || !prompt.value) return false;
  const savedPrompt = prompt.value.customPrompt?.trim() || prompt.value.defaultPrompt.trim();
  return editablePrompt.value.trim() !== savedPrompt
    || advanced.modelId !== (agent.value.modelId ?? '')
    || advanced.temperature !== agent.value.temperature
    || advanced.maxTokens !== agent.value.maxTokens
    || advanced.timeout !== agent.value.timeout;
});

function formatRecordTime(timestamp: number | null): string {
  if (!timestamp) return '暂无记录';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(timestamp)).replace(/\//g, '-');
}

async function refreshRemoteState() {
  const services = getServiceRegistry();
  const [config, status, cache, effective] = await Promise.all([
    services.promptRemote.getConfig(),
    services.promptRemote.getStatus(),
    services.promptRemote.getCache(),
    services.prompts.getEffective(SINGLE_ASSISTANT_ID),
  ]);
  Object.assign(remoteConfig, config);
  savedRemoteConfig.value = { ...config };
  remoteStatus.value = status;
  remoteCache.value = cache;
  effectivePrompt.value = effective;
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const services = getServiceRegistry();
    await services.agents.ensureBuiltinAgents();
    const [loadedAgent, loadedModels, loadedPrompt, loadedCategories] = await Promise.all([
      services.agents.findById(SINGLE_ASSISTANT_ID),
      services.models.list('chat'),
      services.prompts.getByAgent(SINGLE_ASSISTANT_ID),
      services.category.listEnabled(),
    ]);
    if (!loadedAgent || !loadedPrompt) throw new Error('智能体设置尚未初始化。');
    agent.value = loadedAgent;
    models.value = loadedModels;
    prompt.value = loadedPrompt;
    categories.value = loadedCategories.map((item) => item.name);
    editablePrompt.value = loadedPrompt.customPrompt?.trim() || loadedPrompt.defaultPrompt.trim();
    Object.assign(advanced, {
      modelId: loadedAgent.modelId ?? '',
      temperature: loadedAgent.temperature,
      maxTokens: loadedAgent.maxTokens,
      timeout: loadedAgent.timeout,
    });
    await refreshRemoteState();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载智能体设置失败。';
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (!agent.value || !prompt.value) return;
  error.value = '';
  notice.value = '';
  const content = editablePrompt.value.trim();
  if (!content) {
    error.value = '智能体提示词不能为空。';
    return;
  }
  saving.value = true;
  try {
    const services = getServiceRegistry();
    const optionalNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
    await services.agents.update(agent.value.id, {
      modelId: advanced.modelId || null,
      temperature: optionalNumber(advanced.temperature),
      maxTokens: optionalNumber(advanced.maxTokens),
      timeout: optionalNumber(advanced.timeout),
      isEnabled: true,
      autoRouteEnabled: false,
      isDefault: true,
    });
    if (content === prompt.value.defaultPrompt.trim()) await services.prompts.restoreDefault(agent.value.id);
    else await services.prompts.saveCustom(agent.value.id, content, '智能体提示词');
    notice.value = remoteActive.value
      ? '本地兜底提示词已保存；当前仍优先使用远程提示词。'
      : '智能体设置已保存，新消息立即生效。';
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存失败。';
  } finally {
    saving.value = false;
  }
}

async function pullRemotePrompt(): Promise<boolean> {
  const result = await getServiceRegistry().promptRemote.syncNow();
  await refreshRemoteState();
  remoteNotice.value = result.ok
    ? `同步完成：${result.status.lastVersion ?? '远程版本'}。`
    : '本次拉取失败，已记录结果并继续使用本地或上次成功版本。';
  return result.ok;
}

async function saveRemoteSettings() {
  if (remoteSaving.value) return;
  remoteSaving.value = true;
  remoteNotice.value = '';
  try {
    const saved = await getServiceRegistry().promptRemote.saveConfig({ ...remoteConfig });
    savedRemoteConfig.value = { ...saved };
    Object.assign(remoteConfig, saved);
    await refreshRemoteState();
    if (saved.enabled) {
      remoteSyncing.value = true;
      try { await pullRemotePrompt(); } finally { remoteSyncing.value = false; }
    } else {
      remoteNotice.value = '远程拉取已关闭，当前使用本地提示词。';
    }
  } catch (cause) {
    remoteNotice.value = cause instanceof Error ? cause.message : '保存远程提示词设置失败。';
  } finally {
    remoteSaving.value = false;
  }
}

async function syncRemoteNow() {
  if (remoteSyncing.value || remoteSaving.value) return;
  remoteSyncing.value = true;
  remoteNotice.value = '';
  try {
    if (remoteDirty.value) {
      const saved = await getServiceRegistry().promptRemote.saveConfig({ ...remoteConfig });
      savedRemoteConfig.value = { ...saved };
      Object.assign(remoteConfig, saved);
      await refreshRemoteState();
    }
    if (!savedRemoteConfig.value.enabled) {
      remoteNotice.value = '请先启用远程提示词拉取。';
      return;
    }
    await pullRemotePrompt();
  } catch (cause) {
    remoteNotice.value = cause instanceof Error ? cause.message : '拉取远程提示词失败。';
  } finally {
    remoteSyncing.value = false;
  }
}

async function restoreDefault() {
  if (!agent.value) return;
  error.value = '';
  notice.value = '';
  saving.value = true;
  remoteNotice.value = '';
  try {
    await getServiceRegistry().prompts.restoreDefault(agent.value.id);
    notice.value = remoteActive.value
      ? '本地兜底已恢复为默认提示词；当前仍优先使用远程提示词。'
      : '已恢复默认提示词。';
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '恢复失败。';
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="assistant-config">
    <div v-if="error" class="notice error">{{ error }}</div>
    <div v-if="notice" class="notice success">{{ notice }}</div>
    <div v-if="loading" class="empty-card">正在加载智能体设置…</div>
    <template v-else-if="agent">
      <div class="intro-card glass-surface">
        <div class="assistant-badge">📝</div>
        <div class="intro-copy">
          <div class="intro-title-line"><h2>备忘录智能体</h2><SettingInfo text="负责理解自然语言：有时间的事项整理成备忘录，只有内容的记忆放进便签；缺少信息时先追问，取消或查询时结合真实事项标题和时间完成操作。工作流程：说明需求 → 提取参数 → 校验或追问 → 执行操作 → 核对并回复结果。" /></div>
        </div>
      </div>

      <label class="setting-field"><span>使用模型 <SettingInfo text="这里只选择理解自然语言的对话模型；API 地址、密钥和具体模型仍在“模型配置”中管理。" /></span>
        <select v-model="advanced.modelId">
          <option value="">跟随全局默认模型</option>
          <option v-for="model in models" :key="model.id" :value="model.id" :disabled="model.isEnabled !== 1">{{ model.name }} · {{ model.modelName }}</option>
        </select>
      </label>

      <label class="setting-field"><span>智能体提示词 <SettingInfo text="本地可编辑提示词，也是远程未启用或首次拉取失败时的兜底。不要写 JSON 格式或数据库规则；系统固定操作协议会自动附加且优先级更高。" /></span>
        <textarea v-model="editablePrompt" rows="7" maxlength="4000" placeholder="描述智能体的角色、语气和补充偏好"></textarea>
      </label>

      <section class="remote-prompt-card">
        <div class="remote-head">
          <div>
            <div class="remote-title-line"><strong>远程提示词拉取</strong><SettingInfo text="把提示词放在 GitHub Raw 或 HTTPS 文件，APP 每次启动和回前台在后台检查更新；远程不可用时继续使用本地或上次成功版本。" /></div>
          </div>
          <label class="remote-switch" aria-label="启用远程提示词拉取">
            <input v-model="remoteConfig.enabled" type="checkbox" />
            <span>{{ remoteConfig.enabled ? '已启用' : '未启用' }}</span>
          </label>
        </div>
        <label class="setting-field"><span>GitHub Raw / HTTPS 文件地址</span>
          <input v-model="remoteConfig.url" type="url" inputmode="url" placeholder="https://raw.githubusercontent.com/用户名/仓库/main/prompts/memo-agent.json" />
        </label>
        <label class="setting-field"><span>代理前缀（可选） <SettingInfo text="可填以 {url} 为占位符的代理模板，也可把已代理地址直接填入上方并留空此项。应用只接受 HTTPS。" /></span>
          <input v-model="remoteConfig.proxyPrefix" type="url" inputmode="url" placeholder="https://gh-proxy.com/" />
        </label>
        <div class="remote-record">
          <div>
            <span>当前生效</span>
            <strong>{{ effectivePrompt?.source === 'remote' ? `远程 ${remoteCache?.version ?? ''}` : '本地兜底提示词' }}</strong>
            <small v-if="effectivePrompt?.source === 'remote'">拉取于 {{ formatRecordTime(remoteCache?.fetchedAt ?? null) }}<template v-if="remoteCache?.updatedAt"> · 文件更新时间 {{ formatRecordTime(remoteCache.updatedAt) }}</template></small>
            <small v-else-if="savedRemoteConfig.enabled">远程已启用但尚未成功缓存，继续使用本地提示词。</small>
            <small v-else>关闭远程拉取时使用本地提示词。</small>
          </div>
          <div>
            <span>最近一次拉取</span>
            <strong :class="`remote-${remoteStatus.lastAttemptStatus}`">{{ remoteStatus.lastAttemptStatus === 'succeeded' ? `成功${remoteStatus.lastVersion ? ` · ${remoteStatus.lastVersion}` : ''}` : remoteStatus.lastAttemptStatus === 'failed' ? '失败' : '暂无记录' }}</strong>
            <small v-if="remoteStatus.lastAttemptAt">{{ formatRecordTime(remoteStatus.lastAttemptAt) }}<template v-if="remoteStatus.lastAttemptStatus === 'failed' && remoteStatus.lastError"> · {{ remoteStatus.lastError }}</template></small>
            <small v-if="remoteStatus.lastAttemptStatus === 'failed' && remoteStatus.lastSuccessAt">仍保留 {{ formatRecordTime(remoteStatus.lastSuccessAt) }} 的成功版本。</small>
          </div>
        </div>
        <div class="remote-actions">
          <button type="button" class="button button-secondary" :disabled="remoteSyncing || remoteSaving" @click="syncRemoteNow">{{ remoteSyncing ? '拉取中…' : '立即拉取' }}</button>
          <button type="button" class="button button-primary" :disabled="remoteSaving || !remoteDirty" @click="saveRemoteSettings">{{ remoteSaving ? '保存中…' : '保存远程设置' }}</button>
        </div>
        <p v-if="remoteNotice" class="remote-inline">{{ remoteNotice }}</p>
      </section>

      <details class="advanced-settings">
        <summary>高级模型参数</summary>
        <div class="advanced-grid">
          <label class="setting-field"><span>Temperature</span><input v-model.number="advanced.temperature" type="number" min="0" max="2" step="0.1" placeholder="默认" /></label>
          <label class="setting-field"><span>Max Tokens</span><input v-model.number="advanced.maxTokens" type="number" min="64" placeholder="默认" /></label>
          <label class="setting-field"><span>超时（毫秒）</span><input v-model.number="advanced.timeout" type="number" min="3000" placeholder="默认" /></label>
        </div>
      </details>

      <details class="final-prompt">
        <summary>查看实际发送给模型的最终提示词（只读）<SettingInfo :text="finalPromptSource" /></summary>
        <pre>{{ finalPrompt }}</pre>
      </details>

      <div class="config-actions">
        <button type="button" class="button button-secondary" :disabled="saving" @click="restoreDefault">恢复默认提示词</button>
        <button type="button" class="button button-primary" :disabled="saving || !dirty" @click="save">{{ saving ? '保存中…' : '保存配置' }}</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.assistant-config { display: flex; flex-direction: column; gap: 14px; }
.intro-card { display: flex; align-items: flex-start; gap: 13px; padding: 15px; border-radius: 20px; }
.assistant-badge { display: grid; place-items: center; flex: none; width: 46px; min-height: 46px; height: auto; border-radius: 15px; background: rgba(79,110,247,.13); font-size: calc(24px * var(--font-scale-title)); }
.intro-copy { flex: 1; min-width: 0; }
.intro-title-line, .remote-title-line { display: flex; align-items: center; gap: 6px; }
.intro-card h2 { margin: 0 0 3px; color: var(--color-ink); font-size: calc(17px * var(--font-scale-heading)); }
.intro-card p { margin: 0; color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); line-height: 1.65; }
.workflow-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--separator); }
.workflow-line span { flex: none; color: var(--accent); font-size: calc(11px * var(--font-scale-caption)); font-weight: 650; }
.workflow-line p { flex: 1; min-width: 190px; font-size: calc(11.5px * var(--font-scale-control)); }
.setting-field { display: flex; flex-direction: column; gap: 6px; color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); font-weight: 600; }
.setting-field select, .setting-field textarea, .setting-field input { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; padding: 10px 12px; background: var(--field-bg); color: var(--color-ink); font: inherit; font-weight: 400; outline: 0; }
.setting-field textarea { line-height: 1.65; resize: vertical; }
.setting-field small { color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); font-weight: 400; line-height: 1.55; }
.remote-prompt-card { display: flex; flex-direction: column; gap: 11px; padding: 13px; border: 1px solid var(--glass-border); border-radius: 18px; background: var(--surface-tint); }
.remote-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.remote-head > div { flex: 1; min-width: 0; }
.remote-head strong { color: var(--color-ink); font-size: calc(13.5px * var(--font-scale-control)); }
.remote-head p { margin: 4px 0 0; color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); line-height: 1.55; }
.remote-switch { display: inline-flex; flex: none; align-items: center; gap: 6px; padding: 5px 8px; border: 1px solid var(--glass-border); border-radius: 999px; background: var(--control-bg); color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); font-weight: 600; cursor: pointer; }
.remote-switch input { width: 15px; height: 15px; margin: 0; accent-color: var(--accent); }
.remote-record { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.remote-record > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 9px 10px; border: 1px solid var(--separator); border-radius: 13px; background: var(--field-bg); }
.remote-record span { color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); }
.remote-record strong { overflow: hidden; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); font-weight: 650; text-overflow: ellipsis; white-space: nowrap; }
.remote-record strong.remote-succeeded { color: #0f8a75; }
.remote-record strong.remote-failed { color: var(--danger-ink); }
.remote-record small { color: var(--color-muted); font-size: calc(9.5px * var(--font-scale-caption)); line-height: 1.45; word-break: break-word; }
.remote-actions { display: flex; justify-content: flex-end; gap: 8px; }
.remote-inline { margin: 0; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.5; }
.remote-prompt-card code { padding: 1px 4px; border-radius: 5px; background: var(--control-bg); font-size: calc(10px * var(--font-scale-caption)); }
.advanced-settings, .final-prompt { padding: 11px 13px; border: 1px solid var(--glass-border); border-radius: 16px; background: var(--surface-tint); }
.advanced-settings summary, .final-prompt summary { color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); font-weight: 600; cursor: pointer; }
.advanced-grid { display: grid; gap: 10px; margin-top: 12px; }
.final-prompt p { margin: 10px 0 8px; color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); line-height: 1.6; }
.final-prompt pre { max-height: 280px; margin: 0; padding: 11px; overflow: auto; border-radius: 12px; background: var(--field-bg); color: var(--color-muted); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: calc(11px * var(--font-scale-caption)); line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
.config-actions { display: flex; justify-content: flex-end; gap: 9px; }
.button { border: 1px solid var(--glass-border); border-radius: 12px; padding: 9px 14px; cursor: pointer; }
.button:disabled { opacity: .5; cursor: not-allowed; }
.button-primary { border-color: transparent; background: var(--accent); color: #fff; }
.button-secondary { background: var(--control-bg); color: var(--color-ink); }
.notice { padding: 9px 11px; border-radius: 12px; font-size: calc(12px * var(--font-scale-control)); }
.notice.error { background: var(--danger-surface); color: var(--danger-ink); }
.notice.success { background: rgba(16,155,128,.12); color: #0f766e; }
.empty-card { padding: 24px 16px; border: 1px dashed var(--glass-border); border-radius: 16px; color: var(--color-muted); text-align: center; font-size: calc(13px * var(--font-scale-control)); }
[data-theme="dark"] .notice.success { color: #72d7c3; }
@media (max-width: 390px) { .remote-record { grid-template-columns: 1fr; } }
</style>
