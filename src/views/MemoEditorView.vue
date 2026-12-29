<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getServiceRegistry } from '@/services/runtime';
import { useMemoStore } from '@/stores/memo';
import { useAssistantStore } from '@/stores/assistant';
import NaturalLanguageMemoPrompt from '@/components/NaturalLanguageMemoPrompt.vue';
import GlassDateTimePicker from '@/components/GlassDateTimePicker.vue';
import GlassOptionPicker from '@/components/GlassOptionPicker.vue';
import type { Memo, MemoPriority } from '@/types/models';
import type { AlarmSettings, VoiceMemoDraft } from '@/services';
import { buildMemoCreatedActionCard, serializeAssistantActionCard } from '@/types/assistantCards';
import { formatDateTime, fromDateTimeLocal, resolveTimezone, toDateTimeLocal } from '@/utils/format';
import { reminderTriggerAt } from '@/utils/reminderTime';
import { normalizeReminderRepeatRule } from '@/utils/reminderRepeat';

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

interface GlassPickerOption { value: string; label: string; icon?: string; description?: string }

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

const categoryPickerOptions = computed<GlassPickerOption[]>(() => [
  { value: '', label: '未分类', icon: '📁', description: '不归入任何分类' },
  ...categoryOptions.value.map((category) => ({
    value: category.id,
    label: category.name,
    icon: category.icon || '📁',
    description: category.enabled ? category.description || '可用分类' : '该分类已停用',
  })),
]);

const priorityPickerOptions: GlassPickerOption[] = [
  { value: 'normal', label: '普通', icon: '⚪', description: '日常事项' },
  { value: 'important', label: '重要', icon: '🟠', description: '需要优先关注' },
  { value: 'urgent', label: '紧急', icon: '🔴', description: '尽快处理' },
];

const repeatPickerOptions: GlassPickerOption[] = [
  { value: 'none', label: '不重复', icon: '1️⃣', description: '只提醒这一次' },
  { value: 'FREQ=HOURLY', label: '每小时', icon: '⏱️', description: '每小时同一分钟提醒' },
  { value: 'FREQ=DAILY', label: '每天', icon: '🔁', description: '每天同一时间提醒' },
  { value: 'FREQ=WEEKLY', label: '每周', icon: '🗓️', description: '每周同一天提醒' },
  { value: 'FREQ=MONTHLY', label: '每月', icon: '📅', description: '每月同一日期提醒' },
];

function reminderOffsetText(before: number, after: number): string {
  if (before > 0) return `提前 ${before} 分钟`;
  if (after > 0) return `延后 ${after} 分钟`;
  return '到点提醒';
}

const reminderPreview = computed(() => {
  const scheduledAt = fromDateTimeLocal(form.scheduledAt);
  if (scheduledAt === null || !form.reminderEnabled) return null;
  const remindAt = reminderTriggerAt(scheduledAt, form.remindBeforeMinutes, form.remindAfterMinutes);
  return { scheduledAt, remindAt, offsetLabel: reminderOffsetText(form.remindBeforeMinutes, form.remindAfterMinutes) };
});

watch(() => form.scheduledAt, (value) => {
  if (!value) form.reminderEnabled = false;
  else if (!isEdit.value) form.reminderEnabled = defaultAlarmEnabled.value;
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
    const explicitReminder = draft.remindBeforeMinutes > 0 || draft.remindAfterMinutes > 0;
    form.reminderEnabled = draft.reminderEnabled && Boolean(draft.scheduledAt) && (defaultAlarmEnabled.value || explicitReminder);
    form.repeatRule = draft.repeatRule ?? 'none';
    const reminderAt = draft.scheduledAt !== null && form.reminderEnabled
      ? reminderTriggerAt(draft.scheduledAt, draft.remindBeforeMinutes, draft.remindAfterMinutes)
      : null;
    extractionStatus.value = draft.warning || (draft.scheduledAt !== null
      ? `已填入表单：计划时间 ${formatDateTime(draft.scheduledAt)}${reminderAt !== null ? `，提醒时间 ${formatDateTime(reminderAt)}（${reminderOffsetText(draft.remindBeforeMinutes, draft.remindAfterMinutes)}）` : ''}。可以继续调整后保存。`
      : '已根据你的描述填好表单，可以继续修改后直接保存。');
    await scrollToSaveActions();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '自然语言识别失败。';
    extractionStatus.value = '';
  } finally {
    extracting.value = false;
  }
}

