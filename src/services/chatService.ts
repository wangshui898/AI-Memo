import {
  AssistantReplyError,
  DEFAULT_ASSISTANT_PROMPT,
  OpenAiCompatibleClient,
  SINGLE_ASSISTANT_ID,
  TimeParser,
  buildAssistantSystemPrompt,
  parseAssistantPlan,
  type AgentRunResult,
  type AiChatClient,
  type AssistantPlan,
  type AssistantTarget,
  type AssistantTimePeriod,
  type ChatMessage,
} from '@/ai';
import { getSecret } from '@/security';
import type { AiAgent, AiModel } from '@/types/models';
import { createId } from '@/utils/id';
import type { AssistantOperation, OperationCandidate } from './assistantOperationService';
import type { ServiceRegistry } from './index';
import { getServiceRegistry } from './runtime';

export interface SendMessageInput {
  userMessage: string;
  history?: ChatMessage[];
  conversationId?: string | null;
  agentId?: string | null;
  modelId?: string | null;
  signal?: AbortSignal;
}

export interface ChatReply {
  agent: AiAgent;
  model: AiModel;
  result: AgentRunResult;
  finalText: string;
  operationId?: string;
}

interface CreateArgs {
  title: string | null;
  content: string | null;
  remarks: string | null;
  categoryName: string | null;
  dateExpr: string | null;
  timeExpr: string | null;
  repeatRule: string | null;
  priority: 'normal' | 'important' | 'urgent' | null;
  scheduleRequested: boolean;
}

function createArgs(plan?: AssistantPlan, payload?: Record<string, unknown>): CreateArgs {
  const source = payload ?? {};
  return {
    title: plan?.title ?? (typeof source.title === 'string' ? source.title : null),
    content: plan?.content ?? (typeof source.content === 'string' ? source.content : null),
    remarks: plan?.remarks ?? (typeof source.remarks === 'string' ? source.remarks : null),
    categoryName: plan?.categoryName ?? (typeof source.categoryName === 'string' ? source.categoryName : null),
    dateExpr: plan?.dateExpr ?? (typeof source.dateExpr === 'string' ? source.dateExpr : null),
    timeExpr: plan?.timeExpr ?? (typeof source.timeExpr === 'string' ? source.timeExpr : null),
    repeatRule: plan?.repeatRule ?? (typeof source.repeatRule === 'string' ? source.repeatRule : null),
    priority: plan?.priority ?? (source.priority === 'important' || source.priority === 'urgent' || source.priority === 'normal' ? source.priority : null),
    scheduleRequested: Boolean((typeof source.scheduleRequested === 'boolean' ? source.scheduleRequested : false) || plan?.scheduleRequested),
  };
}

function candidateList(value: unknown): OperationCandidate[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is OperationCandidate => {
    if (!item || typeof item !== 'object') return false;
    const candidate = item as Record<string, unknown>;
    return (candidate.type === 'memo' || candidate.type === 'note') && typeof candidate.id === 'string' && typeof candidate.title === 'string';
  });
}

function formatCandidate(candidate: OperationCandidate, index: number): string {
  const kind = candidate.type === 'memo' ? '备忘录' : '便签';
  const time = candidate.type === 'memo' && candidate.scheduledAt ? ` · ${new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(candidate.scheduledAt))}` : '';
  return `${index + 1}. [${kind}] ${candidate.title}${time}`;
}

function pendingContext(pending: AssistantOperation | null): { id: string; action: string; payload: Record<string, unknown> } | null {
  if (!pending) return null;
  if (pending.action === 'delete') {
    const candidates = candidateList(pending.payload.candidates);
    return {
      id: pending.id,
      action: pending.action,
      payload: {
        candidates: candidates.map((candidate, index) => ({ index: index + 1, type: candidate.type, title: candidate.title, scheduledAt: candidate.scheduledAt })),
        target: pending.payload.target ?? null,
      },
    };
  }
  return { id: pending.id, action: pending.action, payload: pending.payload };
}

function inferTimePeriod(text: string): AssistantTimePeriod | null {
  if (/(早上|早晨|上午|一早)/.test(text)) return 'morning';
  if (/中午|午间/.test(text)) return 'noon';
  if (/下午|午后/.test(text)) return 'afternoon';
  if (/(晚上|晚间|傍晚|夜里|今晚)/.test(text)) return 'evening';
  return null;
}

