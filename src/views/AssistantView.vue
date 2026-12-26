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

    <div class="chat-stream">
      <div class="message-list" aria-live="polite">
        <div v-if="visibleMessages.length === 0" class="empty-chat glass-surface">
          <div class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 32 32"><path d="M7 8.5A3.5 3.5 0 0 1 10.5 5h11A3.5 3.5 0 0 1 25 8.5v8a3.5 3.5 0 0 1-3.5 3.5h-7.2L9 24v-4.4A3.5 3.5 0 0 1 7 16.5v-8Z" /><path d="M12 11.5h8M12 15h5.5" /></svg>
          </div>
          <p>像微信聊天一样，直接说或输入你想记录的事。</p>
        </div>
        <div v-for="message in visibleMessages" :key="message.id" class="message-line" :class="message.role">
          <div v-if="message.role === 'assistant'" class="mini-avatar" aria-hidden="true">AI</div>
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
    </div>

    <div class="wechat-composer">
      <button type="button" class="mode-toggle" :aria-label="inputMode === 'voice' ? '切换键盘' : '切换语音'" @click="inputMode = inputMode === 'voice' ? 'keyboard' : 'voice'">
        <svg v-if="inputMode === 'voice'" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6" width="17" height="12" rx="2.5" /><path d="M7 10h.01M11 10h.01M15 10h.01M7.5 14h9" /></svg>
        <svg v-else viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" /></svg>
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
.assistant-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  min-height: 0;
  padding-top: 14px;
  padding-bottom: var(--nav-clearance);
  overflow: hidden;
}
.assistant-header { flex: none; margin-bottom: 10px; }
.assistant-title-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
.assistant-title-row .page-title { margin: 0; font-size: 23px; line-height: 1.25; }
.new-chat {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  padding: 6px 13px;
  border: 1px solid var(--glass-border);
  border-radius: 999px;
  background: var(--glass-bg);
  box-shadow: var(--glass-shadow);
  color: var(--accent);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  transition: transform .16s ease, background .16s ease;
}
.new-chat:active { transform: scale(.96); }
.route-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 2px 0 0;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(79, 110, 247, .1);
  color: var(--accent);
  font-size: 11.5px;
  font-weight: 550;
  line-height: 1.35;
}
.route-state::before {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0 3px rgba(79, 110, 247, .12);
  content: "";
}
.error-banner { flex: none; margin-bottom: 10px; padding: 9px 12px; border-radius: 15px; font-size: 12px; }