async function persistAiDraftConversation(saved: Memo, draft: VoiceMemoDraft, reminderWarning: string | null) {
  const services = getServiceRegistry();
  const agents = await services.agents.list();
  const agent = (draft.agentId ? await services.agents.findById(draft.agentId) : null) ?? agents[0] ?? null;
  if (!agent) return;
  const reminder = await services.reminder.findByMemoId(saved.id);
  const reminderScheduled = reminder?.status === 'scheduled';
  const reminderDisabled = !form.reminderEnabled;
  const card = buildMemoCreatedActionCard({
    title: saved.title,
    content: saved.content,
    scheduledAt: saved.scheduledAt,
    createdAt: saved.createdAt,
    operationId: null,
    duplicate: false,
    remindBeforeMinutes: saved.remindBeforeMinutes,
    remindAfterMinutes: saved.remindAfterMinutes,
    reminderScheduled,
    reminderDisabled,
    reminderWarning,
    repeatRule: form.repeatRule === 'none' ? null : form.repeatRule,
  });
  const conversation = await services.conversations.create({
    title: `自然语言识别：${saved.title.slice(0, 20)}`,
    agentId: agent.id,
    agentName: agent.name,
    modelId: draft.modelId,
    modelName: draft.modelName,
    promptVersionId: null,
    promptVersionSnapshot: null,
  });
  const userStored = await services.conversations.append(conversation.id, { role: 'user', content: draft.transcript });
  const summary = `已通过自然语言识别并保存到备忘录：${saved.title}`;
  const assistantStored = await services.conversations.append(conversation.id, {
    role: 'assistant', content: summary, metadata: serializeAssistantActionCard(card),
  });
  const assistant = useAssistantStore();
  assistant.messages = [
    { id: userStored.id, storedId: userStored.id, role: 'user', content: draft.transcript, createdAt: Number(userStored.createdAt) },
    { id: assistantStored.id, storedId: assistantStored.id, role: 'assistant', content: summary, createdAt: Number(assistantStored.createdAt), card },
  ];
  assistant.conversationId = conversation.id;
  assistant.agentId = agent.id;
  assistant.routedAgentName = agent.name;
  assistant.historyLoaded = true;
  assistant.error = null;
  assistant.pendingSuggestions = [];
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
      await persistAiDraftConversation(saved, aiDraft.value, reminderWarning || null);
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
      form.repeatRule = normalizeReminderRepeatRule(reminder?.repeatRule) ?? 'none';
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

    <form v-else class="editor-form" @submit.prevent="save">
      <section class="editor-card glass-surface primary-fields">
        <label class="field title-field">
          <span class="field-label">标题 <em>*</em></span>
          <input v-model="form.title" type="text" maxlength="120" placeholder="例如：下午三点去超市买东西" autofocus />
        </label>
        <label class="field">
          <span class="field-label">内容</span>
          <textarea v-model="form.content" rows="3" placeholder="补充简短说明（可选）"></textarea>
        </label>
      </section>

      <section class="editor-card glass-surface option-card">
        <div class="option-row">
          <span class="option-label"><span class="option-icon">🏷️</span>分类</span>
          <GlassOptionPicker v-model="form.categoryId" :options="categoryPickerOptions" title="选择分类" placeholder="未分类" />
        </div>
        <div class="option-row">
          <span class="option-label"><span class="option-icon">⚑</span>优先级</span>
          <GlassOptionPicker v-model="form.priority" :options="priorityPickerOptions" title="选择优先级" />
        </div>
      </section>

      <section class="editor-card glass-surface schedule-card">
        <div class="field">
          <span class="field-label"><span class="option-icon">🕒</span>计划执行时间</span>
          <GlassDateTimePicker v-model="form.scheduledAt" title="选择计划执行时间" placeholder="点击选择日期和时间" allow-clear />
        </div>
        <div class="reminder-row">
          <label class="check-line"><input v-model="form.reminderEnabled" type="checkbox" :disabled="!form.scheduledAt" /><span>开启原生提醒</span></label>
          <div v-if="form.reminderEnabled" class="repeat-picker"><GlassOptionPicker v-model="form.repeatRule" :options="repeatPickerOptions" title="选择重复提醒" /></div>
        </div>
        <div v-if="reminderPreview" class="reminder-preview">
          <div><span>计划时间</span><strong>{{ formatDateTime(reminderPreview.scheduledAt) }}</strong></div>
          <div><span>提醒时间</span><strong>{{ formatDateTime(reminderPreview.remindAt) }}<em>{{ reminderPreview.offsetLabel }}</em></strong></div>
        </div>
      </section>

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
  min-height: 36px; height: auto;
  margin-top: 2px;
  border: 1px solid var(--color-line);
  border-radius: 10px;
  background: var(--color-surface);
  color: var(--color-navy);
  font-size: calc(28px * var(--font-scale-title));
  line-height: 1;
  cursor: pointer;
}

.editor-header .page-title {
  margin-bottom: 2px;
  font-size: calc(22px * var(--font-scale-title));
}

.editor-header .page-subtitle {
  margin-bottom: 0;
  font-size: calc(12px * var(--font-scale-control));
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
  font-size: calc(10.5px * var(--font-scale-caption));
  line-height: 1.45;
}

