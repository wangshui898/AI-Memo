import { defineStore } from 'pinia';
import type { StreamChatEvent } from '@/ai';
import { ChatService } from '@/services';
import { getServiceRegistry } from '@/services/runtime';
import type { AiAgent, AiModel } from '@/types/models';

export interface UiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
}

export interface PendingConfirmationView {
  id: string;
  toolName: string;
  preview: string;
  toolCallId: string;
}

export const useAssistantStore = defineStore('assistant', {
  state: () => ({
    agents: [] as AiAgent[],
    models: [] as AiModel[],
    messages: [] as UiChatMessage[],
    agentId: null as string | null,
    routedAgentName: null as string | null,
    conversationId: null as string | null,
    streaming: false,
    error: null as string | null,
    pendingConfirmation: null as PendingConfirmationView | null,
    lastUserMessage: '',
    lastHistory: [] as Array<{ role: 'user' | 'assistant'; content: string }>,
    abortController: null as AbortController | null,
    messageSeq: 0,
    pendingSuggestions: [] as string[],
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
      if (this.messages.length === 0) {
        const conversations = await services.conversations.list();
        const latest = conversations[0];
        if (latest) {
          const stored = await services.conversations.messages(latest.id);
          const visible = stored.filter((message) => message.role === 'user' || message.role === 'assistant');
          if (visible.length) {
            this.conversationId = latest.id;
            this.agentId = latest.agentId;
            this.routedAgentName = latest.agentNameSnapshot;
            this.messages = visible.map((message, index) => ({ id: `${latest.id}-${index}`, role: message.role as 'user' | 'assistant', content: message.content }));
          }
        }
      }
    },
    async send(text: string) {
      const content = text.trim();
      if (!content || this.streaming) return;
      this.error = null;
      this.pendingConfirmation = null;
      this.lastUserMessage = content;
      this.lastHistory = this.messages
        .filter((message) => !message.streaming)
        .map((message) => ({ role: message.role, content: message.content }));
      this.messages.push({ id: `u-${++this.messageSeq}`, role: 'user', content });
      const assistantId = `a-${++this.messageSeq}`;
      this.messages.push({ id: assistantId, role: 'assistant', content: '', streaming: true });
      this.streaming = true;
      this.abortController = new AbortController();
      const service = new ChatService();
      try {
        const reply = await service.send({
          userMessage: content,
          history: this.lastHistory,
          agentId: this.agentId,
          signal: this.abortController.signal,
          onEvent: (event: StreamChatEvent) => {
            if (event.type === 'text' && event.text) {
              const message = this.messages.find((item) => item.id === assistantId);
              if (message) message.content += event.text;
            }
          },
        });
        // 首个消息自动路由后固定绑定到当前会话，后续不再显示选择器
        this.agentId = reply.agent.id;
        this.routedAgentName = reply.agent.name;
        await this.loadPendingSuggestions();
        if (reply.result.pendingConfirmation) {
          this.pendingConfirmation = {
            id: reply.result.pendingConfirmation.id,
            toolName: reply.result.pendingConfirmation.toolCall.name,
            toolCallId: reply.result.pendingConfirmation.toolCall.id,
            preview: reply.result.pendingConfirmation.preview,
          };
          this.finishAssistant(assistantId, reply.result.finalText || '该操作需要确认，请查看下方卡片。');
        } else {
          this.finishAssistant(assistantId, reply.result.finalText);
        }
        await this.persistTurn(reply.agent, reply.model);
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
    async resolveConfirmation(approved: boolean) {
      if (!this.pendingConfirmation || this.streaming) return;
      const confirmation = this.pendingConfirmation;
      this.pendingConfirmation = null;
      this.error = null;
      this.streaming = true;
      this.abortController = new AbortController();
      const assistantId = `a-${++this.messageSeq}`;
      this.messages.push({ id: assistantId, role: 'assistant', content: approved ? '' : '已取消该操作。', streaming: approved });
      try {
        const reply = await new ChatService().send({
          userMessage: this.lastUserMessage,
          history: this.lastHistory,
          agentId: this.agentId,
          confirmations: { [confirmation.toolCallId]: approved },
          signal: this.abortController.signal,
          onEvent: (event: StreamChatEvent) => {
            if (event.type === 'text' && event.text) {
              const message = this.messages.find((item) => item.id === assistantId);
              if (message) message.content += event.text;
            }
          },
        });
        if (!approved) {
          this.finishAssistant(assistantId, '已取消该操作。');
          return;
        }
        this.finishAssistant(assistantId, reply.result.finalText || '操作已执行。');
        await this.loadPendingSuggestions();
        await this.persistTurn(reply.agent, reply.model);
      } catch (cause) {
        this.error = cause instanceof Error ? cause.message : '处理确认失败。';
        this.finishAssistant(assistantId, '');
      } finally {
        this.streaming = false;
        this.abortController = null;
      }
    },
    stop() {
      this.abortController?.abort();
    },
    clearConversation() {
      this.messages = [];
      this.conversationId = null;
      this.agentId = null;
      this.pendingConfirmation = null;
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