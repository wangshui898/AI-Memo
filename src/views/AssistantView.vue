<script setup lang="ts">
import ClassificationCard from '@/components/ClassificationCard.vue';
import AssistantActionCard from '@/components/AssistantActionCard.vue';
import AssistantCandidateCard from '@/components/AssistantCandidateCard.vue';
import HistoryClearButton from '@/components/HistoryClearButton.vue';
import HistoryDeleteButton from '@/components/HistoryDeleteButton.vue';
import ModelBrandIcon from '@/components/ModelBrandIcon.vue';
import TopBar from '@/components/TopBar.vue';
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAssistantStore, type UiChatMessage } from '@/stores/assistant';
import { useUiStore } from '@/stores/ui';
import { audioRecorderBridge } from '@/native/audioRecorderBridge';
import { getServiceRegistry } from '@/services/runtime';
import { providerForModelRecord } from '@/constants/modelPresets';
import { ASSISTANT_UNDO_VISIBLE_MS, isAssistantUndoVisible } from '@/utils/assistantUndo';
import { assistantModelWarning, modelRuntimeWarning } from '@/utils/assistantAvailability';
import { setBackHandler } from '@/utils/backHandler';
import type { AiConversation } from '@/types/models';

const store = useAssistantStore();
const ui = useUiStore();
const router = useRouter();
const draft = ref('');
const composerInputRef = ref<HTMLInputElement | null>(null);
const assistantViewportHeight = ref(typeof window === 'undefined' ? 0 : Math.max(1, Math.round(window.visualViewport?.height ?? window.innerHeight)));
const composerFocused = ref(false);
let keyboardBottomFrame: number | null = null;
let keyboardBottomTimers: number[] = [];
const voicePhase = ref<'idle' | 'starting' | 'recording' | 'transcribing'>('idle');
const speechError = ref('');
let autoStopTimer: ReturnType<typeof setTimeout> | null = null;
let speechNoticeTimer: ReturnType<typeof setTimeout> | null = null;
let disposed = false;
const searchQuery = ref('');
const visibleMessages = computed(() => {
  const keyword = searchQuery.value.trim().toLowerCase();
  if (!keyword) return store.messages;
  return store.messages.filter((message) => message.content.toLowerCase().includes(keyword));
});
const chatStream = ref<HTMLElement | null>(null);
const historyOpen = ref(false);
const modelMenuOpen = ref(false);
const storeReady = ref(false);
const undoClock = ref(Date.now());
let undoExpiryTimer: number | null = null;
let disposeBack: (() => void) | null = null;
const selectingModelId = ref<string | null>(null);
const historyLoading = ref(false);
const historyConversations = ref<AiConversation[]>([]);
const historyMutating = ref(false);
const historyClearing = ref(false);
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
const canSend = computed(() => draft.value.trim().length > 0 && !store.streaming && voicePhase.value === 'idle');
const composerPlaceholder = computed(() => {
  if (voicePhase.value === 'starting') return '正在准备录音…';
  if (voicePhase.value === 'recording') return '正在录音，点按麦克风结束';
  if (voicePhase.value === 'transcribing') return '正在识别语音…';
  return aiAvailable.value ? '输入消息…' : '可先输入并留存消息；配置对话模型后由智能体处理';
});
const voiceAriaLabel = computed(() => {
  if (voicePhase.value === 'recording') return '结束录音并识别';
  if (voicePhase.value === 'starting') return '正在准备录音';
  if (voicePhase.value === 'transcribing') return '正在识别语音';
  return '语音输入';
});
const latestPendingUpdate = computed(() =>
  [...store.messages].reverse().find((message) => message.role === 'assistant' && message.card?.action === 'update' && message.card.feedback === 'pending') ?? null,
);
const actionableActionCardId = computed(() => {
  const message = latestPendingUpdate.value;
  return message && isAssistantUndoVisible(message.card, undoClock.value, store.streaming) ? message.id : null;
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

async function removeHistoryConversation(item: AiConversation) {
  if (store.streaming || historyMutating.value) return;
  historyMutating.value = true;
  try {
    if (!(await ui.confirm({
      title: '删除对话记录',
      message: `确定删除历史对话“${item.title}”吗？只删除这段对话，不会删除已创建的备忘录或便签。`,
      confirmText: '删除',
      danger: true,
    }))) return;
    await getServiceRegistry().conversations.remove(item.id);
    historyConversations.value = historyConversations.value.filter((conversation) => conversation.id !== item.id);
    if (item.id === store.conversationId) store.clearConversation();
  } catch (cause) {
    store.error = cause instanceof Error ? cause.message : '删除历史对话失败。';
  } finally {
    historyMutating.value = false;
  }
}

async function clearHistoryConversations() {
  if (store.streaming || historyMutating.value || historyConversations.value.length === 0) return;
  historyMutating.value = true;
  try {
    if (!(await ui.confirm({
      title: '清空对话记录',
      message: '确定清空全部历史对话吗？只删除对话记录，不会删除已创建的备忘录或便签。',
      confirmText: '清空记录',
      danger: true,
    }))) return;
    historyClearing.value = true;
    await getServiceRegistry().conversations.clear();
    historyConversations.value = [];
    store.clearConversation();
  } catch (cause) {
    store.error = cause instanceof Error ? cause.message : '清空历史对话失败。';
  } finally {
    historyClearing.value = false;
    historyMutating.value = false;
  }
}

async function send() {
  if (!canSend.value) return;
  // 与备忘录自然语言输入一致：提交时主动失焦收起输入法，避免移动端第一次点发送只收键盘。
  composerInputRef.value?.blur();
  if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  clearSpeechNotice();
  const text = draft.value;
  draft.value = '';
  await store.send(text);
}

function onSendPointerDown(event: PointerEvent) {
  if (store.streaming || !canSend.value) return;
  event.preventDefault();
  event.stopPropagation();
  void send();
}

function onSendClick() {
  if (store.streaming) store.stop();
  else void send();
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

function clearSpeechNotice() {
  speechError.value = '';
  if (speechNoticeTimer !== null) {
    clearTimeout(speechNoticeTimer);
    speechNoticeTimer = null;
  }
}

function showSpeechNotice(message: string) {
  if (disposed) return;
  speechError.value = message;
  if (speechNoticeTimer !== null) clearTimeout(speechNoticeTimer);
  speechNoticeTimer = setTimeout(() => {
    speechNoticeTimer = null;
    speechError.value = '';
  }, 4500);
}

function onDraftInput() {
  if (speechError.value) clearSpeechNotice();
}

function sendCorrection() {
  if (!actionableActionCardId.value || store.streaming) return;
  clearSpeechNotice();
  void store.send('撤回本次修改');
}

function candidateSelectionLabel(card: NonNullable<UiChatMessage['candidateCard']>, indexes: number[]): string {
  const isAll = card.options.length > 1 && indexes.length === card.options.length;
  if (isAll) return card.verb === 'delete' ? '全部取消' : card.verb === 'restore' ? '全部恢复' : '全部修改';
  return `选择第 ${indexes.join('、')} 条`;
}

function onCandidateSelect(message: UiChatMessage, indexes: number[]) {
  if (!message.candidateCard || store.streaming) return;
  clearSpeechNotice();
  const card = message.candidateCard;
  void store.applyCandidateSelection(card.operationId, indexes, candidateSelectionLabel(card, indexes));
}

async function beginVoice() {
  if (store.streaming || voicePhase.value !== 'idle') return;
  clearSpeechNotice();
  if (!speechAvailable.value) {
    showSpeechNotice(speechWarning.value || '尚未配置语音识别模型，语音输入暂不可用；当前可使用键盘输入。');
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
    showSpeechNotice(cause instanceof Error ? cause.message : '无法开始录音。');
  }
}

async function finishVoice() {
  if (voicePhase.value !== 'recording') return;
  clearAutoStopTimer();
  voicePhase.value = 'transcribing';
  clearSpeechNotice();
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
    showSpeechNotice(cause instanceof Error ? cause.message : '语音识别失败。');
  } finally {
    if (voicePhase.value === 'transcribing') voicePhase.value = 'idle';
    clearAutoStopTimer();
  }
}

function toggleVoice() {
  if (store.streaming) return;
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

watch(
  () => [latestPendingUpdate.value?.id ?? null, latestPendingUpdate.value?.card?.occurredAt ?? 0, store.streaming] as const,
  () => {
    if (undoExpiryTimer !== null) window.clearTimeout(undoExpiryTimer);
    undoExpiryTimer = null;
    undoClock.value = Date.now();
    const card = latestPendingUpdate.value?.card;
    if (store.streaming || !card || !isAssistantUndoVisible(card, undoClock.value)) return;
    const remaining = card.occurredAt + ASSISTANT_UNDO_VISIBLE_MS - undoClock.value;
    undoExpiryTimer = window.setTimeout(() => {
      undoExpiryTimer = null;
      undoClock.value = Date.now();
    }, Math.max(1, remaining + 20));
  },
  { immediate: true },
);

function syncAssistantViewportHeight() {
  const height = window.visualViewport?.height ?? window.innerHeight;
  if (Number.isFinite(height) && height > 0) assistantViewportHeight.value = Math.round(height);
}

function clearKeyboardBottomTimers() {
  for (const timer of keyboardBottomTimers) window.clearTimeout(timer);
  keyboardBottomTimers = [];
}

function keepLatestMessageAboveKeyboard(delay = 0) {
  const run = () => { void restoreLatestPosition(); };
  if (delay > 0 && typeof window !== 'undefined') {
    const timer = window.setTimeout(run, delay);
    keyboardBottomTimers.push(timer);
    return;
  }
  void restoreLatestPosition();
}

function onAssistantViewportChange() {
  syncAssistantViewportHeight();
  if (keyboardBottomFrame !== null) window.cancelAnimationFrame(keyboardBottomFrame);
  keyboardBottomFrame = window.requestAnimationFrame(() => {
    keyboardBottomFrame = null;
    if (composerFocused.value || document.documentElement.classList.contains('keyboard-open')) keepLatestMessageAboveKeyboard();
  });
}

function onComposerFocus() {
  composerFocused.value = true;
  syncAssistantViewportHeight();
  clearKeyboardBottomTimers();
  keepLatestMessageAboveKeyboard();
  // Some Android WebViews update visualViewport in several steps while the IME animates in.
  keepLatestMessageAboveKeyboard(90);
  keepLatestMessageAboveKeyboard(220);
  keepLatestMessageAboveKeyboard(360);
}

function onComposerBlur() {
  composerFocused.value = false;
  clearKeyboardBottomTimers();
  syncAssistantViewportHeight();
}

async function restoreLatestPosition() {
  await nextTick();
  // Wait one frame so flex layout and restored history have their final scrollHeight.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  scrollToLatest('auto');
}

watch(
  () => [
    store.conversationId,
    store.messages.length,
    store.messages.at(-1)?.content ?? '',
    store.messages.at(-1)?.streaming ?? false,
    store.streaming,
    actionableActionCardId.value,
    store.pendingSuggestions.length,
  ],
  async () => {
    // 修改卡在请求结束后才显示确认/撤销，footer 会让滚动内容突然增高；
    // 此时再按最终高度贴底，避免按钮落在输入条下方。
    if (!store.streaming && actionableActionCardId.value) {
      await restoreLatestPosition();
      return;
    }
    await nextTick();
    scrollToLatest('smooth');
  },
);
onMounted(async () => {
  disposeBack = setBackHandler(() => {
    if (historyOpen.value) { historyOpen.value = false; return true; }
    if (modelMenuOpen.value) { modelMenuOpen.value = false; return true; }
    return false;
  });
  syncAssistantViewportHeight();
  window.visualViewport?.addEventListener('resize', onAssistantViewportChange);
  window.addEventListener('resize', onAssistantViewportChange);
  await store.initialize();
  storeReady.value = true;
  await restoreLatestPosition();
});
onActivated(async () => {
  syncAssistantViewportHeight();
  await store.initialize();
  storeReady.value = true;
  await restoreLatestPosition();
});
onBeforeUnmount(() => {
  disposed = true;
  disposeBack?.();
  window.visualViewport?.removeEventListener('resize', onAssistantViewportChange);
  window.removeEventListener('resize', onAssistantViewportChange);
  if (keyboardBottomFrame !== null) window.cancelAnimationFrame(keyboardBottomFrame);
  keyboardBottomFrame = null;
  clearKeyboardBottomTimers();
  if (undoExpiryTimer !== null) window.clearTimeout(undoExpiryTimer);
  undoExpiryTimer = null;
  clearAutoStopTimer();
  clearSpeechNotice();
  if (voicePhase.value === 'recording') {
    voicePhase.value = 'idle';
    void audioRecorderBridge.stop().catch(() => undefined);
  }
});
</script>

<template>
  <section class="page assistant-page" :style="assistantViewportHeight > 0 ? { height: `${assistantViewportHeight}px` } : undefined">
    <div class="assistant-workspace">
      <div v-if="historyOpen" class="history-dismiss" aria-hidden="true" @pointerdown.stop @click.prevent.stop="historyOpen = false"></div>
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
              <div v-for="item in historyConversations" :key="item.id" class="history-item" :class="{ active: item.id === store.conversationId }">
                <button type="button" class="history-open" @click="selectConversation(item.id)">
                  <span class="history-dot" aria-hidden="true"></span>
                  <strong class="history-title">{{ item.title }}</strong>
                  <time class="history-time" :datetime="new Date(item.createdAt).toISOString()">{{ formatHistoryTime(item.createdAt) }}</time>
                </button>
                <HistoryDeleteButton
                  :label="`删除对话：${item.title}`"
                  :disabled="store.streaming || historyMutating"
                  @delete="removeHistoryConversation(item)"
                />
              </div>
            </template>
          </div>
          <HistoryClearButton
            :busy="historyClearing"
            :disabled="store.streaming || historyMutating || historyConversations.length === 0"
            @clear="clearHistoryConversations"
          />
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
          <div class="message-line" :class="[message.role, { 'with-card': Boolean(message.card || message.candidateCard) }]">
            <div v-if="message.role === 'assistant'" class="mini-avatar" aria-hidden="true">AI</div>
            <AssistantActionCard
              v-if="message.role === 'assistant' && message.card"
              :card="message.card"
              :show-feedback-actions="message.id === actionableActionCardId"
              :feedback-busy="store.streaming"
              @undo="sendCorrection"
            />
            <AssistantCandidateCard
              v-else-if="message.role === 'assistant' && message.candidateCard"
              :card="message.candidateCard"
              :busy="store.streaming"
              @select="(indexes: number[]) => onCandidateSelect(message, indexes)"
            />
            <div v-else class="bubble">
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
      <div class="input-area" :class="{ recording: voicePhase === 'recording', preparing: voicePhase === 'starting' || voicePhase === 'transcribing' }">
        <button type="button" class="composer-voice" :class="{ listening: voicePhase === 'recording', preparing: voicePhase === 'starting' || voicePhase === 'transcribing' }" :disabled="store.streaming || voicePhase === 'starting' || voicePhase === 'transcribing'" :aria-label="voiceAriaLabel" :aria-pressed="voicePhase === 'recording' || voicePhase === 'starting'" @click="toggleVoice">
          <svg v-if="voicePhase === 'recording'" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2" /></svg>
          <svg v-else viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" /></svg>
        </button>
        <input ref="composerInputRef" v-model="draft" class="composer-input" type="text" maxlength="2000" enterkeyhint="send" autocomplete="off" :disabled="voicePhase !== 'idle'" :placeholder="composerPlaceholder" @input="onDraftInput" @keydown="onKeydown" @focus="onComposerFocus" @blur="onComposerBlur" />
        <button type="button" class="send-button" :disabled="!store.streaming && !canSend" @pointerdown="onSendPointerDown" @click="onSendClick">
          {{ store.streaming ? '停止' : '发送' }}
        </button>
      </div>
      <Transition name="composer-notice">
        <div v-if="speechError" class="composer-notice" role="alert">{{ speechError }}</div>
      </Transition>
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
.model-trigger-copy strong { display: block; width: 100%; overflow: hidden; color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 650; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
.model-chevron { flex: none; width: 12px; height: 12px; fill: none; stroke: var(--color-muted); stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.model-menu-layer { position: fixed; inset: 0; z-index: 45; background: transparent; }
.model-menu { position: absolute; top: calc(100% + 5px); left: 0; z-index: 46; width: min(78vw, 248px); max-height: min(34vh, 190px); max-height: min(34dvh, 190px); padding: 4px; overflow-y: auto; overscroll-behavior: contain; border-radius: 14px !important; background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 52%, #eaf8f7 100%) !important; box-shadow: var(--glass-shadow-float); backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
[data-theme="dark"] .model-menu { background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%) !important; }
.model-menu-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 3px 4px 4px 6px; }
.model-menu-head > div { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.model-menu-head strong { color: var(--color-ink); font-size: calc(11px * var(--font-scale-caption)); font-weight: 650; }
.model-menu-head span { color: var(--color-muted); font-size: calc(8.5px * var(--font-scale-caption)); white-space: nowrap; }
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
.model-option-copy strong { font-size: calc(11px * var(--font-scale-caption)); font-weight: 650; line-height: 1.25; }
.model-option-copy small { color: var(--color-muted); font-size: calc(8.5px * var(--font-scale-caption)); line-height: 1.2; }
.model-default-tag { flex: none; padding: 0 4px; border-radius: 999px; background: rgba(79, 110, 247, .12); color: var(--accent); font-size: calc(7.5px * var(--font-scale-caption)); font-weight: 650; }
.model-key-tag { flex: none; padding: 0 4px; border-radius: 999px; background: var(--danger-surface); color: var(--danger-ink); font-size: calc(7.5px * var(--font-scale-caption)); font-weight: 650; }
.model-check { flex: none; width: 14px; height: 14px; fill: none; stroke: var(--accent); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.catalog-notice { margin: 3px 1px 1px; padding: 4px 6px; border-radius: 7px; background: var(--surface-tint); color: var(--color-muted); font-size: calc(8.5px * var(--font-scale-caption)); line-height: 1.4; word-break: break-word; }
.model-menu-empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 18px 14px 14px; text-align: center; }
.model-menu-empty p { margin: 0; color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); line-height: 1.55; }
.model-settings-link { border: 1px solid var(--glass-border); border-radius: 999px; padding: 7px 13px; background: var(--control-bg); color: var(--accent); font-size: calc(12px * var(--font-scale-control)); font-weight: 600; cursor: pointer; }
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
  font-size: calc(12px * var(--font-scale-control));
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
.history-head strong { color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); font-weight: 650; white-space: nowrap; }
.history-head span { color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); }
.history-head button { display: grid; place-items: center; flex: none; width: 28px; min-height: 28px; height: auto; padding: 0; border: 0; border-radius: 9px; background: transparent; color: var(--color-muted); font-size: calc(20px * var(--font-scale-title)); line-height: 1; cursor: pointer; }
.history-head button:active { background: var(--control-bg); }
.history-list { display: flex; flex: 1; flex-direction: column; gap: 1px; min-height: 0; padding: 5px 6px 8px; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
.history-item { display: flex; flex: none; align-items: center; width: 100%; min-height: 38px; border-radius: 10px; transition: background .15s ease; }
.history-item:hover { background: var(--surface-tint); }
.history-item.active { background: rgba(79, 110, 247, .11); }
.history-open { display: flex; flex: 1; align-items: center; gap: 7px; min-width: 0; min-height: 38px; padding: 7px 1px 7px 7px; border: 0; background: transparent; color: var(--color-ink); text-align: left; cursor: pointer; }
.history-open:active { opacity: .72; }
.history-dot { flex: none; width: 5px; height: 5px; border-radius: 50%; background: var(--color-line); }
.history-item.active .history-dot { background: var(--accent); box-shadow: 0 0 0 3px rgba(79, 110, 247, .12); }
.history-title { flex: 1; min-width: 0; overflow: hidden; font-size: calc(12px * var(--font-scale-control)); font-weight: 550; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.history-time { flex: none; color: var(--color-muted); font-size: calc(9.5px * var(--font-scale-caption)); line-height: 1.2; white-space: nowrap; }
.history-empty { padding: 26px 8px; color: var(--color-muted); font-size: calc(11.5px * var(--font-scale-control)); text-align: center; }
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
  font-size: calc(11.5px * var(--font-scale-control));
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
.model-alert { display: flex; flex: none; align-items: flex-start; gap: 8px; margin-bottom: 10px; padding: 10px 12px; border: 1px solid rgba(220, 38, 38, .24); border-radius: 15px; background: var(--danger-surface); color: var(--danger-ink); font-size: calc(12px * var(--font-scale-control)); font-weight: 550; line-height: 1.55; box-shadow: var(--glass-shadow); }
.model-alert svg { flex: none; width: 17px; height: 17px; margin-top: 1px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.error-banner { flex: none; margin-bottom: 10px; padding: 9px 12px; border-radius: 15px; font-size: calc(12px * var(--font-scale-control)); }

.chat-stream {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 4px 2px 28px;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-padding-bottom: 30px;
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
.empty-chat p { margin: 0; font-size: calc(13.5px * var(--font-scale-control)); line-height: 1.65; }
.message-entry { display: flex; flex-direction: column; gap: 4px; }
.message-entry.user { align-items: flex-end; }
.message-entry.assistant { align-items: flex-start; }
.message-time { padding: 0 4px; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.3; opacity: .82; }
.message-line { display: flex; align-items: flex-end; gap: 8px; width: 100%; }
.message-line.user { justify-content: flex-end; }
.message-line.assistant { justify-content: flex-start; }
.message-line.assistant.with-card { align-items: flex-start; }
.mini-avatar {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 32px;
  min-height: 32px; height: auto;
  border: 1px solid rgba(255, 255, 255, .46);
  border-radius: 12px;
  background: linear-gradient(145deg, #5d8cff, #7969f3);
  box-shadow: 0 6px 16px rgba(79, 110, 247, .24);
  color: #fff;
  font-size: calc(10.5px * var(--font-scale-caption));
  font-weight: 700;
  letter-spacing: .2px;
}
.bubble { max-width: min(80%, 560px); padding: 10px 14px; border-radius: 20px; font-size: calc(14.5px * var(--font-scale-body)); line-height: 1.65; word-break: break-word; }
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
.streaming-dot { display: flex; align-items: center; gap: 6px; margin-top: 5px; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); }
.streaming-dot::before { width: 5px; height: 5px; border-radius: 50%; background: var(--accent); animation: assistantPulse 1.2s ease-in-out infinite; content: ""; }
.suggestion-list { display: flex; flex: none; flex-direction: column; gap: 10px; }
.confirm-card { flex: none; margin: 0; padding: 14px 15px; border-radius: 20px !important; }
.confirm-title { display: flex; align-items: center; gap: 7px; margin-bottom: 9px; color: #b45309; font-size: calc(13px * var(--font-scale-control)); font-weight: 700; }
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
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: calc(12px * var(--font-scale-control));
  line-height: 1.55;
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
  font-size: calc(12.5px * var(--font-scale-control));
  font-weight: 600;
  cursor: pointer;
  transition: transform .15s ease, opacity .15s ease;
}
.wx-small-btn:active { transform: scale(.97); }
.wx-small-btn:disabled { opacity: .5; cursor: not-allowed; }
.wx-small-btn.danger { border-color: transparent; background: var(--danger); box-shadow: 0 6px 14px rgba(224, 98, 107, .18); color: #fff; }
[data-theme="dark"] .confirm-title { color: #f2b96f; }

.wechat-composer {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  padding: 6px;
  border: 1px solid var(--glass-border);
  border-radius: 22px;
  background: var(--glass-bg-strong);
  box-shadow: none !important;
  filter: none;
  backdrop-filter: blur(calc(var(--glass-blur) + 4px)) saturate(150%);
  -webkit-backdrop-filter: blur(calc(var(--glass-blur) + 4px)) saturate(150%);
}
.wechat-composer:focus-within { border-color: rgba(79, 110, 247, .3); }
.input-area {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 5px;
  width: 100%;
  min-width: 0;
}
.composer-voice {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 50%;
  background: var(--control-bg);
  box-shadow: none;
  color: var(--color-muted);
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
  -webkit-tap-highlight-color: transparent;
  transition: transform .16s ease, background .16s ease, color .16s ease, opacity .16s ease;
}
.composer-voice:active { transform: scale(.94); }
.composer-voice.listening { background: rgba(79, 140, 255, .15); color: var(--accent); animation: composerVoicePulse 1.05s ease-in-out infinite; }
.composer-voice.preparing { color: var(--accent); opacity: .7; }
.composer-voice:disabled { opacity: .45; cursor: not-allowed; transform: none; }
.composer-voice svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.composer-input {
  flex: 1;
  width: auto;
  min-width: 0;
  min-height: 40px; height: auto;
  padding: 0 5px;
  border: 0;
  outline: 0;
  background: transparent;
  background-image: none;
  color: var(--color-ink);
  font: inherit;
  font-size: calc(14px * var(--font-scale-body));
  line-height: 40px;
  caret-color: var(--accent);
  box-shadow: none !important;
  -webkit-appearance: none;
  appearance: none;
  -webkit-tap-highlight-color: transparent;
  text-overflow: ellipsis;
}
.composer-input:focus,
.composer-input:focus-visible { outline: 0 !important; box-shadow: none !important; }
.composer-input:disabled { cursor: default; opacity: 1; -webkit-text-fill-color: var(--color-muted); }
.composer-input::placeholder { color: var(--color-muted); opacity: .78; }
.send-button {
  flex: 0 0 auto;
  min-width: 56px;
  min-height: 38px; height: auto;
  padding: 0 12px;
  border: 0;
  border-radius: 13px;
  background: var(--accent);
  box-shadow: none;
  color: #fff;
  font-size: calc(13px * var(--font-scale-control));
  font-weight: 650;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
  transition: transform .16s ease, opacity .16s ease;
}
.send-button:active { transform: scale(.96); }
.send-button:disabled { opacity: .42; cursor: not-allowed; }
.composer-notice {
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  left: 0;
  z-index: 3;
  padding: 8px 11px;
  border: 1px solid rgba(224, 98, 107, .26);
  border-radius: 13px;
  background: var(--danger-surface);
  color: var(--danger-ink);
  font-size: calc(11.5px * var(--font-scale-control));
  font-weight: 550;
  line-height: 1.5;
  pointer-events: none;
}
.composer-notice-enter-active, .composer-notice-leave-active { transition: opacity .16s ease, transform .16s ease; }
.composer-notice-enter-from, .composer-notice-leave-to { opacity: 0; transform: translateY(5px); }
@keyframes composerVoicePulse { 0%, 100% { background: rgba(79, 140, 255, .12); } 50% { background: rgba(79, 140, 255, .25); } }
@keyframes assistantPulse { 0%, 100% { opacity: .35; transform: scale(.8); } 50% { opacity: 1; transform: scale(1.15); } }
@media (prefers-reduced-motion: reduce) {
  .streaming-dot::before { animation: none; }
  .catalog-refresh svg.spinning { animation: none; }
  .composer-voice.listening { animation: none; }
  .new-chat, .composer-voice, .send-button, .composer-notice-enter-active, .composer-notice-leave-active, .model-trigger, .model-menu-pop-enter-active, .model-menu-pop-leave-active, .history-pop-enter-active, .history-pop-leave-active { transition: none; }
}
</style>
