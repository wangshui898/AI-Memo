<script setup lang="ts">
import ClassificationCard from '@/components/ClassificationCard.vue';
import { computed, onMounted, ref } from 'vue';
import { useAssistantStore } from '@/stores/assistant';
import { speechBridge } from '@/native/speechBridge';

const store = useAssistantStore();
const draft = ref('');
const listening = ref(false);
const speechError = ref('');

const canSend = computed(() => draft.value.trim().length > 0 && !store.streaming);

async function send() {
  if (!canSend.value) {
    return;
  }
  const text = draft.value;
  draft.value = '';
  await store.send(text);
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    void send();
  }
}

async function copyLast() {
  const last = store.messages.filter((message) => message.role === 'assistant' && !message.streaming).at(-1);
  if (last?.content) {
    await navigator.clipboard?.writeText(last.content);
  }
}

async function startVoice() {
  listening.value = true;
  speechError.value = '';
  try {
    draft.value = await speechBridge.listen();
  } catch (cause) {
    speechError.value = cause instanceof Error ? cause.message : '语音识别失败。';
  } finally {
    listening.value = false;
  }
}

function parsePreview(preview: string): string {
  try {
    return JSON.stringify(JSON.parse(preview), null, 2);
  } catch {
    return preview;
  }
}

onMounted(() => {
  void store.initialize();
});
</script>

<template>
  <section class="page assistant-page">
    <header class="assistant-header">
      <h1 class="page-title">AI 助手</h1>
      <p v-if="store.routedAgentName" class="route-state">已路由到「{{ store.routedAgentName }}」，点击上方选择可切换</p>
      <p v-else class="page-subtitle">用自然语言创建、查询和整理备忘录。</p>
    </header>

    <div class="toolbar">
      <select v-model="store.agentId" class="agent-select" aria-label="选择智能体" @change="store.selectAgent(store.agentId)">
        <option v-for="agent in store.agents" :key="agent.id" :value="agent.id">{{ agent.icon }} {{ agent.name }}</option>
      </select>
      <button type="button" class="button button-secondary small" @click="store.clearConversation">新对话</button>
    </div>

    <div v-if="store.error" class="error-banner">{{ store.error }}</div>

    <div class="message-list" aria-live="polite">
      <div v-if="store.messages.length === 0" class="empty-chat">
        <div class="empty-icon">💬</div>
        <p>例如：明天下午三点提醒我去超市买东西</p>
      </div>
      <article v-for="message in store.messages" :key="message.id" class="message-row" :class="message.role">
        <div class="message-bubble">
          <div class="message-content">{{ message.content || '…' }}</div>
          <span v-if="message.streaming" class="streaming-dot">生成中</span>
        </div>
      </article>
    </div>

    <div v-if="store.pendingSuggestions.length" class="suggestion-list">
      <ClassificationCard
        v-for="id in store.pendingSuggestions"
        :key="id"
        :suggestion-id="id"
        @changed="store.loadPendingSuggestions()"
      />
    </div>

    <div v-if="store.pendingConfirmation" class="confirm-card">
      <div class="confirm-title">需要你确认「{{ store.pendingConfirmation.toolName }}」</div>
      <pre>{{ parsePreview(store.pendingConfirmation.preview) }}</pre>
      <div class="confirm-actions">
        <button type="button" class="button button-secondary" :disabled="store.streaming" @click="store.resolveConfirmation(false)">拒绝</button>
        <button type="button" class="button button-danger" :disabled="store.streaming" @click="store.resolveConfirmation(true)">确认执行</button>
      </div>
    </div>

    <div class="composer">
      <textarea v-model="draft" rows="2" placeholder="输入你要记录或查询的事项…" @keydown="onKeydown"></textarea>
      <span v-if="speechError" class="speech-error">{{ speechError }}</span>
      <div class="composer-actions">
        <button v-if="store.streaming" type="button" class="button button-secondary" @click="store.stop">停止</button>
        <button v-else type="button" class="button button-secondary" @click="copyLast">复制回复</button>
        <button type="button" class="button button-secondary" :disabled="listening" @click="startVoice">{{ listening ? "识别中…" : "语音" }}</button>
        <button type="button" class="button button-primary" :disabled="!canSend" @click="send">发送</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.assistant-page { display: flex; flex-direction: column; min-height: 100vh; padding-bottom: calc(88px + var(--safe-bottom)); }
.assistant-header { margin-bottom: 10px; }
.route-state { margin: 0 0 4px; color: var(--color-brand); font-size: 12px; }
.assistant-header .page-subtitle { margin-bottom: 8px; }
.toolbar { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.agent-select { flex: 1; min-width: 0; border: 1px solid var(--color-line); border-radius: 10px; background: #fff; padding: 9px 10px; color: var(--color-ink); }
.button { border: 1px solid transparent; border-radius: 10px; padding: 9px 14px; cursor: pointer; }
.button.small { padding: 7px 11px; font-size: 12px; }
.button:disabled { opacity: 0.6; cursor: not-allowed; }
.button-primary { background: var(--color-brand); color: #fff; }
.button-secondary { border-color: var(--color-line); background: #fff; color: var(--color-ink); }
.button-danger { border-color: #f3c1bc; background: #fff5f4; color: #b42318; }
.error-banner { margin-bottom: 10px; padding: 9px 11px; border: 1px solid #f3c1bc; border-radius: 10px; background: #fff3f2; color: #b42318; font-size: 13px; }
.message-list { flex: 1; display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px; }
.empty-chat { padding: 40px 16px; border: 1px dashed var(--color-line); border-radius: 14px; color: var(--color-muted); text-align: center; }
.empty-icon { font-size: 32px; margin-bottom: 6px; }
.empty-chat p { margin: 0; font-size: 13px; }
.message-row { display: flex; }
.message-row.user { justify-content: flex-end; }
.message-row.assistant { justify-content: flex-start; }
.message-bubble { max-width: 86%; padding: 10px 12px; border-radius: 14px; font-size: 14px; line-height: 1.65; }
.message-row.user .message-bubble { background: var(--color-brand); color: #fff; border-bottom-right-radius: 4px; }
.message-row.assistant .message-bubble { background: #fff; border: 1px solid var(--color-line); color: var(--color-ink); border-bottom-left-radius: 4px; }
.message-content { white-space: pre-wrap; }
.streaming-dot { display: block; margin-top: 5px; color: var(--color-muted); font-size: 11px; }
.confirm-card { margin-bottom: 12px; padding: 12px; border: 1px solid #f3c1bc; border-radius: 12px; background: #fff8f7; }
.confirm-title { color: #b42318; font-weight: 700; font-size: 13px; margin-bottom: 7px; }
.confirm-card pre { margin: 0 0 10px; white-space: pre-wrap; font: inherit; font-size: 12px; line-height: 1.55; }
.confirm-actions { display: flex; justify-content: flex-end; gap: 8px; }
.composer { position: fixed; left: max(16px, calc((100vw - 760px) / 2 + 16px)); right: max(16px, calc((100vw - 760px) / 2 + 16px)); bottom: calc(70px + var(--safe-bottom)); z-index: 10; display: flex; flex-direction: column; gap: 8px; padding: 11px; border: 1px solid var(--color-line); border-radius: 14px; background: #fff; box-shadow: 0 8px 24px rgb(16 24 40 / 8%); }
.speech-error { color: #b42318; font-size: 11px; }
.composer textarea { width: 100%; border: 0; outline: 0; resize: none; background: transparent; color: var(--color-ink); line-height: 1.5; }
.composer-actions { display: flex; justify-content: flex-end; gap: 8px; }
</style>