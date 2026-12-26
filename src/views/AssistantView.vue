<script setup lang="ts">
import ClassificationCard from '@/components/ClassificationCard.vue';
import ModelBrandIcon from '@/components/ModelBrandIcon.vue';
import TopBar from '@/components/TopBar.vue';
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAssistantStore } from '@/stores/assistant';
import { audioRecorderBridge } from '@/native/audioRecorderBridge';
import { getServiceRegistry } from '@/services/runtime';
import { providerForModelRecord } from '@/constants/modelPresets';
import { assistantModelWarning, modelRuntimeWarning } from '@/utils/assistantAvailability';
import type { AiConversation } from '@/types/models';

const store = useAssistantStore();
const router = useRouter();
const draft = ref('');
const voicePhase = ref<'idle' | 'starting' | 'recording' | 'transcribing'>('idle');
const speechError = ref('');
let autoStopTimer: ReturnType<typeof setTimeout> | null = null;
let disposed = false;
const searchQuery = ref('');
const visibleMessages = computed(() => {
  const keyword = searchQuery.value.trim().toLowerCase();
  if (!keyword) return store.messages;
  return store.messages.filter((message) => message.content.toLowerCase().includes(keyword));
});
const inputMode = ref<'voice' | 'keyboard'>('voice');
const chatStream = ref<HTMLElement | null>(null);
const historyOpen = ref(false);
const modelMenuOpen = ref(false);
const storeReady = ref(false);
const selectingModelId = ref<string | null>(null);
const historyLoading = ref(false);
const historyConversations = ref<AiConversation[]>([]);
const selectedModel = computed(() => store.models.find((model) => model.id === store.selectedModelId) ?? null);
const selectedProvider = computed(() => (selectedModel.value ? providerForModelRecord(selectedModel.value) : null));
const concreteModels = computed(() => store.models.flatMap((model) => {
  const provider = providerForModelRecord(model);
  const catalog = store.modelCatalogs[model.id]?.models?.length ? store.modelCatalogs[model.id]?.models ?? [] : [model.modelName];
  return [...new Set([model.modelName, ...catalog].filter(Boolean))].map((modelName) => ({
    key: `${model.id}:${modelName}`,
    providerId: model.id,
    providerName: model.name,
    modelName,
    iconId: provider?.iconId,
    isDefaultProvider: model.isDefault === 1,
    selected: model.id === store.selectedModelId && modelName === model.modelName,
    missingKey: !store.modelHasKey[model.id],
  }));
}));
const catalogRefreshing = computed(() => Object.values(store.modelCatalogs).some((catalog) => catalog.loading));
const catalogNotice = computed(() => Object.values(store.modelCatalogs)
  .map((catalog) => catalog.message)
  .find((message) => message && !message.startsWith('已从厂商更新')) ?? '');
const configurationWarning = computed(() => assistantModelWarning({
  enabledModelCount: store.models.length,
  selectedModelName: selectedModel.value?.name ?? null,
  selectedModelHasKey: Boolean(store.selectedModelId && store.modelHasKey[store.selectedModelId]),
}));
const runtimeWarning = computed(() => modelRuntimeWarning(store.error));
const assistantAlert = computed(() => (storeReady.value ? configurationWarning.value ?? runtimeWarning.value : null));
const localError = computed(() => (store.error && !runtimeWarning.value ? store.error : ''));
const aiAvailable = computed(() => storeReady.value && !configurationWarning.value);
const speechAvailable = computed(() => storeReady.value && store.speechAvailable);
const speechWarning = computed(() => (storeReady.value ? store.speechWarning : null));
const usesVoiceInput = computed(() => speechAvailable.value && inputMode.value === 'voice');
const canSend = computed(() => !usesVoiceInput.value && draft.value.trim().length > 0 && !store.streaming && voicePhase.value === 'idle');
const voiceButtonLabel = computed(() => {
  if (voicePhase.value === 'starting') return '正在准备录音…';
  if (voicePhase.value === 'recording') return '正在录音 · 点按结束';
  if (voicePhase.value === 'transcribing') return '正在识别…';
  return '点按说话';
});
const speechHint = computed(() => {
  if (!speechAvailable.value) return '';
  return store.speechSupportsLanguage
    ? `单次最长 ${store.speechMaxDurationSeconds} 秒`
    : `单次最长 ${store.speechMaxDurationSeconds} 秒 · 模型自动识别语言`;
});
const messageTimeFormatter = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const historyTimeFormatter = new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

