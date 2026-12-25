<script setup lang="ts">
import ClassificationCard from '@/components/ClassificationCard.vue';
import TopBar from '@/components/TopBar.vue';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useAssistantStore } from '@/stores/assistant';
import { speechBridge } from '@/native/speechBridge';

const store = useAssistantStore();
const draft = ref('');
const listening = ref(false);
const speechError = ref('');
const searchQuery = ref('');
const visibleMessages = computed(() => {
  const keyword = searchQuery.value.trim().toLowerCase();
  if (!keyword) return store.messages;
  return store.messages.filter((message) => message.content.toLowerCase().includes(keyword));
});
const inputMode = ref<'voice' | 'keyboard'>('voice');
const messagesEnd = ref<HTMLElement | null>(null);
const canSend = computed(() => draft.value.trim().length > 0 && !store.streaming);

async function send() {
  if (!canSend.value) return;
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

watch(
  () => [store.messages.length, store.messages.at(-1)?.content ?? ''],
  async () => {
    await nextTick();
    messagesEnd.value?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  },
);
onMounted(() => {
  void store.initialize();
});
</script>

<template>
  <section class="page assistant-page">
    <TopBar v-model="searchQuery" placeholder="搜索对话" />
    <header class="assistant-header">
      <div class="assistant-title-row">
        <h1 class="page-title">AI 助手</h1>
        <button type="button" class="new-chat" @click="store.clearConversation">新对话</button>
      </div>

      <p v-if="store.routedAgentName" class="route-state">已路由到「{{ store.routedAgentName }}」</p>
    </header>

    <div v-if="store.error" class="error-banner glass-surface">{{ store.error }}</div>

    <div class="message-list" aria-live="polite">
      <div v-if="visibleMessages.length === 0" class="empty-chat glass-surface">
        <div class="empty-icon">💬</div>
        <p>像微信聊天一样，直接说或输入你想记录的事。</p>
      </div>
      <div v-for="message in visibleMessages" :key="message.id" class="message-line" :class="message.role">
        <div v-if="message.role === 'assistant'" class="mini-avatar">AI</div>
        <div class="bubble">
          <div class="message-content">{{ message.content || '…' }}</div>
          <span v-if="message.streaming" class="streaming-dot">正在回复…</span>
        </div>
      </div>
    </div>

    <div v-if="store.pendingSuggestions.length" class="suggestion-list">
      <ClassificationCard v-for="id in store.pendingSuggestions" :key="id" :suggestion-id="id" @changed="store.loadPendingSuggestions()" />
    </div>

    <div v-if="store.pendingConfirmation" class="confirm-card glass-surface">
      <div class="confirm-title">需要确认「{{ store.pendingConfirmation.toolName }}」</div>
      <pre>{{ parsePreview(store.pendingConfirmation.preview) }}</pre>
      <div class="confirm-actions">
        <button type="button" class="wx-small-btn" :disabled="store.streaming" @click="store.resolveConfirmation(false)">拒绝</button>
        <button type="button" class="wx-small-btn danger" :disabled="store.streaming" @click="store.resolveConfirmation(true)">确认执行</button>
      </div>
    </div>

    <div ref="messagesEnd" class="message-end" aria-hidden="true"></div>

    <div class="wechat-composer">
      <button type="button" class="mode-toggle" :aria-label="inputMode === 'voice' ? '切换键盘' : '切换语音'" @click="inputMode = inputMode === 'voice' ? 'keyboard' : 'voice'">
        {{ inputMode === 'voice' ? '⌨' : '🎙' }}
      </button>
      <div class="input-area">
        <button v-if="inputMode === 'voice'" type="button" class="voice-pad" :disabled="listening" @click="startVoice">
          {{ listening ? '正在聆听…' : '按住 说话' }}
        </button>
        <textarea v-else v-model="draft" rows="1" placeholder="输入消息…" @keydown="onKeydown"></textarea>
        <div v-if="inputMode === 'voice' && draft" class="voice-draft">{{ draft }}</div>
        <div v-if="speechError" class="speech-error">{{ speechError }}</div>
      </div>
      <button type="button" class="send-button" :disabled="!store.streaming && !canSend" @click="store.streaming ? store.stop() : send()">
        {{ store.streaming ? '停止' : '发送' }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.assistant-page { display: flex; flex-direction: column; min-height: 100vh; padding-top: 14px; padding-bottom: calc(224px + var(--safe-bottom)); }
.assistant-title-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.assistant-title-row .page-title { font-size: 24px; margin: 0; }
.new-chat { border: 1px solid var(--glass-border); border-radius: 14px; padding: 6px 12px; background: var(--glass-bg); color: var(--color-muted); font-size: 12px; cursor: pointer; }
.agent-select { width: 100%; margin-bottom: 6px; border-radius: 16px; padding: 9px 12px; color: var(--color-ink); outline: 0; }
.route-state { margin: 3px 0 6px; color: var(--accent); font-size: 11px; }
.error-banner { margin-bottom: 9px; padding: 9px 12px; border-radius: 16px; color: #b42318; font-size: 12px; }
.message-list { flex: 1; display: flex; flex-direction: column; gap: 14px; margin-bottom: 12px; scroll-margin-bottom: 216px; }
.message-end { height: 1px; scroll-margin-bottom: calc(216px + var(--safe-bottom)); }
.empty-chat { padding: 38px 18px; border-radius: 24px; color: var(--color-muted); text-align: center; }
.empty-icon { font-size: 32px; margin-bottom: 7px; }
.empty-chat p { margin: 0; font-size: 13px; }
.message-line { display: flex; align-items: flex-start; gap: 8px; }
.message-line.user { justify-content: flex-end; }
.message-line.assistant { justify-content: flex-start; }
.mini-avatar { display: grid; place-items: center; flex: 0 0 auto; width: 32px; height: 32px; border-radius: 10px; background: linear-gradient(135deg, #7c6cff, #4f8cff); color: white; font-size: 11px; font-weight: 700; }
.bubble { max-width: 78%; padding: 10px 13px; border-radius: 18px; font-size: 14px; line-height: 1.62; }
.user .bubble { border-bottom-right-radius: 5px; background: linear-gradient(135deg, #8ad86b, #6bc95b); color: #12351d; box-shadow: 0 5px 16px rgba(97,191,84,.22); }
.assistant .bubble { border: 1px solid var(--glass-border); border-bottom-left-radius: 5px; background: var(--glass-bg-strong); color: var(--color-ink); backdrop-filter: blur(18px); }
.message-content { white-space: pre-wrap; }
.streaming-dot { display: block; margin-top: 4px; color: var(--color-muted); font-size: 10px; }
.confirm-card { margin-bottom: 12px; padding: 13px; border-radius: 20px; }
.confirm-title { margin-bottom: 6px; color: #b45309; font-size: 13px; font-weight: 700; }
.confirm-card pre { margin: 0 0 9px; white-space: pre-wrap; font: inherit; font-size: 12px; }
.confirm-actions { display: flex; justify-content: flex-end; gap: 8px; }
.wx-small-btn { border: 1px solid var(--glass-border); border-radius: 11px; padding: 6px 11px; background: var(--glass-bg-strong); color: var(--color-ink); font-size: 12px; cursor: pointer; }
.wx-small-btn.danger { background: #fee2e2; color: #b42318; }
.chat-history { transition: width .2s ease; }
.wechat-composer { position: fixed; left: max(12px, calc((100vw - 760px) / 2 + 12px)); right: max(12px, calc((100vw - 760px) / 2 + 12px)); bottom: calc(86px + var(--safe-bottom)); z-index: 20; display: flex; align-items: flex-end; gap: 8px; padding: 9px; border: 1px solid var(--glass-border); border-radius: 22px; background: var(--glass-bg-strong); backdrop-filter: blur(28px) saturate(160%); box-shadow: 0 10px 30px rgba(57,75,110,.24); }
.mode-toggle { display: grid; place-items: center; flex: 0 0 auto; width: 38px; height: 38px; border: 1px solid var(--glass-border); border-radius: 50%; background: rgba(255,255,255,.42); font-size: 18px; cursor: pointer; }
.input-area { flex: 1; min-width: 0; }
.voice-pad { width: 100%; height: 38px; border: 1px solid rgba(92,130,160,.18); border-radius: 12px; background: rgba(255,255,255,.58); color: var(--color-ink); font-weight: 600; letter-spacing: 1px; cursor: pointer; }
.voice-pad:disabled { opacity: .65; }
.input-area textarea { width: 100%; max-height: 92px; border: 0; outline: 0; resize: none; border-radius: 12px; padding: 8px 10px; background: rgba(255,255,255,.55); color: var(--color-ink); font: inherit; line-height: 1.45; }
.voice-draft { margin-top: 4px; padding: 3px 6px; color: var(--color-muted); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.speech-error { margin-top: 3px; color: #b42318; font-size: 10px; }
.send-button { flex: 0 0 auto; height: 38px; border: 0; border-radius: 12px; padding: 0 15px; background: var(--accent); color: #fff; font-weight: 600; cursor: pointer; box-shadow: 0 6px 16px rgba(79,140,255,.28); }
.send-button:disabled { opacity: .45; cursor: not-allowed; box-shadow: none; }
</style>