export class ChatService {
  async send(input: SendMessageInput): Promise<ChatReply> {
    const services = getServiceRegistry();
    await services.agents.ensureBuiltinAgents();
    const agent = await services.agents.findById(SINGLE_ASSISTANT_ID);
    if (!agent || agent.isEnabled !== 1 || agent.isDeleted === 1) {
      throw new Error('备忘录智能体不可用，请检查智能体设置。');
    }
    const model = await this.resolveModel(agent);
    const apiKey = await getSecret(`model_api_key:${model.id}`);
    if (!apiKey) {
      throw new Error(`模型「${model.name}」尚未配置 API Key。`);
    }
    const prompt = await services.prompts.getByAgent(agent.id);
    const categories = await services.category.listEnabled();
    const pending = await services.assistantOperations.findLatestAwaiting(input.conversationId);
    const now = Date.now();
    const needsKnownItems = pending?.action === 'delete'
      || /(取消|删|不去了|不开了|不吃|不去|不参加|不需要|不要了|撤销|去掉|查询|查一下|有哪些|有什么)/.test(input.userMessage);
    let knownItems: Array<{ type: 'memo' | 'note'; title: string; scheduledAt?: number | null }> | undefined;
    if (needsKnownItems) {
      const [memos, notes] = await Promise.all([services.memo.list({ smartView: 'pending' }), services.quickNotes.list(false)]);
      knownItems = [
        ...memos.map((memo) => ({ type: 'memo' as const, title: memo.title, scheduledAt: memo.scheduledAt })),
        ...notes.map((note) => ({ type: 'note' as const, title: note.title, scheduledAt: null })),
      ].slice(0, 60);
    }
    const systemPrompt = buildAssistantSystemPrompt({
      editablePrompt: prompt?.customPrompt?.trim() || prompt?.defaultPrompt?.trim() || DEFAULT_ASSISTANT_PROMPT,
      now,
      categories: categories.map((category) => category.name),
      pending: pendingContext(pending),
      knownItems,
    });
    const history = (input.history ?? [])
      .filter((message) => (message.role === 'user' || message.role === 'assistant') && message.content.trim())
      .slice(-8);
    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      ...history,
      { role: 'user', content: input.userMessage },
    ];
    const client = new OpenAiCompatibleClient({
      baseUrl: model.baseUrl,
      apiKey,
      modelName: model.modelName,
      temperature: agent.temperature ?? Math.min(model.temperature ?? 0.2, 0.3),
      maxTokens: agent.maxTokens ?? model.maxTokens ?? 1200,
      timeoutMs: agent.timeout ?? model.timeout ?? 30_000,
      allowInsecureBaseUrl: model.baseUrl.startsWith('http://'),
    });

