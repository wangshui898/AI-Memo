<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { DEFAULT_ASSISTANT_PROMPT, SINGLE_ASSISTANT_ID, buildAssistantSystemPrompt } from '@/ai';
import { getServiceRegistry } from '@/services/runtime';
import type { AiAgent, AiModel, AiPrompt } from '@/types/models';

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

const finalPrompt = computed(() => buildAssistantSystemPrompt({
  editablePrompt: editablePrompt.value.trim() || DEFAULT_ASSISTANT_PROMPT,
  categories: categories.value,
}));
const dirty = computed(() => {
  if (!agent.value || !prompt.value) return false;
  const savedPrompt = prompt.value.customPrompt?.trim() || prompt.value.defaultPrompt.trim();
  return editablePrompt.value.trim() !== savedPrompt
    || advanced.modelId !== (agent.value.modelId ?? '')
    || advanced.temperature !== agent.value.temperature
    || advanced.maxTokens !== agent.value.maxTokens
    || advanced.timeout !== agent.value.timeout;
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const services = getServiceRegistry();
    await services.agents.ensureBuiltinAgents();
    const [loadedAgent, loadedModels, loadedPrompt, loadedCategories] = await Promise.all([
      services.agents.findById(SINGLE_ASSISTANT_ID),
      services.models.list(),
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
    notice.value = '智能体设置已保存，新消息立即生效。';
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存失败。';
  } finally {
    saving.value = false;
  }
}

async function restoreDefault() {
  if (!agent.value) return;
  error.value = '';
  notice.value = '';
  saving.value = true;
  try {
    await getServiceRegistry().prompts.restoreDefault(agent.value.id);
    notice.value = '已恢复默认提示词。';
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
          <h2>备忘录智能体</h2>
          <p class="intro-duty">负责理解你的自然语言：有时间的事项整理成备忘录，只有内容的记忆放进便签；缺少信息时先追问，取消或查询时结合真实事项标题和时间完成操作。</p>
          <div class="workflow-line"><span>工作流程</span><p>说明需求 → 提取参数 → 校验或追问 → 执行操作 → 核对并回复结果</p></div>
        </div>
      </div>

      <label class="setting-field"><span>使用模型</span>
        <select v-model="advanced.modelId">
          <option value="">跟随全局默认模型</option>
          <option v-for="model in models" :key="model.id" :value="model.id" :disabled="model.isEnabled !== 1">{{ model.name }} · {{ model.modelName }}</option>
        </select>
        <small>这里只选择理解自然语言的模型；API 地址和密钥仍在“大模型配置”里管理。</small>
      </label>

      <label class="setting-field"><span>智能体提示词</span>
        <textarea v-model="editablePrompt" rows="7" maxlength="4000" placeholder="描述智能体的角色、语气和补充偏好"></textarea>
        <small>这是唯一可编辑的提示词。不要写 JSON 格式或数据库规则，系统的操作协议会自动附加且优先级更高。</small>
      </label>

      <details class="advanced-settings">
        <summary>高级模型参数</summary>
        <div class="advanced-grid">
          <label class="setting-field"><span>Temperature</span><input v-model.number="advanced.temperature" type="number" min="0" max="2" step="0.1" placeholder="默认" /></label>
          <label class="setting-field"><span>Max Tokens</span><input v-model.number="advanced.maxTokens" type="number" min="64" placeholder="默认" /></label>
          <label class="setting-field"><span>超时（毫秒）</span><input v-model.number="advanced.timeout" type="number" min="3000" placeholder="默认" /></label>
        </div>
      </details>

      <details class="final-prompt">
        <summary>查看实际发送给模型的最终提示词（只读）</summary>
        <p>下面根据当前草稿实时组装：APP 固定协议 + 你的智能体提示词 + 当前时间、分类等运行时信息。模型实际遵守的就是这份内容。</p>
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
.assistant-badge { display: grid; place-items: center; flex: none; width: 46px; height: 46px; border-radius: 15px; background: rgba(79,110,247,.13); font-size: 24px; }
.intro-copy { flex: 1; min-width: 0; }
.intro-card h2 { margin: 0 0 3px; color: var(--color-ink); font-size: 17px; }
.intro-card p { margin: 0; color: var(--color-muted); font-size: 12px; line-height: 1.65; }
.workflow-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--separator); }
.workflow-line span { flex: none; color: var(--accent); font-size: 11px; font-weight: 650; }
.workflow-line p { flex: 1; min-width: 190px; font-size: 11.5px; }
.setting-field { display: flex; flex-direction: column; gap: 6px; color: var(--color-ink); font-size: 13px; font-weight: 600; }
.setting-field select, .setting-field textarea, .setting-field input { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; padding: 10px 12px; background: var(--field-bg); color: var(--color-ink); font: inherit; font-weight: 400; outline: 0; }
.setting-field textarea { line-height: 1.65; resize: vertical; }
.setting-field small { color: var(--color-muted); font-size: 11px; font-weight: 400; line-height: 1.55; }
.advanced-settings, .final-prompt { padding: 11px 13px; border: 1px solid var(--glass-border); border-radius: 16px; background: var(--surface-tint); }
.advanced-settings summary, .final-prompt summary { color: var(--color-ink); font-size: 13px; font-weight: 600; cursor: pointer; }
.advanced-grid { display: grid; gap: 10px; margin-top: 12px; }
.final-prompt p { margin: 10px 0 8px; color: var(--color-muted); font-size: 11px; line-height: 1.6; }
.final-prompt pre { max-height: 280px; margin: 0; padding: 11px; overflow: auto; border-radius: 12px; background: var(--field-bg); color: var(--color-muted); font: 11px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; white-space: pre-wrap; word-break: break-word; }
.config-actions { display: flex; justify-content: flex-end; gap: 9px; }
.button { border: 1px solid var(--glass-border); border-radius: 12px; padding: 9px 14px; cursor: pointer; }
.button:disabled { opacity: .5; cursor: not-allowed; }
.button-primary { border-color: transparent; background: var(--accent); color: #fff; }
.button-secondary { background: var(--control-bg); color: var(--color-ink); }
.notice { padding: 9px 11px; border-radius: 12px; font-size: 12px; }
.notice.error { background: var(--danger-surface); color: var(--danger-ink); }
.notice.success { background: rgba(16,155,128,.12); color: #0f766e; }
.empty-card { padding: 24px 16px; border: 1px dashed var(--glass-border); border-radius: 16px; color: var(--color-muted); text-align: center; font-size: 13px; }
[data-theme="dark"] .notice.success { color: #72d7c3; }
</style>
