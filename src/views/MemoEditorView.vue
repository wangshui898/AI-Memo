<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getServiceRegistry } from '@/services/runtime';
import { useMemoStore } from '@/stores/memo';
import { useAssistantStore } from '@/stores/assistant';
import NaturalLanguageMemoPrompt from '@/components/NaturalLanguageMemoPrompt.vue';
import type { MemoPriority } from '@/types/models';
import type { AlarmSettings, VoiceMemoDraft } from '@/services';
import { fromDateTimeLocal, resolveTimezone, toDateTimeLocal } from '@/utils/format';
import { reminderTriggerAt } from '@/utils/reminderTime';

const route = useRoute();
const router = useRouter();
const memoStore = useMemoStore();

const memoId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null));
const isEdit = computed(() => Boolean(memoId.value));
const loading = ref(true);
const saving = ref(false);
const error = ref('');
const originalCategoryId = ref<string | null>(null);
const extracting = ref(false);
const extractionStatus = ref('');
const naturalInputText = ref('');
const aiDraft = ref<VoiceMemoDraft | null>(null);
const defaultAlarmEnabled = ref(true);
const saveActionsRef = ref<HTMLElement | null>(null);

const form = reactive({
  title: '',
  content: '',
  categoryId: '',
  scheduledAt: '',
  remindBeforeMinutes: 0,
  remindAfterMinutes: 0,
  reminderEnabled: false,
  repeatRule: 'none',
  priority: 'normal' as MemoPriority,
});

const categoryOptions = computed(() => {
  const options = [...memoStore.enabledCategories];
  if (originalCategoryId.value && !options.some((item) => item.id === originalCategoryId.value)) {
    const current = memoStore.categories.find((item) => item.id === originalCategoryId.value);
    if (current) {
      options.unshift(current);
    }
  }
  return options;
});

watch(() => form.scheduledAt, (value) => {
  if (!isEdit.value) form.reminderEnabled = Boolean(value) && defaultAlarmEnabled.value;
});