.extract-status.warning { border-color: rgba(217, 119, 6, .2); background: rgba(245, 158, 11, .09); color: #946200; }
.extract-source { overflow: hidden; color: var(--color-ink); font-size: calc(11px * var(--font-scale-caption)); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
[data-theme="dark"] .extract-status.warning { color: #f2c56b; }

.error-banner {
  margin-bottom: 10px;
  padding: 9px 11px;
  border: 1px solid rgba(224, 98, 107, .25);
  border-radius: 12px;
  background: var(--danger-surface);
  color: var(--danger-ink);
  font-size: calc(12px * var(--font-scale-control));
  line-height: 1.5;
}

.editor-form {
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.editor-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border-radius: 22px;
}

.primary-fields { gap: 11px; }
.option-card { gap: 0; padding-top: 3px; padding-bottom: 3px; }

.option-row {
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  min-height: 48px;
  cursor: pointer;
}

.option-row + .option-row { border-top: 1px solid var(--separator); }
.option-label { display: inline-flex; align-items: center; gap: 6px; color: var(--color-ink); font-size: calc(12.5px * var(--font-scale-control)); font-weight: 650; white-space: nowrap; }
.option-icon { font-size: calc(13px * var(--font-scale-control)); line-height: 1; opacity: .86; }
.select-shell { position: relative; display: block; min-width: 0; }
.select-shell::after { position: absolute; top: 50%; right: 11px; width: 6px; height: 6px; border-right: 1.6px solid var(--color-muted); border-bottom: 1.6px solid var(--color-muted); content: ""; pointer-events: none; transform: translateY(-68%) rotate(45deg); }
.select-shell select { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; outline: 0; appearance: none; -webkit-appearance: none; background: var(--field-bg); padding: 10px 30px 10px 11px; color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); line-height: 1.45; text-align: left; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .2); }
.compact-select { width: min(44%, 150px); }
.repeat-picker { flex: 0 1 158px; width: min(48%, 158px); }

.schedule-card { gap: 10px; }
.schedule-card .reminder-row {
  padding-top: 9px;
  border-top: 1px solid var(--separator);
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
.reminder-preview { display: flex; flex-direction: column; gap: 5px; margin-top: 7px; padding: 8px 10px; border: 1px solid rgba(79, 110, 247, .16); border-radius: 12px; background: rgba(79, 110, 247, .06); }
.reminder-preview > div { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.reminder-preview span { flex: none; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); }
.reminder-preview strong { display: inline-flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 5px; color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 650; text-align: right; }
.reminder-preview em { padding: 2px 6px; border-radius: 999px; background: rgba(245, 158, 11, .14); color: #9a5b08; font-size: calc(9.5px * var(--font-scale-caption)); font-style: normal; font-weight: 700; white-space: nowrap; }
[data-theme="dark"] .reminder-preview em { color: #fbbf24; }

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.field-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--color-ink);
  font-size: calc(12px * var(--font-scale-control));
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
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  outline: 0;
  padding: 10px 11px;
  color: var(--color-ink);
  font-size: calc(13px * var(--font-scale-control));
  line-height: 1.45;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .2);
}

.title-field input { font-size: calc(15px * var(--font-scale-body)); font-weight: 600; }

.field textarea {
  min-height: 68px;
  resize: none;
}

.field input:focus, .field textarea:focus, .field select:focus, .select-shell select:focus { border-color: rgba(79, 140, 255, .58); box-shadow: 0 0 0 3px rgba(79, 140, 255, .12); }

.schedule-card .reminder-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 30px;
}

.check-line {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--color-ink);
  font-size: calc(12px * var(--font-scale-control));
}

.check-line input { accent-color: var(--accent); }

.schedule-card .reminder-row select {
  padding: 7px 28px 7px 10px;
  border: 1px solid var(--glass-border);
  border-radius: 12px;
  background: var(--control-bg);
  color: var(--color-ink);
  font-size: calc(12px * var(--font-scale-control));
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 2px;
}

.button {
  min-width: 88px;
  border: 1px solid transparent;
  border-radius: 15px;
  padding: 11px 18px;
  font-size: calc(13px * var(--font-scale-control));
  font-weight: 650;
  cursor: pointer;
  box-shadow: var(--glass-shadow);
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.button-primary {
  background: var(--color-brand);
  color: #fff;
  box-shadow: 0 8px 20px rgba(79, 110, 247, .26);
}

.button-secondary {
  border-color: var(--color-line);
  background: var(--glass-bg-strong);
  color: var(--color-ink);
}

@media (max-width: 420px) {
  .editor-form { gap: 9px; }
  .editor-card { padding: 12px; gap: 9px; }
  .option-card { padding-top: 2px; padding-bottom: 2px; gap: 0; }
  .editor-header .page-title { font-size: calc(20px * var(--font-scale-title)); }
  .field textarea { min-height: 62px; }
}
</style>
