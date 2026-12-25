import { AgentRouter, AgentRuntime, OpenAiCompatibleClient, PromptManager, ToolExecutor, ToolRegistry } from '@/ai';
import { BUILTIN_AGENT_PROMPTS } from '@/ai/prompts/builtin';
import type { AgentRunResult, StreamChatHandler, ChatMessage } from '@/ai';
import { getSecret } from '@/security';
import type { AiAgent, AiModel } from '@/types/models';
import { getServiceRegistry } from './runtime';

export interface SendMessageInput {
  userMessage: string;
  history?: ChatMessage[];
  agentId?: string | null;
  modelId?: string | null;
  confirmations?: Record<string, boolean>;
  onEvent?: StreamChatHandler;
  signal?: AbortSignal;
}

export interface ChatReply {
  agent: AiAgent;
  model: AiModel;
  result: AgentRunResult;
}

export class ChatService {
  async send(input: SendMessageInput): Promise<ChatReply> {
    const services = getServiceRegistry();
    const agents = await services.agents.list();
    if (!agents.length) {
      throw new Error('还没有可用的智能体。');
    }
    const router = new AgentRouter();
    const routed = input.agentId
      ? (agents.find((item) => item.id === input.agentId) ?? null)
      : router.route(
          input.userMessage,
          agents.map((item) => ({
            id: item.id,
            name: item.name,
            keywords: this.keywordsFor(item),
            enabled: item.isEnabled === 1,
            autoRouteEnabled: item.autoRouteEnabled === 1,
            deleted: item.isDeleted === 1,
            protectedAgent: item.isBuiltin === 1 && item.isDefault === 1,
            sortOrder: item.sortOrder,
          })),
        );
    const agent = routed ? agents.find((item) => item.id === routed.id) ?? null : null;
    if (!agent || agent.isEnabled !== 1) {
      throw new Error('当前智能体不可用。');
    }
    if (!input.confirmations || Object.keys(input.confirmations).length === 0) {
      await services.statistics.recordAgentRoute(agent.id, agent.name);
    }
    const model = await this.resolveModel(agent, input.modelId);
    const apiKey = await getSecret(`model_api_key:${model.id}`);
    if (!apiKey) {
      throw new Error(`模型「${model.name}」尚未配置 API Key。`);
    }
    const prompt = await services.prompts.getByAgent(agent.id);
    const promptManager = new PromptManager({ activePrompt: prompt?.customPrompt, fallbackPrompt: prompt?.defaultPrompt });
    const permissions = services.agents.parsePermissions(agent.toolPermissions);
    const registry = new ToolRegistry();
    const executor = new ToolExecutor(registry, services);
    const client = new OpenAiCompatibleClient({
      baseUrl: model.baseUrl,
      apiKey,
      modelName: model.modelName,
      temperature: agent.temperature ?? model.temperature ?? undefined,
      maxTokens: agent.maxTokens ?? model.maxTokens ?? undefined,
      timeoutMs: agent.timeout ?? model.timeout ?? undefined,
      allowInsecureBaseUrl: model.baseUrl.startsWith('http://'),
    });
    const runtime = new AgentRuntime(client, registry, executor, promptManager);
    const messages: ChatMessage[] = [...(input.history ?? []), { role: 'user', content: input.userMessage }];
    const result = await runtime.run(
      { messages, confirmations: input.confirmations },
      { agentName: agent.name, permissions },
      input.onEvent,
      input.signal,
    );
    await services.statistics.recordModelRequests(model.id, model.name, result.iterations);
    return { agent, model, result };
  }

  private async resolveModel(agent: AiAgent, preferredId?: string | null): Promise<AiModel> {
    const services = getServiceRegistry();
    const models = await services.models.list();
    const enabled = models.filter((model) => model.isEnabled === 1);
    if (preferredId) {
      const preferred = enabled.find((model) => model.id === preferredId);
      if (preferred) {
        return preferred;
      }
    }
    if (agent.modelId) {
      const bound = enabled.find((model) => model.id === agent.modelId);
      if (bound) {
        return bound;
      }
    }
    const fallback = enabled.find((model) => model.isDefault === 1) ?? enabled[0];
    if (!fallback) {
      throw new Error('请先在设置中启用一个模型。');
    }
    return fallback;
  }

  private keywordsFor(agent: AiAgent): string[] {
    if (agent.isBuiltin === 1) {
      const builtin = BUILTIN_AGENT_PROMPTS.find((prompt) => agent.id === `builtin-${prompt.id}`);
      return builtin?.keywords ?? [];
    }
    return [];
  }
}