async function scrollToSaveActions() {
  await nextTick();
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  saveActionsRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function handleNaturalLanguage(text: string) {
  const clean = text.trim();
  if (!clean || extracting.value) return;
  naturalInputText.value = clean;
  aiDraft.value = null;
  extracting.value = true;
  extractionStatus.value = '备忘录智能体正在理解你的自然语言…';
  error.value = '';
  try {
    const draft = await getServiceRegistry().memoVoice.extract(clean);
    aiDraft.value = draft;
    form.title = draft.title;
    form.content = draft.content;
    form.categoryId = draft.categoryId ?? '';
    form.scheduledAt = toDateTimeLocal(draft.scheduledAt);
    form.remindBeforeMinutes = draft.remindBeforeMinutes;
    form.remindAfterMinutes = draft.remindAfterMinutes;
    form.priority = draft.priority;
    form.reminderEnabled = draft.reminderEnabled && Boolean(draft.scheduledAt) && defaultAlarmEnabled.value;
    form.repeatRule = draft.repeatRule ?? 'none';
    extractionStatus.value = draft.warning || '已根据你的描述填好表单，可以继续修改后直接保存。';
    await scrollToSaveActions();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '自然语言识别失败。';
    extractionStatus.value = '';
  } finally {
    extracting.value = false;
  }
}

async function persistAiDraftConversation(memoIdValue: string, memoTitle: string, draft: VoiceMemoDraft) {
  const services = getServiceRegistry();
  const agents = await services.agents.list();
  const agent = (draft.agentId ? await services.agents.findById(draft.agentId) : null) ?? agents[0] ?? null;
  if (!agent) return;
  const conversation = await services.conversations.create({
    title: `智能整理：${memoTitle.slice(0, 20)}`,
    agentId: agent.id,
    agentName: agent.name,
    modelId: draft.modelId,
    modelName: draft.modelName,
    promptVersionId: null,
    promptVersionSnapshot: null,
  });
  await services.conversations.append(conversation.id, { role: 'user', content: draft.transcript });
  const summary = `已根据自然语言整理并保存备忘录「${memoTitle}」。\n标题：${draft.title}\n内容：${draft.content || '无'}\n分类：${memoStore.categories.find((item) => item.id === draft.categoryId)?.name ?? '未分类'}\n计划时间：${draft.scheduledAt ? toDateTimeLocal(draft.scheduledAt).replace('T', ' ') : '未设置'}\n优先级：${draft.priority}\n提醒：${form.reminderEnabled ? '开启' : '关闭'}`;
  await services.conversations.append(conversation.id, { role: 'assistant', content: summary });
  const assistant = useAssistantStore();
  const voiceMessageAt = Date.now();
  assistant.messages = [
    { id: `ai-u-${voiceMessageAt}`, role: 'user', content: draft.transcript, createdAt: voiceMessageAt },
    { id: `ai-a-${voiceMessageAt + 1}`, role: 'assistant', content: summary, createdAt: voiceMessageAt },
  ];
  assistant.conversationId = conversation.id;
  assistant.agentId = agent.id;
  assistant.routedAgentName = agent.name;
  assistant.historyLoaded = true;
  assistant.error = null;
  assistant.pendingSuggestions = [];
  return memoIdValue;
}
async function save() {
  error.value = '';
  const title = form.title.trim();
  if (!title) {
    error.value = '请填写标题。';
    return;
  }
  saving.value = true;
  let reminderWarning = '';
  try {
    const scheduledAt = fromDateTimeLocal(form.scheduledAt);
    const timezone = scheduledAt ? resolveTimezone() : null;
    const payload = {
      title,
      content: form.content,
      categoryId: form.categoryId || null,
      scheduledAt,
      timezone,
      remindBeforeMinutes: form.remindBeforeMinutes,
      remindAfterMinutes: form.remindAfterMinutes,
      priority: form.priority,
    };
    const saved = isEdit.value && memoId.value
      ? await memoStore.updateMemo(memoId.value, payload)
      : await memoStore.createMemo({ ...payload, source: aiDraft.value ? 'ai' : 'manual' });
    if (!saved) {
      error.value = '备忘录不存在或已被删除。';
      return;
    }
    if (form.reminderEnabled && saved.scheduledAt) {
      try {
        const triggerAt = reminderTriggerAt(saved.scheduledAt, saved.remindBeforeMinutes, saved.remindAfterMinutes);
        await getServiceRegistry().reminder.schedule(saved.id, triggerAt, form.repeatRule === 'none' ? null : form.repeatRule);
      } catch (cause) {
        reminderWarning = cause instanceof Error ? cause.message : '提醒未成功注册，请检查通知和精确闹钟权限。';
      }
    } else {
      try { await getServiceRegistry().reminder.cancelByMemoId(saved.id); } catch { /* a missing native task must not undo a saved memo */ }
    }
    if (!isEdit.value && aiDraft.value) {
      await persistAiDraftConversation(saved.id, saved.title, aiDraft.value);
    }
    await router.replace({ name: 'memo-detail', params: { id: saved.id }, query: reminderWarning ? { reminderWarning } : {} });
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存失败，请重试。';
  } finally {
    saving.value = false;
  }
}

function goBack() {
  if (isEdit.value && memoId.value) {
    void router.push({ name: 'memo-detail', params: { id: memoId.value } });
  } else {
    void router.push({ name: 'memo' });
  }
}

onMounted(async () => {
  try {
    await memoStore.initialize();
    const alarmSettings: AlarmSettings = await getServiceRegistry().alarmSettings.get();
    defaultAlarmEnabled.value = alarmSettings.defaultEnabled;
    if (!memoId.value) form.reminderEnabled = alarmSettings.defaultEnabled && Boolean(form.scheduledAt);
    if (memoId.value) {
      const memo = await getServiceRegistry().memo.findById(memoId.value);
      if (!memo) {
        error.value = '备忘录不存在或已被删除。';
        return;
      }
      originalCategoryId.value = memo.categoryId;
      form.title = memo.title;
      form.content = memo.content;
      form.categoryId = memo.categoryId ?? '';
      form.scheduledAt = toDateTimeLocal(memo.scheduledAt);
      form.remindBeforeMinutes = memo.remindBeforeMinutes;
      form.remindAfterMinutes = memo.remindAfterMinutes;
      const reminder = await getServiceRegistry().reminder.findByMemoId(memo.id);
      form.reminderEnabled = reminder?.status === 'scheduled';
      form.repeatRule = reminder?.repeatRule ?? 'none';
      form.priority = memo.priority;
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载失败。';
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <section class="page editor-page">
    <header class="editor-header">
      <button type="button" class="back-button" aria-label="返回" @click="goBack">‹</button>
      <div>
        <h1 class="page-title">{{ isEdit ? '编辑备忘录' : '新增备忘录' }}</h1>
        <p class="page-subtitle">标题必填，其余信息按需填写。</p>
      </div>
      <NaturalLanguageMemoPrompt v-if="!isEdit && !loading" :processing="extracting" @recognize="handleNaturalLanguage" />
    </header>

    <div v-if="error" class="error-banner" role="alert">{{ error }}</div>
    <div v-if="naturalInputText || extractionStatus || extracting" class="extract-status" :class="{ warning: Boolean(aiDraft?.warning) }">
      <span v-if="naturalInputText" class="extract-source" :title="naturalInputText">“{{ naturalInputText }}”</span>
      <span>{{ extracting ? '备忘录智能体正在理解你的自然语言…' : extractionStatus }}</span>
    </div>
    <div v-if="loading" class="card">正在加载…</div>

    <form v-else class="form-card" @submit.prevent="save">
      <label class="field">
        <span class="field-label">标题 <em>*</em></span>
        <input v-model="form.title" type="text" maxlength="120" placeholder="例如：下午三点去超市买东西" autofocus />
      </label>

      <label class="field">
        <span class="field-label">内容</span>
        <textarea v-model="form.content" rows="3" placeholder="补充简短说明（可选）"></textarea>
      </label>

      <div class="field-row">
        <label class="field">
          <span class="field-label">分类</span>
          <select v-model="form.categoryId">
            <option value="">未分类</option>
            <option v-for="category in categoryOptions" :key="category.id" :value="category.id">
              {{ category.icon }} {{ category.name }}{{ category.enabled ? '' : '（已停用）' }}
            </option>
          </select>
        </label>

        <label class="field">
          <span class="field-label">优先级</span>
          <select v-model="form.priority">
            <option value="normal">普通</option>
            <option value="important">重要</option>
            <option value="urgent">紧急</option>
          </select>
        </label>
      </div>

      <label class="field">
        <span class="field-label">计划执行时间</span>
        <input v-model="form.scheduledAt" type="datetime-local" />
      </label>

      <div class="reminder-row">
        <label class="check-line"><input v-model="form.reminderEnabled" type="checkbox" :disabled="!form.scheduledAt" /><span>开启原生提醒</span></label>
        <select v-if="form.reminderEnabled" v-model="form.repeatRule" aria-label="重复规则">
          <option value="none">不重复</option>
          <option value="FREQ=DAILY">每天</option>
          <option value="FREQ=WEEKLY">每周</option>
          <option value="FREQ=MONTHLY">每月</option>
        </select>
      </div>

      <div ref="saveActionsRef" class="form-actions">
        <button type="button" class="button button-secondary" :disabled="saving" @click="goBack">取消</button>
        <button type="submit" class="button button-primary" :disabled="saving || extracting">{{ saving ? '保存中…' : '保存' }}</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.editor-page {
  padding-top: calc(var(--safe-top) + 12px);
  padding-bottom: calc(var(--nav-clearance) + 8px);
}

.editor-header {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 10px;
}

.editor-header > div:first-of-type {
  flex: 1;
  min-width: 0;
}

.back-button {
  flex: none;
  width: 36px;
  height: 36px;
  margin-top: 2px;
  border: 1px solid var(--color-line);
  border-radius: 10px;
  background: var(--color-surface);
  color: var(--color-navy);
  font-size: 28px;
  line-height: 1;
  cursor: pointer;
}

.editor-header .page-title {
  margin-bottom: 2px;
  font-size: 22px;
}

.editor-header .page-subtitle {
  margin-bottom: 0;
  font-size: 12px;
}

.extract-status {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 10px;
  padding: 7px 9px;
  border: 1px solid rgba(79, 110, 247, .16);
  border-radius: 12px;
  background: rgba(79, 110, 247, .07);
  color: var(--color-muted);
  font-size: 10.5px;
  line-height: 1.45;
}

.extract-status.warning { border-color: rgba(217, 119, 6, .2); background: rgba(245, 158, 11, .09); color: #946200; }
.extract-source { overflow: hidden; color: var(--color-ink); font-size: 11px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
[data-theme="dark"] .extract-status.warning { color: #f2c56b; }

.error-banner {
  margin-bottom: 10px;
  padding: 9px 11px;
  border: 1px solid rgba(224, 98, 107, .25);
  border-radius: 12px;
  background: var(--danger-surface);
  color: var(--danger-ink);
  font-size: 12px;
  line-height: 1.5;
}

.form-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--color-line);
  border-radius: 18px;
  background: var(--color-surface);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.field-label {
  color: var(--color-ink);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
}

.field-label em {
  color: #b42318;
  font-style: normal;
}

.field input,
.field textarea,
.field select {
  width: 100%;
  border: 1px solid var(--color-line);
  border-radius: 10px;
  outline: 0;
  background: #fff;
  padding: 8px 10px;
  color: var(--color-ink);
  font-size: 13px;
  line-height: 1.45;
  box-shadow: none;
}

.field textarea {
  min-height: 72px;
  resize: none;
}

.field input:focus,
.field textarea:focus,
.field select:focus {
  border-color: var(--color-brand);
  box-shadow: 0 0 0 3px rgb(15 118 110 / 10%);
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 0.7fr;
  gap: 10px;
}

.reminder-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 30px;
  padding: 0;
}

.check-line {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--color-ink);
  font-size: 12px;
}

.check-line input { accent-color: var(--accent); }

.reminder-row select {
  max-width: 42%;
  padding: 6px 9px;
  border: 1px solid var(--glass-border);
  border-radius: 10px;
  background: var(--field-bg);
  color: var(--color-ink);
  font-size: 12px;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 1px;
}

.button {
  border: 1px solid transparent;
  border-radius: 10px;
  padding: 9px 17px;
  cursor: pointer;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.button-primary {
  background: var(--color-brand);
  color: #fff;
}

.button-secondary {
  border-color: var(--color-line);
  background: #fff;
  color: var(--color-ink);
}

@media (max-width: 420px) {
  .form-card { padding: 12px; gap: 9px; }
  .editor-header .page-title { font-size: 20px; }
  .field textarea { min-height: 68px; }
}
</style>
