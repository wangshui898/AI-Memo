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
    const lastUserText = [...input.messages].reverse().find((message) => message.role === 'user')?.content ?? '';
    const explicitRecordRequest = /(记录|新增|创建|记一下|记一条|备忘|帮我记)/.test(lastUserText);
    const cancelIntent = /(取消|删掉|删除|不去了|不开了|不需要了|撤销)/.test(lastUserText) && !explicitRecordRequest;
    const forbiddenOnCancel = new Set(['create_memo', 'update_memo', 'complete_memo']);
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
        if (cancelIntent && forbiddenOnCancel.has(call.name)) {
          history.push({
            role: 'tool',
            content: JSON.stringify({ error: '用户是在取消或删除已有事项，不是在新增记录。禁止调用 create_memo/update_memo/complete_memo。请先调用 query_memos 查询已有备忘录；唯一匹配时直接 delete_memo 并回复已取消对应时间和标题；多条匹配时简单询问取消哪一条；找不到就告知没有找到。' }),
          });
          continue;
        }
        const result = await this.executor.execute(call, {
          confirmations: input.confirmations,
          now: typeof input.context?.now === 'number' ? input.context.now : undefined,
        });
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
