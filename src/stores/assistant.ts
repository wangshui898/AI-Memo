import { defineStore } from 'pinia';
import { SINGLE_ASSISTANT_ID } from '@/ai';
import { ChatService } from '@/services';
import { getServiceRegistry } from '@/services/runtime';
import type { AiAgent, AiModel } from '@/types/models';

export interface UiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  streaming?: boolean;
}

export const useAssistantStore = defineStore('assistant', {
  state: () => ({
    agents: [] as AiAgent[],
    models: [] as AiModel[],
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
  }),
  actions: {
    async loadPendingSuggestions() {
      const pending = await getServiceRegistry().classification.listPending();
      this.pendingSuggestions = pending.map((item) => item.id);
    },
    async initialize() {
      const services = getServiceRegistry();
      const [agents, models] = await Promise.all([services.agents.list(), services.models.list()]);
      this.agents = agents.filter((agent) => agent.isEnabled === 1);
      this.models = models.filter((model) => model.isEnabled === 1);
      const keyStates = await Promise.all(this.models.map(async (model) => [model.id, await services.models.hasApiKey(model.id)] as const));
      this.modelHasKey = Object.fromEntries(keyStates);
      const general = this.agents.find((agent) => agent.id === SINGLE_ASSISTANT_ID) ?? this.agents[0] ?? null;
      const bound = this.models.find((model) => model.id === general?.modelId);
      const fallback = this.models.find((model) => model.isDefault === 1) ?? this.models[0] ?? null;
      this.selectedModelId = bound?.id ?? fallback?.id ?? null;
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
            this.messages = visible.map((message) => ({ id: message.id, role: message.role as 'user' | 'assistant', content: message.content, createdAt: Number(message.createdAt) }));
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
      try {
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
        await this.loadPendingSuggestions();
        this.finishAssistant(assistantId, reply.finalText);
        await this.persistTurn(reply.agent, reply.model);
        if (reply.operationId && this.conversationId) {
          await getServiceRegistry().assistantOperations.attachConversation(reply.operationId, this.conversationId);
        }
      } catch (cause) {
        if (this.abortController?.signal.aborted) this.finishAssistant(assistantId, '已停止生成。');
        else {
          this.error = cause instanceof Error ? cause.message : '发送失败。';
          this.finishAssistant(assistantId, '');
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
      this.messages = visible.map((message) => ({ id: message.id, role: message.role as 'user' | 'assistant', content: message.content, createdAt: Number(message.createdAt) }));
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
    finishAssistant(id: string, content: string) {
      const message = this.messages.find((item) => item.id === id);
      if (message) {
        message.content = message.content || content;
        message.streaming = false;
      }
    },
    async persistTurn(agent: AiAgent, model: AiModel) {
      try {
        const services = getServiceRegistry();
        if (!this.conversationId) {
          const prompt = await services.prompts.getByAgent(agent.id);
          const conversation = await services.conversations.create({
            title: this.lastUserMessage.slice(0, 24) || '新对话',
            agentId: agent.id,
            agentName: agent.name,
            modelId: model.id,
            modelName: model.modelName,
            promptVersionId: prompt?.activeVersionId ?? null,
            promptVersionSnapshot: prompt?.customPrompt ?? prompt?.defaultPrompt ?? null,
          });
          this.conversationId = conversation.id;
        }
        await services.conversations.append(this.conversationId, { role: 'user', content: this.lastUserMessage });
        const last = this.messages.filter((message) => message.role === 'assistant' && !message.streaming).at(-1);
        if (last) await services.conversations.append(this.conversationId, { role: 'assistant', content: last.content });
      } catch {
        this.error = this.error ?? '对话保存失败，但本轮结果仍然有效。';
      }
    },
  },
});