function formatMessageTime(timestamp: number): string {
  return messageTimeFormatter.format(new Date(timestamp)).replace(/\//g, '-');
}

function formatHistoryTime(timestamp: number): string {
  return historyTimeFormatter.format(new Date(timestamp)).replace(/\//g, '-');
}

async function refreshHistory() {
  historyLoading.value = true;
  try {
    historyConversations.value = await getServiceRegistry().conversations.list();
  } catch (cause) {
    store.error = cause instanceof Error ? cause.message : '加载历史记录失败。';
  } finally {
    historyLoading.value = false;
  }
}

async function toggleHistory() {
  modelMenuOpen.value = false;
  historyOpen.value = !historyOpen.value;
  if (historyOpen.value) await refreshHistory();
}

function startNewConversation() {
  if (store.streaming) return;
  historyOpen.value = false;
  modelMenuOpen.value = false;
  draft.value = '';
  store.clearConversation();
}

async function selectConversation(id: string) {
  if (store.streaming) return;
  historyOpen.value = false;
  modelMenuOpen.value = false;
  try {
    await store.openConversation(id);
  } catch (cause) {
    store.error = cause instanceof Error ? cause.message : '打开历史会话失败。';
  }
}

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

function clearAutoStopTimer() {
  if (autoStopTimer !== null) {
    clearTimeout(autoStopTimer);
    autoStopTimer = null;
  }
}

function toggleInputMode() {
  if (store.streaming || voicePhase.value !== 'idle') return;
  if (inputMode.value === 'keyboard' && !speechAvailable.value) return;
  speechError.value = '';
  inputMode.value = inputMode.value === 'voice' ? 'keyboard' : 'voice';
}

async function beginVoice() {
  if (store.streaming || voicePhase.value !== 'idle') return;
  speechError.value = '';
  if (!speechAvailable.value) {
    speechError.value = speechWarning.value || '语音识别服务暂不可用，请先在模型配置中配置语音识别模型。';
    inputMode.value = 'keyboard';
    return;
  }
  voicePhase.value = 'starting';
  try {
    await audioRecorderBridge.start({ maxDurationSeconds: store.speechMaxDurationSeconds });
    if (disposed) {
      await audioRecorderBridge.stop().catch(() => undefined);
      return;
    }
    voicePhase.value = 'recording';
    autoStopTimer = setTimeout(() => {
      autoStopTimer = null;
      if (voicePhase.value === 'recording') void finishVoice();
    }, store.speechMaxDurationSeconds * 1000 + 350);
  } catch (cause) {
    voicePhase.value = 'idle';
    speechError.value = cause instanceof Error ? cause.message : '无法开始录音。';
  }
}

async function finishVoice() {
  if (voicePhase.value !== 'recording') return;
  clearAutoStopTimer();
  voicePhase.value = 'transcribing';
  speechError.value = '';
  try {
    const recording = await audioRecorderBridge.stop();
    const text = await getServiceRegistry().speechInput.transcribe(recording);
    const clean = text.trim();
    if (!clean) throw new Error('没有识别到说话内容，请再试一次。');
    if (disposed) return;
    draft.value = '';
    voicePhase.value = 'idle';
    // 识别文字直接作为普通用户消息进入持久化会话，再交给同一个备忘录智能体处理。
    await store.send(clean);
  } catch (cause) {
    speechError.value = cause instanceof Error ? cause.message : '语音识别失败。';
  } finally {
    if (voicePhase.value === 'transcribing') voicePhase.value = 'idle';
    clearAutoStopTimer();
  }
}

function toggleVoice() {
  if (voicePhase.value === 'recording') void finishVoice();
  else if (voicePhase.value === 'idle') void beginVoice();
}

function toggleModelMenu() {
  if (store.streaming) return;
  historyOpen.value = false;
  modelMenuOpen.value = !modelMenuOpen.value;
  if (modelMenuOpen.value) void store.refreshMissingModelCatalogs();
}

async function selectConcreteModel(choice: { key: string; providerId: string; modelName: string }) {
  if (store.streaming || selectingModelId.value) return;
  selectingModelId.value = choice.key;
  try {
    await store.selectConcreteModel(choice.providerId, choice.modelName);
    modelMenuOpen.value = false;
  } catch (cause) {
    store.error = cause instanceof Error ? cause.message : '切换模型失败。';
  } finally {
    selectingModelId.value = null;
  }
}

async function refreshModelOptions() {
  await store.refreshAllModelCatalogs();
}

function goModelSettings() {
  modelMenuOpen.value = false;
  void router.push({ name: 'settings', query: { section: 'models' } });
}

function scrollToLatest(behavior: ScrollBehavior) {
  const container = chatStream.value;
  if (container) container.scrollTo({ top: container.scrollHeight, behavior });
}

async function restoreLatestPosition() {
  await nextTick();
  // Wait one frame so flex layout and restored history have their final scrollHeight.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  scrollToLatest('auto');
}

watch(
  () => [store.conversationId, store.messages.length, store.messages.at(-1)?.content ?? '', store.pendingSuggestions.length],
  async () => {
    await nextTick();
    scrollToLatest('smooth');
  },
);
onMounted(async () => {
  await store.initialize();
  storeReady.value = true;
  if (!store.speechAvailable) inputMode.value = 'keyboard';
  await restoreLatestPosition();
});
onActivated(async () => {
  await store.initialize();
  storeReady.value = true;
  if (!store.speechAvailable && inputMode.value === 'voice' && voicePhase.value === 'idle') inputMode.value = 'keyboard';
  await restoreLatestPosition();
});
onBeforeUnmount(() => {
  disposed = true;
  clearAutoStopTimer();
  if (voicePhase.value === 'recording') {
    voicePhase.value = 'idle';
    void audioRecorderBridge.stop().catch(() => undefined);
  }
});
</script>

<template>
  <section class="page assistant-page">
    <div class="assistant-workspace">
      <div v-if="historyOpen" class="history-dismiss" @pointerdown.stop="historyOpen = false"></div>
      <Transition name="history-pop">
        <aside v-if="historyOpen" class="history-drawer" aria-label="最近会话">
          <div class="history-head">
            <div><strong>最近会话</strong><span>{{ historyConversations.length }}</span></div>
            <button type="button" aria-label="关闭历史记录" @click="historyOpen = false">×</button>
          </div>
          <div class="history-list">
            <div v-if="historyLoading" class="history-empty">正在加载…</div>
            <div v-else-if="historyConversations.length === 0" class="history-empty">还没有历史对话</div>
            <template v-else>
              <button v-for="item in historyConversations" :key="item.id" type="button" class="history-item" :class="{ active: item.id === store.conversationId }" @click="selectConversation(item.id)">
                <span class="history-dot" aria-hidden="true"></span>
                <strong class="history-title">{{ item.title }}</strong>
                <time class="history-time" :datetime="new Date(item.createdAt).toISOString()">{{ formatHistoryTime(item.createdAt) }}</time>
              </button>
            </template>
          </div>
        </aside>
      </Transition>
      <div class="assistant-main">
    <TopBar v-model="searchQuery" compact placeholder="搜索对话">
      <template #leading>
        <button type="button" class="history-toggle" :aria-expanded="historyOpen" aria-label="打开历史记录" @click="toggleHistory">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 8.8M4.5 4.8v4h4M12 8v4.3l2.8 1.7" /></svg>
        </button>
      </template>
    </TopBar>
    <header class="assistant-header">
      <div class="assistant-title-row">
        <div class="model-switcher">
          <button type="button" class="model-trigger" :aria-expanded="modelMenuOpen" aria-haspopup="listbox" :disabled="store.streaming" @click="toggleModelMenu">
            <ModelBrandIcon :icon-id="selectedProvider?.iconId" :label="selectedModel?.name ?? '模型'" :size="20" />
            <span class="model-trigger-copy">
              <strong>{{ selectedModel?.modelName ?? '未配置模型' }}</strong>
            </span>
            <svg class="model-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
          </button>
          <div v-if="modelMenuOpen" class="model-menu-layer" @click="modelMenuOpen = false"></div>
          <Transition name="model-menu-pop">
            <div v-if="modelMenuOpen" class="model-menu glass-surface" role="listbox" aria-label="切换模型" @click.stop>
              <div class="model-menu-head">
                <div><strong>选择具体模型</strong><span>{{ concreteModels.length }} 个可用</span></div>
                <button type="button" class="catalog-refresh" :disabled="catalogRefreshing" aria-label="刷新模型列表" title="刷新模型列表" @click="refreshModelOptions">
                  <svg :class="{ spinning: catalogRefreshing }" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 8a7.5 7.5 0 1 0 .4 7M19 4v4h-4" /></svg>
                </button>
              </div>
              <button v-for="choice in concreteModels" :key="choice.key" type="button" class="model-option" :class="{ active: choice.selected }" role="option" :aria-selected="choice.selected" :disabled="Boolean(selectingModelId)" @click="selectConcreteModel(choice)">
                <ModelBrandIcon :icon-id="choice.iconId" :label="choice.providerName" :size="18" />
                <span class="model-option-copy">
                  <strong>{{ choice.modelName }}</strong>
                  <small>{{ choice.providerName }}</small>
                </span>
                <span v-if="choice.isDefaultProvider" class="model-default-tag">默认</span>
                <span v-if="choice.missingKey" class="model-key-tag">未配置 Key</span>
                <svg v-if="choice.selected" class="model-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>
              </button>
              <div v-if="catalogNotice && concreteModels.length" class="catalog-notice">{{ catalogNotice }}</div>
              <div v-if="concreteModels.length === 0" class="model-menu-empty">
                <p>还没有可用模型，请先在模型配置中添加并启用。</p>
                <button type="button" class="model-settings-link" @click="goModelSettings">前往模型配置</button>
              </div>
            </div>
          </Transition>
        </div>
        <button type="button" class="new-chat" :disabled="store.streaming" @click="startNewConversation">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          <span>新对话</span>
        </button>
      </div>

    </header>

    <div v-if="assistantAlert" class="model-alert glass-surface" role="alert">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2.8 19.5A1.3 1.3 0 0 0 4 21h16a1.3 1.3 0 0 0 1.1-1.5L12 3Z" /><path d="M12 9v5M12 17.5h.01" /></svg>
      <span>{{ assistantAlert }}</span>
    </div>
    <div v-if="localError" class="error-banner glass-surface">{{ localError }}</div>

    <div ref="chatStream" class="chat-stream">
      <div class="message-list" aria-live="polite">
        <div v-if="visibleMessages.length === 0" class="empty-chat glass-surface">
          <div class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 32 32"><path d="M7 8.5A3.5 3.5 0 0 1 10.5 5h11A3.5 3.5 0 0 1 25 8.5v8a3.5 3.5 0 0 1-3.5 3.5h-7.2L9 24v-4.4A3.5 3.5 0 0 1 7 16.5v-8Z" /><path d="M12 11.5h8M12 15h5.5" /></svg>
          </div>
          <p>像微信聊天一样，直接说或输入你想记录的事。</p>
        </div>
        <div v-for="message in visibleMessages" :key="message.id" class="message-entry" :class="message.role">
          <time class="message-time" :datetime="new Date(message.createdAt).toISOString()">{{ formatMessageTime(message.createdAt) }}</time>
          <div class="message-line" :class="message.role">
            <div v-if="message.role === 'assistant'" class="mini-avatar" aria-hidden="true">AI</div>
            <div class="bubble">
              <div class="message-content">{{ message.content || '…' }}</div>
              <span v-if="message.streaming" class="streaming-dot">正在理解并校验参数…</span>
            </div>
          </div>
        </div>
      </div>

      <div v-if="store.pendingSuggestions.length" class="suggestion-list">
        <ClassificationCard v-for="id in store.pendingSuggestions" :key="id" :suggestion-id="id" @changed="store.loadPendingSuggestions()" />
      </div>

    </div>

    <div class="wechat-composer">
      <button v-if="speechAvailable" type="button" class="mode-toggle" :disabled="store.streaming || voicePhase !== 'idle'" :aria-label="inputMode === 'voice' ? '切换键盘' : '切换语音'" @click="toggleInputMode">
        <svg v-if="inputMode === 'voice'" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6" width="17" height="12" rx="2.5" /><path d="M7 10h.01M11 10h.01M15 10h.01M7.5 14h9" /></svg>
        <svg v-else viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" /></svg>
      </button>
      <div class="input-area">
        <button v-if="usesVoiceInput" type="button" class="voice-pad" :class="{ listening: voicePhase === 'recording', preparing: voicePhase === 'starting' || voicePhase === 'transcribing' }" :disabled="store.streaming || !speechAvailable || (voicePhase !== 'idle' && voicePhase !== 'recording')" :aria-pressed="voicePhase === 'recording' || voicePhase === 'starting'" @click="toggleVoice">
          {{ voiceButtonLabel }}
        </button>
        <textarea v-else v-model="draft" rows="1" :placeholder="aiAvailable ? '输入消息…' : '可先输入并留存消息；配置对话模型后由智能体处理'" @keydown="onKeydown"></textarea>
        <div v-if="speechWarning" class="speech-warning" role="alert">{{ speechWarning }}</div>
        <div v-else-if="usesVoiceInput && speechHint && voicePhase === 'idle' && !speechError" class="speech-hint">{{ speechHint }}</div>
        <div v-if="speechError" class="speech-error">{{ speechError }}</div>
      </div>
      <button type="button" class="send-button" :disabled="!store.streaming && !canSend" @click="store.streaming ? store.stop() : send()">
        {{ store.streaming ? '停止' : '发送' }}
      </button>
    </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.assistant-page {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  min-height: 0;
  padding-top: calc(var(--safe-top) + 14px);
  padding-bottom: var(--nav-clearance);
  overflow: hidden;
}
.assistant-workspace { position: relative; display: flex; flex: 1 1 auto; width: 100%; min-width: 0; min-height: 0; }
.assistant-main { display: flex; flex: 1 1 auto; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; }
.assistant-header { position: relative; z-index: 44; flex: none; margin-bottom: 10px; }
.assistant-title-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.history-toggle {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 1px solid var(--glass-border);
  border-radius: 14px;
  background: var(--glass-bg);
  box-shadow: var(--glass-shadow);
  color: var(--color-ink);
  cursor: pointer;
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  transition: transform .16s ease, background .16s ease;
}
.history-toggle:active { transform: scale(.94); }
.history-toggle svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.model-switcher { position: relative; z-index: 50; flex: 1; min-width: 0; max-width: min(62vw, 240px); }
.model-trigger {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  min-width: 0;
  min-height: 30px;
  padding: 2px 7px 2px 3px;
  border: 1px solid var(--glass-border);
  border-radius: 11px;
  background: var(--glass-bg);
  box-shadow: var(--glass-shadow);
  color: var(--color-ink);
  cursor: pointer;
  text-align: left;
  backdrop-filter: blur(var(--glass-blur)) saturate(140%);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(140%);
  transition: transform .16s ease, border-color .16s ease, background .16s ease;
}
.model-trigger:active { transform: scale(.975); }
.model-trigger:disabled { opacity: .58; cursor: not-allowed; }
.model-trigger-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; align-items: flex-start; gap: 1px; }
.model-trigger-copy strong { display: block; width: 100%; overflow: hidden; color: var(--color-ink); font-size: 11.5px; font-weight: 650; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
.model-chevron { flex: none; width: 12px; height: 12px; fill: none; stroke: var(--color-muted); stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.model-menu-layer { position: fixed; inset: 0; z-index: 45; background: transparent; }
.model-menu { position: absolute; top: calc(100% + 5px); left: 0; z-index: 46; width: min(78vw, 248px); max-height: min(34vh, 190px); max-height: min(34dvh, 190px); padding: 4px; overflow-y: auto; overscroll-behavior: contain; border-radius: 14px !important; background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 52%, #eaf8f7 100%) !important; box-shadow: var(--glass-shadow-float); backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
[data-theme="dark"] .model-menu { background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%) !important; }
.model-menu-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 3px 4px 4px 6px; }
.model-menu-head > div { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.model-menu-head strong { color: var(--color-ink); font-size: 11px; font-weight: 650; }
.model-menu-head span { color: var(--color-muted); font-size: 8.5px; white-space: nowrap; }
.catalog-refresh { display: grid; place-items: center; flex: none; width: 22px; height: 22px; padding: 0; border: 1px solid var(--glass-border); border-radius: 7px; background: var(--control-bg); color: var(--accent); cursor: pointer; }
.catalog-refresh:disabled { cursor: wait; opacity: .68; }
.catalog-refresh svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.catalog-refresh svg.spinning { animation: catalogSpin .75s linear infinite; }
@keyframes catalogSpin { to { transform: rotate(360deg); } }
.model-option { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 30px; padding: 3px 6px; border: 1px solid transparent; border-radius: 9px; background: transparent; color: var(--color-ink); text-align: left; cursor: pointer; transition: background .15s ease, border-color .15s ease; }
.model-option:hover { background: var(--surface-tint); }
.model-option.active { border-color: rgba(79, 110, 247, .24); background: rgba(79, 110, 247, .1); }
.model-option:disabled { opacity: .62; cursor: wait; }
.model-option-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 1px; }
.model-option-copy strong, .model-option-copy small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.model-option-copy strong { font-size: 11px; font-weight: 650; line-height: 1.25; }
.model-option-copy small { color: var(--color-muted); font-size: 8.5px; line-height: 1.2; }
.model-default-tag { flex: none; padding: 0 4px; border-radius: 999px; background: rgba(79, 110, 247, .12); color: var(--accent); font-size: 7.5px; font-weight: 650; }
.model-key-tag { flex: none; padding: 0 4px; border-radius: 999px; background: var(--danger-surface); color: var(--danger-ink); font-size: 7.5px; font-weight: 650; }
.model-check { flex: none; width: 14px; height: 14px; fill: none; stroke: var(--accent); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.catalog-notice { margin: 3px 1px 1px; padding: 4px 6px; border-radius: 7px; background: var(--surface-tint); color: var(--color-muted); font-size: 8.5px; line-height: 1.4; word-break: break-word; }
.model-menu-empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 18px 14px 14px; text-align: center; }
.model-menu-empty p { margin: 0; color: var(--color-muted); font-size: 12px; line-height: 1.55; }
.model-settings-link { border: 1px solid var(--glass-border); border-radius: 999px; padding: 7px 13px; background: var(--control-bg); color: var(--accent); font-size: 12px; font-weight: 600; cursor: pointer; }
.model-menu-pop-enter-active, .model-menu-pop-leave-active { transition: opacity .15s ease, transform .17s ease; transform-origin: top left; }
.model-menu-pop-enter-from, .model-menu-pop-leave-to { opacity: 0; transform: translateY(-6px) scale(.98); }
.new-chat {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 32px;
  padding: 5px 11px;
  border: 1px solid var(--glass-border);
  border-radius: 999px;
  background: var(--glass-bg);
  box-shadow: var(--glass-shadow);
  color: var(--accent);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  backdrop-filter: blur(18px) saturate(140%);
  -webkit-backdrop-filter: blur(18px) saturate(140%);
  transition: transform .16s ease, background .16s ease;
}
.new-chat svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
.new-chat:disabled { opacity: .5; cursor: not-allowed; }
.new-chat:active { transform: scale(.96); }
.history-drawer {
  position: absolute;
  z-index: 52;
  inset: 0 auto 0 0;
  display: flex;
  flex: none;
  flex-direction: column;
  width: min(72%, 304px);
  min-width: 0;
  height: 100%;
  overflow: hidden;
  border-right: 1px solid var(--glass-border);
  border-radius: 0 20px 20px 0;
  background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 52%, #eaf8f7 100%);
  box-shadow: 12px 0 34px rgba(38, 52, 96, .18);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
[data-theme="dark"] .history-drawer { background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%); box-shadow: 12px 0 34px rgba(0, 0, 0, .38); }
.history-dismiss { position: fixed; inset: 0; z-index: 51; background: transparent; pointer-events: auto; touch-action: none; }
.history-head { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 8px; min-height: 46px; padding: 7px 8px 6px 12px; border-bottom: 1px solid var(--separator); }
.history-head > div { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.history-head strong { color: var(--color-ink); font-size: 13px; font-weight: 650; white-space: nowrap; }
.history-head span { color: var(--color-muted); font-size: 12px; }
.history-head button { display: grid; place-items: center; flex: none; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 9px; background: transparent; color: var(--color-muted); font-size: 20px; line-height: 1; cursor: pointer; }
.history-head button:active { background: var(--control-bg); }
.history-list { display: flex; flex: 1; flex-direction: column; gap: 1px; min-height: 0; padding: 5px 6px 8px; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
.history-item { display: flex; flex: none; align-items: center; gap: 7px; width: 100%; min-height: 38px; padding: 7px 7px; border: 0; border-radius: 10px; background: transparent; color: var(--color-ink); text-align: left; cursor: pointer; transition: background .15s ease; }
.history-item:hover { background: var(--surface-tint); }
.history-item.active { background: rgba(79, 110, 247, .11); }
.history-dot { flex: none; width: 5px; height: 5px; border-radius: 50%; background: var(--color-line); }
.history-item.active .history-dot { background: var(--accent); box-shadow: 0 0 0 3px rgba(79, 110, 247, .12); }
.history-title { flex: 1; min-width: 0; overflow: hidden; font-size: 12px; font-weight: 550; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.history-time { flex: none; color: var(--color-muted); font-size: 9.5px; line-height: 1.2; white-space: nowrap; }
.history-empty { padding: 26px 8px; color: var(--color-muted); font-size: 11.5px; text-align: center; }
.history-pop-enter-active, .history-pop-leave-active { transition: transform .2s cubic-bezier(.2, .8, .2, 1), opacity .16s ease; }
.history-pop-enter-from, .history-pop-leave-to { opacity: 0; transform: translateX(-16px) scale(.985); }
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
.model-alert { display: flex; flex: none; align-items: flex-start; gap: 8px; margin-bottom: 10px; padding: 10px 12px; border: 1px solid rgba(220, 38, 38, .24); border-radius: 15px; background: var(--danger-surface); color: var(--danger-ink); font-size: 12px; font-weight: 550; line-height: 1.55; box-shadow: var(--glass-shadow); }
.model-alert svg { flex: none; width: 17px; height: 17px; margin-top: 1px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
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
.message-entry { display: flex; flex-direction: column; gap: 4px; }
.message-entry.user { align-items: flex-end; }
.message-entry.assistant { align-items: flex-start; }
.message-time { padding: 0 4px; color: var(--color-muted); font-size: 10.5px; line-height: 1.3; opacity: .82; }
.message-line { display: flex; align-items: flex-end; gap: 8px; width: 100%; }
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
.mode-toggle:disabled { opacity: .42; cursor: not-allowed; transform: none; }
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
.voice-pad.listening { border-color: rgba(79,140,255,.42); background: rgba(79,140,255,.13); color: var(--accent); }
.voice-pad.preparing { border-color: rgba(79,140,255,.28); color: var(--accent); opacity: .86; }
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
  background-image: none;
  color: var(--color-ink);
  font: inherit;
  line-height: 1.45;
  resize: none;
  box-shadow: none;
  -webkit-appearance: none;
  appearance: none;
  -webkit-tap-highlight-color: transparent;
  transition: border-color .16s ease;
}
.input-area textarea:focus,
.input-area textarea:focus-visible { border-color: rgba(79, 110, 247, .4); outline: 0 !important; box-shadow: none !important; }
.input-area textarea:disabled { opacity: .68; cursor: not-allowed; }
.speech-hint { margin-top: 4px; padding: 0 3px; color: var(--color-muted); font-size: 9.5px; line-height: 1.4; }
.speech-warning { margin-top: 5px; padding: 0 3px; color: var(--danger-ink); font-size: 10.5px; font-weight: 550; line-height: 1.5; }
.speech-error { margin-top: 4px; padding: 0 2px; color: var(--danger-ink); font-size: 10.5px; line-height: 1.45; }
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
  .catalog-refresh svg.spinning { animation: none; }
  .new-chat, .wechat-composer, .mode-toggle, .voice-pad, .send-button, .model-trigger, .model-menu-pop-enter-active, .model-menu-pop-leave-active, .history-pop-enter-active, .history-pop-leave-active { transition: none; }
}
</style>