.chat-stream {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 4px 2px 18px;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-padding-bottom: 20px;
  -webkit-overflow-scrolling: touch;
}
.message-list { display: flex; flex: 1 0 auto; flex-direction: column; gap: 14px; }
.message-end { flex: none; height: 1px; scroll-margin-bottom: 18px; }
.empty-chat {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 190px;
  margin: auto 0;
  padding: 32px 24px;
  border-radius: 26px !important;
  color: var(--color-muted);
  text-align: center;
}
.empty-icon { width: 48px; height: 48px; margin-bottom: 12px; color: var(--accent); opacity: .9; }
.empty-icon svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.65; stroke-linecap: round; stroke-linejoin: round; }
.empty-chat p { margin: 0; font-size: 13.5px; line-height: 1.65; }
.message-line { display: flex; align-items: flex-end; gap: 8px; }
.message-line.user { justify-content: flex-end; }
.message-line.assistant { justify-content: flex-start; }
.mini-avatar {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  border: 1px solid rgba(255, 255, 255, .46);
  border-radius: 12px;
  background: linear-gradient(145deg, #5d8cff, #7969f3);
  box-shadow: 0 6px 16px rgba(79, 110, 247, .24);
  color: #fff;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: .2px;
}
.bubble { max-width: min(80%, 560px); padding: 10px 14px; border-radius: 20px; font-size: 14.5px; line-height: 1.65; word-break: break-word; }
.user .bubble {
  border-bottom-right-radius: 7px;
  background: linear-gradient(135deg, #4f7df7, #6d6ef2);
  box-shadow: 0 7px 18px rgba(79, 110, 247, .23);
  color: #fff;
}
.assistant .bubble {
  border: 1px solid var(--glass-border);
  border-bottom-left-radius: 7px;
  background: var(--glass-bg-strong);
  box-shadow: var(--glass-shadow);
  color: var(--color-ink);
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
}
.message-content { white-space: pre-wrap; }
.streaming-dot { display: flex; align-items: center; gap: 6px; margin-top: 5px; color: var(--color-muted); font-size: 10.5px; }
.streaming-dot::before { width: 5px; height: 5px; border-radius: 50%; background: var(--accent); animation: assistantPulse 1.2s ease-in-out infinite; content: ""; }
.suggestion-list { display: flex; flex: none; flex-direction: column; gap: 10px; }
.confirm-card { flex: none; margin: 0; padding: 14px 15px; border-radius: 20px !important; }
.confirm-title { display: flex; align-items: center; gap: 7px; margin-bottom: 9px; color: #b45309; font-size: 13px; font-weight: 700; }
.confirm-title::before { width: 6px; height: 6px; border-radius: 50%; background: #e99a4b; box-shadow: 0 0 0 3px rgba(233, 154, 75, .15); content: ""; }
.confirm-card pre {
  max-height: 160px;
  margin: 0 0 11px;
  padding: 10px 12px;
  overflow: auto;
  border: 1px solid var(--glass-border);
  border-radius: 12px;
  background: var(--field-bg);
  color: var(--color-ink);
  font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  white-space: pre-wrap;
  word-break: break-word;
}
.confirm-actions { display: flex; justify-content: flex-end; gap: 8px; }
.wx-small-btn {
  min-height: 36px;
  padding: 7px 13px;
  border: 1px solid var(--glass-border);
  border-radius: 12px;
  background: var(--control-bg);
  color: var(--color-ink);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: transform .15s ease, opacity .15s ease;
}
.wx-small-btn:active { transform: scale(.97); }
.wx-small-btn:disabled { opacity: .5; cursor: not-allowed; }
.wx-small-btn.danger { border-color: transparent; background: var(--danger); box-shadow: 0 6px 14px rgba(224, 98, 107, .18); color: #fff; }
[data-theme="dark"] .confirm-title { color: #f2b96f; }

.wechat-composer {
  display: flex;
  flex: none;
  align-items: flex-end;
  gap: 8px;
  padding: 9px;
  border: 1px solid var(--glass-border);
  border-radius: 22px;
  background: var(--glass-bg-strong);
  box-shadow: var(--glass-shadow-float);
  backdrop-filter: blur(calc(var(--glass-blur) + 4px)) saturate(150%);
  -webkit-backdrop-filter: blur(calc(var(--glass-blur) + 4px)) saturate(150%);
}
.mode-toggle {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 1px solid var(--glass-border);
  border-radius: 50%;
  background: var(--control-bg);
  color: var(--color-ink);
  cursor: pointer;
  transition: transform .16s ease, background .16s ease;
}
.mode-toggle:active { transform: scale(.94); }
.mode-toggle svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.input-area { flex: 1; min-width: 0; }
.voice-pad {
  width: 100%;
  height: 40px;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: var(--field-bg);
  box-shadow: inset 0 1px 2px rgba(38, 52, 96, .05);
  color: var(--color-ink);
  font-weight: 600;
  letter-spacing: .8px;
  cursor: pointer;
  transition: transform .16s ease, opacity .16s ease;
}
.voice-pad:active { transform: scale(.985); }
.voice-pad:disabled { opacity: .62; }
.input-area textarea {
  display: block;
  width: 100%;
  min-height: 40px;
  max-height: 96px;
  padding: 9px 11px;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  outline: 0;
  background: var(--field-bg);
  color: var(--color-ink);
  font: inherit;
  line-height: 1.45;
  resize: none;
  transition: border-color .16s ease, box-shadow .16s ease;
}
.input-area textarea:focus { border-color: rgba(79, 110, 247, .34); box-shadow: 0 0 0 3px rgba(79, 110, 247, .09); }
.voice-draft { margin-top: 5px; padding: 4px 8px; overflow: hidden; border-radius: 10px; background: var(--surface-tint); color: var(--color-muted); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.speech-error { margin-top: 4px; padding: 0 2px; color: var(--danger-ink); font-size: 10.5px; }
.send-button {
  flex: 0 0 auto;
  min-width: 62px;
  height: 40px;
  padding: 0 15px;
  border: 0;
  border-radius: 14px;
  background: var(--accent);
  box-shadow: 0 7px 16px rgba(79, 110, 247, .26);
  color: #fff;
  font-weight: 650;
  cursor: pointer;
  transition: transform .16s ease, opacity .16s ease, box-shadow .16s ease;
}
.send-button:active { transform: scale(.96); }
.send-button:disabled { opacity: .42; cursor: not-allowed; box-shadow: none; }
@keyframes assistantPulse { 0%, 100% { opacity: .35; transform: scale(.8); } 50% { opacity: 1; transform: scale(1.15); } }
@media (prefers-reduced-motion: reduce) {
  .streaming-dot::before { animation: none; }
  .new-chat, .wechat-composer, .mode-toggle, .voice-pad, .send-button { transition: none; }
}
</style>
