<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getServiceRegistry } from '@/services/runtime';
import { useMemoStore } from '@/stores/memo';
import { useAssistantStore } from '@/stores/assistant';
import VoiceMemoBubble from '@/components/VoiceMemoBubble.vue';
import SwipeToSave from '@/components/SwipeToSave.vue';
import type { MemoPriority } from '@/types/models';
import type { AlarmSettings, VoiceMemoDraft } from '@/services';
import { fromDateTimeLocal, resolveTimezone, toDateTimeLocal } from '@/utils/format';

const route = useRoute();
const router = useRouter();
const memoStore = useMemoStore();

const memoId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null));
const isEdit = computed(() => Boolean(memoId.value));
const loading = ref(true);
const saving = ref(false);
const error = ref('');
const originalCategoryId = ref<string | null>(null);
const voiceProcessing = ref(false);
const voiceStatus = ref('');
const voiceTranscript = ref('');
const voiceDraft = ref<VoiceMemoDraft | null>(null);
const defaultAlarmEnabled = ref(true);

const form = reactive({
  title: '',
  content: '',
  remarks: '',
  categoryId: '',
  scheduledAt: '',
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

async function handleVoice(transcript: string) {
  voiceTranscript.value = transcript.trim();
  voiceDraft.value = null;
  voiceProcessing.value = true;
  voiceStatus.value = '备忘录智能体正在整理语音转写…';
  error.value = '';
  try {
    const draft = await getServiceRegistry().memoVoice.extract(transcript);
    voiceDraft.value = draft;
    form.title = draft.title;
    form.content = draft.content;
    form.remarks = draft.remarks;
    form.categoryId = draft.categoryId ?? '';
    form.scheduledAt = toDateTimeLocal(draft.scheduledAt);
    form.priority = draft.priority;
    form.reminderEnabled = draft.reminderEnabled && Boolean(draft.scheduledAt) && defaultAlarmEnabled.value;
    form.repeatRule = draft.repeatRule ?? 'none';
    voiceStatus.value = draft.warning || '已根据语音填好表单，你可以继续修改，然后滑动保存。';
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '语音分析失败。';
    voiceStatus.value = '';
  } finally {
    voiceProcessing.value = false;
  }
}

function handleVoiceError(message: string) {
  error.value = message;
}

async function persistVoiceConversation(memoIdValue: string, memoTitle: string, draft: VoiceMemoDraft) {
  const services = getServiceRegistry();
  const agents = await services.agents.list();
  const agent = (draft.agentId ? await services.agents.findById(draft.agentId) : null) ?? agents[0] ?? null;
  if (!agent) return;
  const conversation = await services.conversations.create({
    title: `语音备忘录：${memoTitle.slice(0, 18)}`,
    agentId: agent.id,
    agentName: agent.name,
    modelId: draft.modelId,
    modelName: draft.modelName,
    promptVersionId: null,
    promptVersionSnapshot: null,
  });
  await services.conversations.append(conversation.id, { role: 'user', content: draft.transcript });
  const summary = `已根据语音整理并保存备忘录「${memoTitle}」。\n标题：${draft.title}\n内容：${draft.content || '无'}\n分类：${memoStore.categories.find((item) => item.id === draft.categoryId)?.name ?? '未分类'}\n计划时间：${draft.scheduledAt ? toDateTimeLocal(draft.scheduledAt).replace('T', ' ') : '未设置'}\n优先级：${draft.priority}\n提醒：${form.reminderEnabled ? '开启' : '关闭'}`;
  await services.conversations.append(conversation.id, { role: 'assistant', content: summary });
  const assistant = useAssistantStore();
  const voiceMessageAt = Date.now();
  assistant.messages = [
    { id: `voice-u-${voiceMessageAt}`, role: 'user', content: draft.transcript, createdAt: voiceMessageAt },
    { id: `voice-a-${voiceMessageAt + 1}`, role: 'assistant', content: summary, createdAt: voiceMessageAt },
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
      remarks: form.remarks,
      categoryId: form.categoryId || null,
      scheduledAt,
      timezone,
      priority: form.priority,
    };
    const saved = isEdit.value && memoId.value
      ? await memoStore.updateMemo(memoId.value, payload)
      : await memoStore.createMemo({ ...payload, source: voiceDraft.value ? 'ai' : 'manual' });
    if (!saved) {
      error.value = '备忘录不存在或已被删除。';
      return;
    }
    if (form.reminderEnabled && saved.scheduledAt) {
      try {
        await getServiceRegistry().reminder.schedule(saved.id, saved.scheduledAt, form.repeatRule === 'none' ? null : form.repeatRule);
      } catch (cause) {
        reminderWarning = cause instanceof Error ? cause.message : '提醒未成功注册，请检查通知和精确闹钟权限。';
      }
    } else {
      try { await getServiceRegistry().reminder.cancelByMemoId(saved.id); } catch { /* a missing native task must not undo a saved memo */ }
    }
    if (!isEdit.value && voiceDraft.value) {
      await persistVoiceConversation(saved.id, saved.title, voiceDraft.value);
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
      form.remarks = memo.remarks;
      form.categoryId = memo.categoryId ?? '';
      form.scheduledAt = toDateTimeLocal(memo.scheduledAt);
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
    </header>

    <div v-if="error" class="error-banner">{{ error }}</div>
    <div v-if="voiceTranscript || voiceStatus || voiceProcessing" class="voice-status glass-surface">
      <template v-if="voiceTranscript">
        <strong>你说</strong>
        <span class="voice-transcript">{{ voiceTranscript }}</span>
      </template>
      <template v-if="voiceStatus || voiceProcessing">
        <strong>备忘录智能体</strong>
        <span>{{ voiceStatus }}</span>
      </template>
    </div>
    <div v-if="loading" class="card">正在加载…</div>

    <form v-else class="form-card" @submit.prevent="save">
      <label class="field">
        <span class="field-label">标题 <em>*</em></span>
        <input v-model="form.title" type="text" maxlength="120" placeholder="例如：下午三点去超市买东西" autofocus />
      </label>

      <label class="field">
        <span class="field-label">内容</span>
        <textarea v-model="form.content" rows="5" placeholder="补充详细说明（可选）"></textarea>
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

      <label class="field">
        <span class="field-label">备注</span>
        <textarea v-model="form.remarks" rows="3" placeholder="补充备注（可选）"></textarea>
      </label>

      <div class="form-actions">
        <button type="button" class="button button-secondary" :disabled="saving" @click="goBack">取消</button>
        <button v-if="isEdit" type="submit" class="button button-primary" :disabled="saving">{{ saving ? '保存中…' : '保存修改' }}</button>
      </div>
      <SwipeToSave v-if="!isEdit" :disabled="!form.title.trim() || saving" :loading="saving" label="滑动保存备忘录" @save="save" />
    </form>

    <VoiceMemoBubble v-if="!isEdit && !loading" :processing="voiceProcessing" @result="handleVoice" @error="handleVoiceError" />
  </section>
</template>

<style scoped>
.editor-page {
  padding-bottom: calc(var(--nav-clearance) + 24px);
}

.editor-header {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 12px;
}

.back-button {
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

.editor-header .page-subtitle {
  margin-bottom: 0;
}

.voice-status { display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; padding: 11px 13px; border-radius: 18px; color: #3d537d; font-size: 12px; }
.voice-status strong { color: var(--accent); font-size: 13px; }
.voice-status .voice-transcript { color: var(--color-ink); font-size: 13px; font-weight: 550; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
.reminder-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 4px 0; }
.check-line { display: flex; align-items: center; gap: 7px; color: var(--color-ink); font-size: 13px; }
.reminder-row select { border: 1px solid var(--glass-border); border-radius: 10px; padding: 7px 9px; background: rgba(255,255,255,.55); color: var(--color-ink); }
.error-banner {
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px solid #f3c1bc;
  border-radius: 10px;
  background: #fff3f2;
  color: #b42318;
  font-size: 13px;
}

.form-card {
  display: flex;
  flex-direction: column;
  gap: 15px;
  padding: 17px;
  border: 1px solid var(--color-line);
  border-radius: 16px;
  background: var(--color-surface);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.field-label {
  color: var(--color-ink);
  font-size: 13px;
  font-weight: 600;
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
  padding: 10px 11px;
  color: var(--color-ink);
}

.field textarea {
  resize: vertical;
  line-height: 1.55;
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
  gap: 12px;
}

.reminder-note {
  padding: 9px 11px;
  border-radius: 9px;
  background: var(--color-bg);
  color: var(--color-muted);
  font-size: 12px;
  line-height: 1.55;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 3px;
}

.button {
  border: 1px solid transparent;
  border-radius: 10px;
  padding: 9px 17px;
  cursor: pointer;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.65;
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
</style>
