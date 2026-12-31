import { defineStore } from 'pinia';
import { SINGLE_ASSISTANT_ID } from '@/ai';
import { ChatService } from '@/services';
import { getServiceRegistry } from '@/services/runtime';
import type { AiAgent, AiMessage, AiModel } from '@/types/models';
import { parseAssistantActionCard, parseAssistantCandidateCard, serializeAssistantActionCard, serializeAssistantCandidateCard, type AssistantActionCard, type AssistantCandidateCard } from '@/types/assistantCards';

export interface UiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  streaming?: boolean;
  storedId?: string;
  card?: AssistantActionCard;
  candidateCard?: AssistantCandidateCard;
}

function uiMessage(message: AiMessage): UiChatMessage {
  return {
    id: message.id, role: message.role as 'user' | 'assistant', content: message.content,
    createdAt: Number(message.createdAt), storedId: message.id,
    card: parseAssistantActionCard(message.metadata) ?? undefined,
    candidateCard: parseAssistantCandidateCard(message.metadata) ?? undefined,
  };
}

interface ModelCatalogState {
  models: string[];
  message: string;
  loading: boolean;
}

function configuredCatalog(model: AiModel): string[] {
  return model.modelName ? [model.modelName] : [];
}

export const useAssistantStore = defineStore('assistant', {
  state: () => ({
    agents: [] as AiAgent[],
    models: [] as AiModel[],
    modelCatalogs: {} as Record<string, ModelCatalogState>,
    catalogAttempted: {} as Record<string, boolean>,
    modelHasKey: {} as Record<string, boolean>,
    selectedModelId: null as string | null,
    messages: [] as UiChatMessage[],
    agentId: null as string | null,
    routedAgentName: null as string | null,
    conversationId: null as string | null,
    streaming: false,
    error: null as string | null,
    lastUserMessage: '',
    lastHistory: [] as Array<{ role: 'user' | 'assistant'; content: string }>,
    abortController: null as AbortController | null,
    messageSeq: 0,
    pendingSuggestions: [] as string[],
    historyLoaded: false,
    speechAvailable: false,
    speechWarning: null as string | null,
    speechMaxDurationSeconds: 60,
    speechSupportsLanguage: true,
    speechModelName: null as string | null,
  }),
  actions: {
    async loadPendingSuggestions() {
      const pending = await getServiceRegistry().classification.listPending();
      this.pendingSuggestions = pending.map((item) => item.id);
    },
    async initialize() {
      const services = getServiceRegistry();
      const [agents, models] = await Promise.all([services.agents.list(), services.models.list('chat')]);
      this.agents = agents.filter((agent) => agent.isEnabled === 1);
      this.models = models.filter((model) => model.isEnabled === 1);
      const [keyStates, speech] = await Promise.all([
        Promise.all(this.models.map(async (model) => [model.id, await services.models.hasApiKey(model.id)] as const)),
        services.speechInput.availability(),
      ]);
      this.modelHasKey = Object.fromEntries(keyStates);
      this.speechAvailable = speech.available;
      this.speechWarning = speech.reason;
      this.speechMaxDurationSeconds = speech.maxDurationSeconds;
      this.speechSupportsLanguage = speech.supportsLanguage;
      this.speechModelName = speech.modelName;
      const general = this.agents.find((agent) => agent.id === SINGLE_ASSISTANT_ID) ?? this.agents[0] ?? null;
      const bound = this.models.find((model) => model.id === general?.modelId);
      const fallback = this.models.find((model) => model.isDefault === 1) ?? this.models[0] ?? null;
      this.selectedModelId = bound?.id ?? fallback?.id ?? null;
      const catalogs: Record<string, ModelCatalogState> = {};
      for (const model of this.models) {
        const previous = this.modelCatalogs[model.id];
        const models = previous?.models?.length
          ? [...new Set([model.modelName, ...previous.models].filter(Boolean))]
          : configuredCatalog(model);
        catalogs[model.id] = { models, message: previous?.message ?? '', loading: previous?.loading ?? false };
      }
      this.modelCatalogs = catalogs;
      this.error = null;
      if (!this.historyLoaded) {
        this.historyLoaded = true;
        const conversations = await services.conversations.list();
        const latest = conversations[0];
        if (latest) {
          const stored = await services.conversations.messages(latest.id);
          const visible = stored.filter((message) => message.role === 'user' || message.role === 'assistant');
          if (visible.length) {
            this.conversationId = latest.id;
            this.agentId = latest.agentId;
            this.routedAgentName = latest.agentNameSnapshot;
            this.messages = visible.map(uiMessage);
          }
        }
      }
    },
    async selectModel(modelId: string) {
      if (this.streaming) return;
      const model = this.models.find((item) => item.id === modelId && item.isEnabled === 1);
      if (!model) throw new Error('所选模型不可用，请重新选择。');
      const updated = await getServiceRegistry().agents.update(SINGLE_ASSISTANT_ID, { modelId });
      if (!updated) throw new Error('备忘录智能体不存在，无法切换模型。');
      this.agents = this.agents.map((agent) => (agent.id === updated.id ? updated : agent));
      this.selectedModelId = modelId;
      this.error = null;
    },
    async selectConcreteModel(providerId: string, modelName: string) {
      if (this.streaming) return;
      const model = this.models.find((item) => item.id === providerId && item.isEnabled === 1);
      if (!model) throw new Error('所选模型不可用，请重新选择。');
      const services = getServiceRegistry();
      let selected = model;
      if (model.modelName !== modelName) {
        const updated = await services.models.update(model.id, { modelName });
        if (!updated) throw new Error('更新具体模型失败。');
        selected = updated;
        this.models = this.models.map((item) => (item.id === updated.id ? updated : item));
      }
      const updatedAgent = await services.agents.update(SINGLE_ASSISTANT_ID, { modelId: providerId });
      if (!updatedAgent) throw new Error('备忘录智能体不存在，无法切换模型。');
      this.agents = this.agents.map((agent) => (agent.id === updatedAgent.id ? updatedAgent : agent));
      this.selectedModelId = providerId;
      this.modelCatalogs = {
        ...this.modelCatalogs,
        [providerId]: {
          ...(this.modelCatalogs[providerId] ?? { message: '', loading: false }),
          models: [...new Set([selected.modelName, ...(this.modelCatalogs[providerId]?.models ?? [])])],
        },
      };
      this.error = null;
    },
    async refreshModelCatalog(modelId: string) {
      const model = this.models.find((item) => item.id === modelId);
      if (!model) return;
      const previous = this.modelCatalogs[modelId] ?? { models: configuredCatalog(model), message: '', loading: false };
      if (previous.loading) return;
      this.modelCatalogs = { ...this.modelCatalogs, [modelId]: { ...previous, loading: true, message: '正在刷新模型列表…' } };
      try {
        const result = await getServiceRegistry().models.fetchAvailableModels(modelId);
        const models = [...new Set([model.modelName, ...result.models].filter(Boolean))];
        this.modelCatalogs = { ...this.modelCatalogs, [modelId]: { models, message: result.message, loading: false } };
      } catch (cause) {
        this.modelCatalogs = {
          ...this.modelCatalogs,
          [modelId]: { ...previous, loading: false, message: cause instanceof Error ? cause.message : '刷新模型列表失败。' },
        };
      }
    },
    async refreshAllModelCatalogs() {
      await Promise.all(this.models.map((model) => this.refreshModelCatalog(model.id)));
    },
    async refreshMissingModelCatalogs() {
      const pending = this.models.filter((model) => this.modelHasKey[model.id] && !this.catalogAttempted[model.id]);
      if (!pending.length) return;
      const attempted = { ...this.catalogAttempted };
      for (const model of pending) attempted[model.id] = true;
      this.catalogAttempted = attempted;
      await Promise.all(pending.map((model) => this.refreshModelCatalog(model.id)));
    },
    async send(text: string) {
      const content = text.trim();
      if (!content || this.streaming) return;
      this.error = null;
      this.lastUserMessage = content;
      this.lastHistory = this.messages
        .filter((message) => !message.streaming)
        .map((message) => ({ role: message.role, content: message.content }));
      const createdAt = Date.now();
      this.messages.push({ id: `u-${++this.messageSeq}`, role: 'user', content, createdAt });
      const assistantId = `a-${++this.messageSeq}`;
      this.messages.push({ id: assistantId, role: 'assistant', content: '', createdAt, streaming: true });
      this.streaming = true;
      this.abortController = new AbortController();
      const service = new ChatService();
      let userPersisted = false;
      try {
        // 先落用户原话，确保语音转写或键盘消息不会因后续模型失败而丢失。
        await this.persistUserMessage(content);
        userPersisted = true;
        const reply = await service.send({
          userMessage: content,
          history: this.lastHistory,
          conversationId: this.conversationId,
          agentId: this.agentId,
          signal: this.abortController.signal,
        });
        // 始终使用单一备忘录智能体。
        this.agentId = reply.agent.id;
        this.routedAgentName = reply.agent.name;
        this.finishAssistant(assistantId, reply.finalText, reply.card, reply.candidateCard);
        const storedId = await this.persistAssistantMessage(reply.finalText, reply.card, reply.candidateCard);
        const assistantMessage = this.messages.find((message) => message.id === assistantId);
        if (storedId && assistantMessage) assistantMessage.storedId = storedId;
        if (reply.revertedOperationId) await this.markActionCardReverted(reply.revertedOperationId);
        if (reply.operationId) await this.markCandidateCardsIfClosed(reply.operationId, assistantId);
        await this.loadPendingSuggestions().catch(() => undefined);
        if (reply.operationId && this.conversationId) {
          await getServiceRegistry().assistantOperations.attachConversation(reply.operationId, this.conversationId).catch(() => undefined);
        }
      } catch (cause) {
        if (this.abortController?.signal.aborted) this.finishAssistant(assistantId, '已停止生成。');
        else {
          this.error = cause instanceof Error ? cause.message : '发送失败。';
          // 失败时不留下空气泡；已保存的用户消息仍显示并可继续查看历史。
          this.messages = this.messages.filter((message) => message.id !== assistantId);
          if (!userPersisted && !this.error.includes('保存')) {
            this.error = `消息未能保存到会话记录：${this.error}`;
          }
        }
      } finally {
        this.streaming = false;
        this.abortController = null;
      }
    },
    stop() {
      this.abortController?.abort();
    },
    async openConversation(id: string) {
      if (this.streaming) return;
      const services = getServiceRegistry();
      const conversation = await services.conversations.findById(id);
      if (!conversation) throw new Error('历史会话不存在。');
      const stored = await services.conversations.messages(id);
      const visible = stored.filter((message) => message.role === 'user' || message.role === 'assistant');
      this.conversationId = id;
      this.agentId = conversation.agentId;
      this.routedAgentName = conversation.agentNameSnapshot;
      this.messages = visible.map(uiMessage);
      this.error = null;
      this.historyLoaded = true;
      await this.loadPendingSuggestions();
    },
    clearConversation() {
      void getServiceRegistry().assistantOperations.cancelLatestAwaiting(this.conversationId).catch(() => undefined);
      this.messages = [];
      this.conversationId = null;
      this.agentId = null;
      this.routedAgentName = null;
      this.error = null;
    },
    finishAssistant(id: string, content: string, card?: AssistantActionCard, candidateCard?: AssistantCandidateCard) {
      const message = this.messages.find((item) => item.id === id);
      if (message) {
        message.content = message.content || content;
        message.streaming = false;
        if (card) message.card = card;
        if (candidateCard) message.candidateCard = candidateCard;
      }
    },
    async persistUserMessage(content: string) {
      const services = getServiceRegistry();
      if (!this.conversationId) {
        await services.agents.ensureBuiltinAgents();
        const agents = await services.agents.list();
        const agent = agents.find((item) => item.id === SINGLE_ASSISTANT_ID) ?? agents[0] ?? null;
        if (!agent) throw new Error('备忘录智能体不存在，无法保存会话。');
        const model = this.models.find((item) => item.id === this.selectedModelId && item.isEnabled === 1)
          ?? this.models.find((item) => item.isDefault === 1)
          ?? this.models[0]
          ?? null;
        const effectivePrompt = await services.prompts.getEffective(agent.id).catch(() => null);
        const conversation = await services.conversations.create({
          title: content.slice(0, 24) || '新对话',
          agentId: agent.id,
          agentName: agent.name,
          modelId: model?.id ?? null,
          modelName: model?.modelName ?? null,
          promptVersionId: effectivePrompt?.versionId ?? null,
          promptVersionSnapshot: effectivePrompt?.content || null,
        });
        this.conversationId = conversation.id;
        this.agentId = agent.id;
        this.routedAgentName = agent.name;
      }
      await services.conversations.append(this.conversationId, { role: 'user', content });
    },
    async persistAssistantMessage(content: string, card?: AssistantActionCard, candidateCard?: AssistantCandidateCard): Promise<string | null> {
      if (!this.conversationId || !content.trim()) return null;
      try {
        const metadata = card ? serializeAssistantActionCard(card) : candidateCard ? serializeAssistantCandidateCard(candidateCard) : null;
        const stored = await getServiceRegistry().conversations.append(this.conversationId, {
          role: 'assistant', content, metadata,
        });
        return stored.id;
      } catch {
        this.error = '助手回复已显示，但写入会话历史失败。';
        return null;
      }
    },
    async markActionCardReverted(operationId: string): Promise<void> {
      const message = this.messages.find((item) => item.role === 'assistant' && item.card?.action === 'update' && item.card.operationId === operationId);
      if (!message?.card) return;
      const next: AssistantActionCard = { ...message.card, feedback: 'reverted', revertedAt: Date.now() };
      message.card = next;
      if (!message.storedId) return;
      try {
        const updated = await getServiceRegistry().conversations.updateMessageMetadata(message.storedId, serializeAssistantActionCard(next));
        if (!updated) throw new Error('消息不存在');
      } catch {
        this.error = '修改已撤回，但卡片状态保存失败。';
      }
    },
    /** 候选卡片按钮点击：本地执行选择，不经模型，之后把该操作的所有候选卡片标记为已选择。 */
    async applyCandidateSelection(operationId: string, indexes: number[], label: string) {
      if (this.streaming) return;
      this.error = null;
      this.lastUserMessage = label;
      this.lastHistory = this.messages
        .filter((message) => !message.streaming)
        .map((message) => ({ role: message.role, content: message.content }));
      const createdAt = Date.now();
      this.messages.push({ id: `u-${++this.messageSeq}`, role: 'user', content: label, createdAt });
      const assistantId = `a-${++this.messageSeq}`;
      this.messages.push({ id: assistantId, role: 'assistant', content: '', createdAt, streaming: true });
      this.streaming = true;
      const candidateMessageIds = this.messages
        .filter((message) => message.role === 'assistant' && message.candidateCard?.operationId === operationId && !message.candidateCard.resolved)
        .map((message) => message.id);
      const sourceCard = this.messages.find((message) => message.candidateCard?.operationId === operationId)?.candidateCard ?? null;
      const isAll = sourceCard !== null && sourceCard.options.length > 1 && indexes.length === sourceCard.options.length;
      const selection = isAll ? '全部' : indexes.join('、');
      try {
        await this.persistUserMessage(label);
        const reply = await new ChatService().applyCandidateSelection({ userMessage: label, operationId, indexes });
        this.finishAssistant(assistantId, reply.finalText, reply.card, reply.candidateCard);
        const storedId = await this.persistAssistantMessage(reply.finalText, reply.card, reply.candidateCard);
        const assistantMessage = this.messages.find((message) => message.id === assistantId);
        if (storedId && assistantMessage) assistantMessage.storedId = storedId;
        await this.markCandidateCardsResolved(candidateMessageIds, selection);
        await this.loadPendingSuggestions().catch(() => undefined);
      } catch (cause) {
        this.error = cause instanceof Error ? cause.message : '选择执行失败。';
        this.messages = this.messages.filter((message) => message.id !== assistantId);
      } finally {
        this.streaming = false;
      }
    },
    /** 打字回复或取消让候选操作落定后，同样把该操作的候选卡片关闭，避免残留可点的旧按钮。 */
    async markCandidateCardsIfClosed(operationId: string, excludeMessageId: string): Promise<void> {
      let closed = false;
      try {
        const operation = await getServiceRegistry().assistantOperations.findById(operationId);
        closed = Boolean(operation && operation.status !== 'awaiting_input');
      } catch {
        return;
      }
      if (!closed) return;
      const ids = this.messages
        .filter((message) => message.id !== excludeMessageId && message.role === 'assistant' && message.candidateCard?.operationId === operationId && !message.candidateCard.resolved)
        .map((message) => message.id);
      if (ids.length) await this.markCandidateCardsResolved(ids, this.lastUserMessage.replace(/\s+/g, ' ').slice(0, 12));
    },
    async markCandidateCardsResolved(messageIds: string[], selection: string): Promise<void> {
      for (const id of messageIds) {
        const message = this.messages.find((item) => item.id === id);
        if (!message?.candidateCard || message.candidateCard.resolved) continue;
        const next: AssistantCandidateCard = { ...message.candidateCard, resolved: true, resolvedAt: Date.now(), selection };
        message.candidateCard = next;
        if (!message.storedId) continue;
        try {
          const updated = await getServiceRegistry().conversations.updateMessageMetadata(message.storedId, serializeAssistantCandidateCard(next));
          if (!updated) throw new Error('消息不存在');
        } catch {
          this.error = '选择已执行，但候选卡片状态保存失败。';
        }
      }
    },
  },
});