    const { plan, attempts } = await this.requestPlan(client, messages, input.signal);
    const result = await this.handlePlan(services, input, plan, pending, categories, now);
    await services.statistics.recordModelRequests(model.id, model.modelName, attempts);
    return { agent, model, result: { ...result, iterations: attempts }, finalText: result.finalText, operationId: result.operationId };
  }

  private async requestPlan(client: AiChatClient, messages: ChatMessage[], signal?: AbortSignal): Promise<{ plan: AssistantPlan; attempts: number }> {
    let lastError: Error | null = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const retryMessages = attempt === 1 ? messages : [
        ...messages,
        { role: 'user' as const, content: '上一条回复不符合 APP 要求的 JSON 协议。请重新只输出一个合法 JSON 对象，不要解释。' },
      ];
      let reply;
      try {
        reply = await client.chat(retryMessages, [], {}, signal);
      } catch (error) {
        const message = error instanceof Error ? error.message : '模型请求失败。';
        throw new Error(`模型暂时没有响应：${message}`);
      }
      try {
        return { plan: parseAssistantPlan(reply.content), attempts: attempt };
      } catch (error) {
        if (!(error instanceof AssistantReplyError)) throw error;
        lastError = error;
      }
    }
    throw new Error(`模型回复校验失败：${lastError?.message ?? '格式不正确'}`);
  }

  private async handlePlan(
    services: ServiceRegistry,
    input: SendMessageInput,
    plan: AssistantPlan,
    pending: AssistantOperation | null,
    categories: Array<{ id: string; name: string; enabled: number }>,
    now: number,
  ): Promise<Omit<AgentRunResult, 'iterations'> & { operationId?: string }> {
    const operations = services.assistantOperations;
    if (plan.action === 'cancel_pending') {
      if (pending) await operations.cancel(pending.id);
      return this.reply(pending ? '好的，已取消刚才未完成的操作。' : (plan.reply || '好的。'), pending?.id);
    }

    const waitingCandidates = pending?.action === 'delete' ? candidateList(pending.payload.candidates) : [];
    const confirmsAllCandidates = /(都|全部|全都|所有|统统|一起).{0,4}(取消|删|不要|不处理|去掉)|全都|都取消|都删|都去掉/.test(input.userMessage);
    if (waitingCandidates.length > 1 && confirmsAllCandidates) {
      plan = { ...plan, action: 'delete', target: null, candidateIndex: null, candidateIndexes: waitingCandidates.map((_, index) => index + 1), reply: null };
    }

    if (plan.action === 'chat') {
      if (pending) await operations.cancel(pending.id);
      const raw = plan.reply || '我在，你想记点什么？';
      const claimsMutation = /(已|已经)(添加|创建|保存|写入|删除|取消|移除|更新)|操作成功|记好了|添加好了|搞定了|弄好了|删掉了/.test(raw);
      return this.reply(claimsMutation ? '我没有执行任何新增、删除或修改。请再具体说一次你想记录或查询什么。' : raw, pending?.id);
    }

    if (plan.action === 'delete' && /(取消提醒|关闭提醒|不要提醒|去掉提醒)/.test(input.userMessage)) {
      if (pending) await operations.cancel(pending.id);
      return this.reply('AI 助手暂时不能单独关闭提醒，也不会因此删除事项。请在备忘录中手动关闭提醒开关。');
    }

    let current = pending;
    const continuingCreate = pending?.action === 'create' && plan.action === 'create';
    const continuingDelete = pending?.action === 'delete' && plan.action === 'delete' && (plan.candidateIndexes.length > 0 || plan.candidateIndex !== null || Boolean(plan.target));
    if (pending && !continuingCreate && !continuingDelete) {
      await operations.cancel(pending.id);
      current = null;
    }

    if (plan.action === 'create') return this.handleCreate(services, input, plan, current, categories, now);
    if (plan.action === 'delete') return this.handleDelete(services, input, plan, continuingDelete ? current : null);
    return this.handleQuery(services, input, plan, current?.action === 'query' ? current : null);
  }

  private async handleCreate(
    services: ServiceRegistry,
    input: SendMessageInput,
    plan: AssistantPlan,
    pending: AssistantOperation | null,
    categories: Array<{ id: string; name: string; enabled: number }>,
    now: number,
  ): Promise<Omit<AgentRunResult, 'iterations'> & { operationId?: string }> {
    const operations = services.assistantOperations;
    const args = createArgs(plan, pending?.payload);
    const explicitReminderLanguage = /(提醒我|提醒一下|叫我|日程|安排一下|预约|到点|定时)/.test(input.userMessage);
    const payload = { ...args } as unknown as Record<string, unknown>;
    const operationId = pending?.id ?? createId();
    if (pending) await operations.updatePlanned(pending.id, 'create', payload);
    else await operations.create({ id: operationId, conversationId: input.conversationId ?? null, userMessage: input.userMessage, action: 'create', payload });

    if (args.repeatRule || (explicitReminderLanguage && /(每天|每晚|每周|每月|每年|工作日)/.test(input.userMessage))) {
      const message = 'AI 助手目前还不能设置重复提醒，本次没有写入。请在新建备忘录页手动设置提醒和重复规则。';
      await operations.markFailed(operationId, message);
      return this.reply(message, operationId);
    }

    const combinedText = `${args.title ?? ''} ${args.content ?? ''}`.trim();
    if (!args.title && !args.content) {
      const question = '你想记下什么内容？';
      await operations.awaitInput(operationId, 'create', payload, question, input.userMessage);
      return this.reply(question, operationId);
    }

    if (args.dateExpr || args.timeExpr) {
      const parsed = new TimeParser().parse({ dateExpr: args.dateExpr, timeExpr: args.timeExpr, repeatRule: args.repeatRule }, now);
      if (parsed.clarification || parsed.timestamp === null) {
        const question = parsed.clarification === 'past_time'
          ? '这个时间已经过去了，请告诉我新的具体日期和时间。'
          : args.dateExpr && !args.timeExpr ? '具体几点？请告诉我时间。' : '我还没听清具体日期和时间，能再说得具体一些吗？';
        await operations.awaitInput(operationId, 'create', { ...payload, scheduleRequested: true }, question, input.userMessage);
        return this.reply(question, operationId);
      }
      const title = args.title || args.content!.slice(0, 40);
      const category = args.categoryName
        ? categories.find((item) => item.name === args.categoryName) ?? categories.find((item) => args.categoryName && item.name.includes(args.categoryName))
        : null;
      try {
        const result = await operations.createMemo(operationId, {
          title,
          content: args.content && args.content !== title ? args.content : '',
          remarks: args.remarks ?? '',
          categoryId: category?.id ?? null,
          scheduledAt: parsed.timestamp,
          timezone: parsed.timezone,
          priority: args.priority ?? 'normal',
        });
        return this.reply(result.summary, operationId);
      } catch (error) {
        return this.fail(operations, operationId, error);
      }
    }

    // Content-only capture never becomes a memo just because the model guessed a schedule intent.
    if (args.scheduleRequested && explicitReminderLanguage) {
      const question = '好的，想安排在什么时候？请告诉我具体日期和时间。';
      await operations.awaitInput(operationId, 'create', payload, question, input.userMessage);
      return this.reply(question, operationId);
    }

    const title = args.title || combinedText.slice(0, 40);
    const content = args.content && args.content !== title ? args.content : '';
    try {
      const result = await operations.createNote(operationId, { title, content });
      return this.reply(result.summary, operationId);
    } catch (error) {
      return this.fail(operations, operationId, error);
    }
  }

  private async handleDelete(
    services: ServiceRegistry,
    input: SendMessageInput,
    plan: AssistantPlan,
    pending: AssistantOperation | null,
  ): Promise<Omit<AgentRunResult, 'iterations'> & { operationId?: string }> {
    const operations = services.assistantOperations;
    const operationId = pending?.id ?? createId();
    if (pending) {
      const candidates = candidateList(pending.payload.candidates);
      const requested = plan.candidateIndexes.length ? plan.candidateIndexes : plan.candidateIndex !== null ? [plan.candidateIndex] : [];
      if (requested.length) {
        const selected = requested.map((index) => candidates[index - 1]).filter((item): item is OperationCandidate => Boolean(item));
        if (selected.length !== requested.length || !selected.length) {
          const question = `请回复 1 到 ${candidates.length} 之间的序号。`;
          await operations.awaitInput(operationId, 'delete', pending.payload, question, input.userMessage);
          return this.reply(question, operationId);
        }
        const targetType = selected.length === 1 ? selected[0]?.type ?? null : null;
        const targetId = selected.length === 1 ? selected[0]?.id ?? null : null;
        await operations.updatePlanned(operationId, 'delete', { ...pending.payload, selected: selected.length === 1 ? selected[0] : selected }, targetType, targetId);
        try {
          const result = selected.length === 1
            ? await operations.deleteCandidate(operationId, selected[0] as OperationCandidate)
            : await operations.deleteCandidates(operationId, selected);
          return this.reply(result.summary, operationId);
        } catch (error) {
          return this.fail(operations, operationId, error);
        }
      }
      await operations.cancel(operationId);
    }

    const freshId = pending ? createId() : operationId;
    const rawTarget: AssistantTarget = plan.target ?? { query: plan.title, terms: plan.title ? [plan.title] : [], dateExpr: plan.dateExpr, timeExpr: plan.timeExpr, period: null, kind: 'auto' };
    const target: AssistantTarget = {
      ...rawTarget,
      terms: rawTarget.terms.length ? rawTarget.terms : rawTarget.query ? [rawTarget.query] : [],
      period: rawTarget.period ?? inferTimePeriod(input.userMessage),
    };
    const candidates = await operations.resolveCandidates(target);
    if (!candidates.length) {
      if (!pending) await operations.create({ id: freshId, conversationId: input.conversationId ?? null, userMessage: input.userMessage, action: 'delete', payload: { target } });
      const message = target.query ? `没有找到与「${target.query}」匹配的备忘录或便签。` : '没有找到符合条件的备忘录或便签。';
      await operations.markFailed(freshId, message);
      return this.reply(message, freshId);
    }
    if (candidates.length > 1) {
      const shown = candidates.slice(0, 10);
      const question = `找到多条匹配，请告诉我要取消哪一条，或直接回复“都取消”：\n${shown.map(formatCandidate).join('\n')}`;
      if (!pending) await operations.create({ id: freshId, conversationId: input.conversationId ?? null, userMessage: input.userMessage, action: 'delete', payload: { target, candidates: shown } });
      await operations.awaitInput(freshId, 'delete', { target, candidates: shown }, question, input.userMessage);
      return this.reply(question, freshId);
    }
    const selected = candidates[0] as OperationCandidate;
    if (!pending) await operations.create({ id: freshId, conversationId: input.conversationId ?? null, userMessage: input.userMessage, action: 'delete', payload: { target, selected } });
    await operations.updatePlanned(freshId, 'delete', { target, selected }, selected.type, selected.id);
    try {
      const result = await operations.deleteCandidate(freshId, selected);
      return this.reply(result.summary, freshId);
    } catch (error) {
      return this.fail(operations, freshId, error);
    }
  }

  private async handleQuery(
    services: ServiceRegistry,
    input: SendMessageInput,
    plan: AssistantPlan,
    pending: AssistantOperation | null,
  ): Promise<Omit<AgentRunResult, 'iterations'> & { operationId?: string }> {
    const operations = services.assistantOperations;
    const operationId = pending?.id ?? createId();
    if (pending) await operations.cancel(operationId);
    const id = pending ? createId() : operationId;
    const rawTarget: AssistantTarget = plan.target ?? { query: plan.title, terms: plan.title ? [plan.title] : [], dateExpr: plan.dateExpr, timeExpr: plan.timeExpr, period: null, kind: 'auto' };
    const target: AssistantTarget = {
      ...rawTarget,
      terms: rawTarget.terms.length ? rawTarget.terms : rawTarget.query ? [rawTarget.query] : [],
      period: rawTarget.period ?? inferTimePeriod(input.userMessage),
    };
    const candidates = await operations.resolveCandidates(target);
    const summary = candidates.length
      ? `找到 ${candidates.length} 条记录：\n${candidates.slice(0, 10).map(formatCandidate).join('\n')}`
      : '没有找到符合条件的记录。';
    await operations.create({ id, conversationId: input.conversationId ?? null, userMessage: input.userMessage, action: 'query', payload: { target } });
    await operations.markSucceeded(id, { summary, targetType: null, targetId: null });
    return this.reply(summary, id);
  }

  private reply(text: string, operationId?: string): Omit<AgentRunResult, 'iterations'> & { operationId?: string } {
    return { finalText: text, toolCalls: [], pendingConfirmation: null, operationId };
  }

  private async fail(operations: ServiceRegistry['assistantOperations'], operationId: string, error: unknown): Promise<Omit<AgentRunResult, 'iterations'> & { operationId?: string }> {
    const message = error instanceof Error ? error.message : '操作没有完成。';
    await operations.markFailed(operationId, message);
    return this.reply(`操作没有完成：${message}`, operationId);
  }

  private async resolveModel(agent: AiAgent): Promise<AiModel> {
    const services = getServiceRegistry();
    const models = await services.models.list();
    const enabled = models.filter((model) => model.isEnabled === 1);
    if (agent.modelId) {
      const bound = enabled.find((model) => model.id === agent.modelId);
      if (bound) return bound;
    }
    const fallback = enabled.find((model) => model.isDefault === 1) ?? enabled[0];
    if (!fallback) throw new Error('请先在设置中启用一个模型。');
    return fallback;
  }
}
