import type { PromptManager } from './promptManager';
import type { ToolExecutor } from './tools/toolExecutor';
import type { ToolRegistry, ToolPermission } from './tools/toolRegistry';
import type { AgentRunInput, AgentRunResult, AiChatClient, AssistantMessage, ChatMessage, StreamChatHandler, ToolCall } from './types';

export interface AgentRuntimeOptions {
  agentName: string;
  permissions?: ToolPermission | null;
  context?: Record<string, string | number | null>;
}

export class AgentRuntime {
  private readonly maxToolIterations: number;

  constructor(
    private readonly client: AiChatClient,
    private readonly registry: ToolRegistry,
    private readonly executor: ToolExecutor,
    private readonly promptManager: PromptManager,
    maxToolIterations?: number,
  ) {
    this.maxToolIterations = maxToolIterations ?? client.maxToolIterations;
  }

  async run(input: AgentRunInput, options: AgentRuntimeOptions, onEvent?: StreamChatHandler, signal?: AbortSignal): Promise<AgentRunResult> {
    const tools = this.resolveTools(input, options.permissions ?? null);
    const systemPrompt = this.promptManager.buildSystemPrompt({
      agentName: options.agentName,
      conversationId: typeof options.context?.conversation_id === 'string' ? options.context.conversation_id : null,
      userName: typeof options.context?.user_name === 'string' ? options.context.user_name : null,
    });
    const history: Array<ChatMessage | AssistantMessage> = [{ role: 'system', content: systemPrompt }, ...input.messages];
    const executedCalls: ToolCall[] = [];
    for (let iteration = 0; iteration < this.maxToolIterations; iteration += 1) {
      const reply = this.client.stream && onEvent
        ? await this.client.stream(onEvent, history, tools, {}, signal)
        : await this.client.chat(history, tools);
      if (!reply.toolCalls.length) {
        return {
          finalText: reply.content,
          toolCalls: executedCalls,
          pendingConfirmation: null,
          iterations: iteration + 1,
        };
      }
      history.push({ role: 'assistant', content: reply.content, toolCalls: reply.toolCalls });
      for (const call of reply.toolCalls) {
        executedCalls.push(call);
        this.registry.validate(call);
        const result = await this.executor.execute(call, { confirmations: input.confirmations });
        if (result.status === 'confirmation_required') {
          return {
            finalText: reply.content,
            toolCalls: executedCalls,
            pendingConfirmation: { id: result.confirmationId ?? call.id, toolCall: call, preview: result.content },
            iterations: iteration + 1,
          };
        }
        history.push({ role: 'tool', content: result.content });
      }
    }
    throw new Error(`工具调用超过最大轮次（${this.maxToolIterations}）。`);
  }

  private resolveTools(input: AgentRunInput, permissions: ToolPermission | null): ReturnType<ToolRegistry['forPermissions']> {
    const allowed = this.registry.forPermissions(permissions);
    if (!input.toolNames?.length) {
      return allowed;
    }
    const requested = new Set(input.toolNames);
    return allowed.filter((tool) => requested.has(tool.name));
  }
}