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
  type AssistantClearableField,
  type AssistantMemoStatusUpdate,
  type AssistantReminderAction,
  type AssistantTarget,
  type AssistantTimePeriod,
  type ChatMessage,
} from '@/ai';
import { getSecret } from '@/security';
import type { AiAgent, AiModel, Memo } from '@/types/models';
import { createId } from '@/utils/id';
import { applyExplicitAdvanceReminder } from '@/utils/reminderOffset';
import { reminderTriggerAt } from '@/utils/reminderTime';
import { firstFutureReminderOccurrence, isSupportedReminderRepeatRule, normalizeReminderRepeatRule } from '@/utils/reminderRepeat';
import type { AssistantMemoUpdatePatch, AssistantOperation, OperationCandidate } from './assistantOperationService';
import type { AssistantActionCard } from '@/types/assistantCards';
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
  card?: AssistantActionCard;
  revertedOperationId?: string;
}

type ChatActionResult = Omit<AgentRunResult, 'iterations'> & {
  operationId?: string;
  card?: AssistantActionCard;
  revertedOperationId?: string;
};

interface CreateArgs {
  title: string | null;
  content: string | null;
  categoryName: string | null;
  dateExpr: string | null;
  timeExpr: string | null;
  remindBeforeMinutes: number | null;
  remindAfterMinutes: number | null;
  remindInMinutes: number | null;
  repeatRule: string | null;
  priority: 'normal' | 'important' | 'urgent' | null;
  scheduleRequested: boolean;
}

interface UpdateArgs {
  title: string | null;
  content: string | null;
  categoryName: string | null;
  dateExpr: string | null;
  timeExpr: string | null;
  remindBeforeMinutes: number | null;
  remindAfterMinutes: number | null;
  remindInMinutes: number | null;
  priority: 'normal' | 'important' | 'urgent' | null;
  status: AssistantMemoStatusUpdate | null;
  reminderAction: AssistantReminderAction | null;
  clearFields: AssistantClearableField[];
  scheduleRequested: boolean;
}

function updateArgs(plan: AssistantPlan, payload?: Record<string, unknown>): UpdateArgs {
  const previous = payload?.updateArgs && typeof payload.updateArgs === 'object'
    ? payload.updateArgs as Partial<UpdateArgs>
    : {};
  const clearFields = new Set<AssistantClearableField>([...(previous.clearFields ?? []), ...plan.clearFields]);
  if (plan.content !== null) clearFields.delete('content');
  if (plan.categoryName !== null) clearFields.delete('category');
  if (plan.dateExpr !== null || plan.timeExpr !== null) clearFields.delete('schedule');
  const remindInMinutes = plan.remindInMinutes ?? previous.remindInMinutes ?? null;
  return {
    title: plan.title ?? previous.title ?? null,
    content: plan.content ?? previous.content ?? null,
    categoryName: plan.categoryName ?? previous.categoryName ?? null,
    dateExpr: plan.dateExpr ?? previous.dateExpr ?? null,
    timeExpr: plan.timeExpr ?? previous.timeExpr ?? null,
    remindBeforeMinutes: plan.remindBeforeMinutes ?? previous.remindBeforeMinutes ?? null,
    remindAfterMinutes: plan.remindAfterMinutes ?? previous.remindAfterMinutes ?? null,
    remindInMinutes: remindInMinutes === 0 ? null : remindInMinutes,
    priority: plan.priority ?? previous.priority ?? null,
    status: plan.status ?? previous.status ?? null,
    reminderAction: plan.reminderAction ?? previous.reminderAction ?? null,
    clearFields: [...clearFields],
    scheduleRequested: Boolean(previous.scheduleRequested || plan.scheduleRequested || plan.dateExpr || plan.timeExpr),
  };
}

function createArgs(plan?: AssistantPlan, payload?: Record<string, unknown>): CreateArgs {
  const source = payload ?? {};
  const remindInMinutes = plan?.remindInMinutes ?? (typeof source.remindInMinutes === 'number' ? source.remindInMinutes : null);
  return {
    title: plan?.title ?? (typeof source.title === 'string' ? source.title : null),
    content: plan?.content ?? (typeof source.content === 'string' ? source.content : null),
    categoryName: plan?.categoryName ?? (typeof source.categoryName === 'string' ? source.categoryName : null),
    dateExpr: plan?.dateExpr ?? (typeof source.dateExpr === 'string' ? source.dateExpr : null),
    timeExpr: plan?.timeExpr ?? (typeof source.timeExpr === 'string' ? source.timeExpr : null),
    remindBeforeMinutes: plan?.remindBeforeMinutes ?? (typeof source.remindBeforeMinutes === 'number' ? source.remindBeforeMinutes : null),
    remindAfterMinutes: plan?.remindAfterMinutes ?? (typeof source.remindAfterMinutes === 'number' ? source.remindAfterMinutes : null),
    remindInMinutes: remindInMinutes === 0 ? null : remindInMinutes,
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

function localClockText(timestamp: number): string {
  const value = new Date(timestamp);
  return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
}

function localDateText(timestamp: number): string {
  const value = new Date(timestamp);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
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
    const effectivePrompt = await services.prompts.getEffective(agent.id);
    const categories = await services.category.listEnabled();
    const pending = await services.assistantOperations.findLatestAwaiting(input.conversationId);
    const now = Date.now();
    // 事项上下文每轮常驻注入：意图判断交给模型，APP 只负责保证模型始终看得到数据。
    const [pendingMemos, completedMemos, notes, deletedMemos] = await Promise.all([
      services.memo.list({ smartView: 'pending' }),
      services.memo.list({ smartView: 'completed' }),
      services.quickNotes.list(false),
      services.memo.list({ smartView: 'deleted' }),
    ]);
    const knownItems: Array<{ type: 'memo' | 'note'; id?: string | null; title: string; scheduledAt?: number | null; status?: 'active' | 'completed'; deleted?: boolean }> = [
      ...pendingMemos.slice(0, 40).map((memo) => ({ type: 'memo' as const, id: memo.id, title: memo.title, scheduledAt: memo.scheduledAt, status: memo.status })),
      ...notes.slice(0, 10).map((note) => ({ type: 'note' as const, id: note.id, title: note.title, scheduledAt: null })),
      ...completedMemos.slice(0, 10).map((memo) => ({ type: 'memo' as const, id: memo.id, title: memo.title, scheduledAt: memo.scheduledAt, status: memo.status })),
      ...deletedMemos
        .filter((memo) => memo.deletedAt !== null && memo.deletedAt > now - 7 * 86_400_000)
        .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))
        .slice(0, 5)
        .map((memo) => ({ type: 'memo' as const, id: memo.id, title: memo.title, scheduledAt: memo.scheduledAt, status: memo.status, deleted: true })),
    ];
    const systemPrompt = buildAssistantSystemPrompt({
      editablePrompt: effectivePrompt.content || DEFAULT_ASSISTANT_PROMPT,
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

    const { plan: parsedPlan, attempts } = await this.requestPlan(client, messages, input.signal);
    const plan = applyExplicitAdvanceReminder(input.userMessage, parsedPlan);
    const result = await this.handlePlan(services, input, plan, pending, categories, now);
    await services.statistics.recordModelRequests(model.id, model.modelName, attempts);
    return { agent, model, result: { ...result, iterations: attempts }, finalText: result.finalText, operationId: result.operationId, card: result.card, revertedOperationId: result.revertedOperationId };
  }

  private async rescheduleFallbackCreatePlan(
    services: ServiceRegistry,
    args: UpdateArgs,
    target: AssistantTarget,
    matches: OperationCandidate[],
  ): Promise<AssistantPlan | null> {
    if (args.status !== null || args.reminderAction !== null || args.clearFields.length > 0) return null;
    if (args.dateExpr === null && args.timeExpr === null && args.remindInMinutes === null) return null;
    if (matches.length > 1) return null;
    if (matches.length === 1) {
      const only = await services.memo.findById((matches[0] as OperationCandidate).id);
      if (!only || only.deletedAt !== null || only.status !== 'completed') return null;
    }
    const title = (args.title ?? target.query ?? target.terms[0] ?? '').trim();
    if (!title) return null;
    return {
      action: 'create',
      title,
      content: args.content,
      categoryName: args.categoryName,
      dateExpr: args.dateExpr,
      timeExpr: args.timeExpr,
      repeatRule: null,
      priority: args.priority,
      scheduleRequested: true,
      revertPrevious: false,
      remindBeforeMinutes: args.remindBeforeMinutes,
      remindAfterMinutes: args.remindAfterMinutes,
      remindInMinutes: args.remindInMinutes,
      status: null,
      reminderAction: null,
      clearFields: [],
      target: null,
      candidateIndex: null,
      candidateIndexes: [],
      reply: null,
    };
  }

  private async restoreDeletedByShortCode(services: ServiceRegistry, shortCode: string): Promise<Memo | null> {
    const code = String(shortCode ?? '').trim().toLowerCase().replace(/[^0-9a-z]/g, '');
    if (!code) return null;
    const deletedMemos = await services.memo.list({ smartView: 'deleted' });
    const hits = deletedMemos.filter((memo) => memo.id.toLowerCase().startsWith(code));
    const hit = hits.length === 1 ? hits[0] : undefined;
    if (!hit) return null;
    return services.memo.restore(hit.id);
  }

  private isRestoreOnlyUpdate(args: UpdateArgs): boolean {
    return args.title === null && args.content === null && args.categoryName === null
      && args.dateExpr === null && args.timeExpr === null
      && args.remindBeforeMinutes === null && args.remindAfterMinutes === null && args.remindInMinutes === null
      && args.priority === null && args.reminderAction === null && args.clearFields.length === 0;
  }

  private async restoreDeletedMemoReply(services: ServiceRegistry, operationId: string, memo: Memo, now: number): Promise<ChatActionResult> {
    const operations = services.assistantOperations;
    let reminderWarning: string | null = null;
    let reminderScheduled: boolean | null = null;
    let reminderAt: number | null = null;
    if (memo.scheduledAt !== null && memo.scheduledAt > now) {
      try {
        const previous = await services.reminder.findByMemoId(memo.id);
        await services.reminder.schedule(memo.id, memo.scheduledAt, previous?.repeatRule ?? null);
        const scheduled = await services.reminder.findByMemoId(memo.id);
        reminderScheduled = scheduled?.status === 'scheduled';
        reminderAt = reminderScheduled ? scheduled?.remindAt ?? null : null;
        if (!reminderScheduled) reminderWarning = '提醒未成功注册，可在详情页手动开启。';
      } catch (error) {
        reminderScheduled = false;
        reminderWarning = error instanceof Error ? error.message : '提醒注册失败。';
      }
    }
    const summary = `已恢复备忘录「${memo.title}」。`;
    const card: AssistantActionCard = {
      version: 1,
      action: 'update',
      occurredAt: memo.updatedAt,
      operationId,
      feedback: 'pending',
      notice: reminderWarning,
      items: [{
        targetType: 'memo', title: memo.title, content: memo.content,
        scheduledAt: memo.scheduledAt, reminderAt,
        reminderStatus: reminderScheduled ? 'scheduled' as const : undefined,
        remindBeforeMinutes: memo.remindBeforeMinutes, remindAfterMinutes: memo.remindAfterMinutes,
        changes: ['已从回收站恢复'],
      }],
    };
    await operations.markSucceeded(operationId, {
      summary, targetType: 'memo', targetId: memo.id, reversible: false, reverted: false,
      changedFields: ['deletedAt'], reminderScheduled, reminderWarning, card,
    });
    return this.reply(summary, operationId, card);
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
  ): Promise<ChatActionResult> {
    const operations = services.assistantOperations;
    if (plan.revertPrevious || plan.action === 'revert_update') {
      if (pending) await operations.cancel(pending.id);
      return this.handleRevertUpdate(services, input);
    }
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

    if (plan.action === 'delete' && /(取消提醒|关闭提醒|不要提醒|去掉提醒|关掉提醒|关闭闹钟|关掉闹钟)/.test(input.userMessage)) {
      // 关闭提醒是修改备忘录的提醒开关，绝不进入删除流程。
      plan = { ...plan, action: 'update', title: null, content: null, categoryName: null, dateExpr: null, timeExpr: null, priority: null, reminderAction: 'disable', clearFields: [], status: null };
    }

    let current = pending;
    const continuingCreate = pending?.action === 'create' && plan.action === 'create';
    const continuingDelete = pending?.action === 'delete' && plan.action === 'delete' && (plan.candidateIndexes.length > 0 || plan.candidateIndex !== null || Boolean(plan.target));
    const continuingUpdate = pending?.action === 'update' && plan.action === 'update';
    if (pending && !continuingCreate && !continuingDelete && !continuingUpdate) {
      await operations.cancel(pending.id);
      current = null;
    }

    if (plan.action === 'create') return this.handleCreate(services, input, plan, current, categories, now);
    if (plan.action === 'delete') return this.handleDelete(services, input, plan, continuingDelete ? current : null);
    if (plan.action === 'update') return this.handleUpdate(services, input, plan, continuingUpdate ? current : null, categories, now);
    return this.handleQuery(services, input, plan, current?.action === 'query' ? current : null);
  }

  private async handleCreate(
    services: ServiceRegistry,
    input: SendMessageInput,
    plan: AssistantPlan,
    pending: AssistantOperation | null,
    categories: Array<{ id: string; name: string; enabled: number }>,
    now: number,
  ): Promise<ChatActionResult> {
    const operations = services.assistantOperations;
    const args = createArgs(plan, pending?.payload);
    const explicitReminderLanguage = /(提醒我|提醒一下|叫我|日程|安排一下|预约|到点|定时)/.test(input.userMessage);
    const payload = { ...args } as unknown as Record<string, unknown>;
    const operationId = pending?.id ?? createId();
    if (pending) await operations.updatePlanned(pending.id, 'create', payload);
    else await operations.create({ id: operationId, conversationId: input.conversationId ?? null, userMessage: input.userMessage, action: 'create', payload });

    if (args.repeatRule && !isSupportedReminderRepeatRule(args.repeatRule)) {
      const message = '目前只支持每小时、每天、每周或每月重复提醒，本次没有写入。请在新建备忘录页手动设置。';
      await operations.markFailed(operationId, message);
      return this.reply(message, operationId);
    }
    const repeatRule = normalizeReminderRepeatRule(args.repeatRule);

    const combinedText = `${args.title ?? ''} ${args.content ?? ''}`.trim();
    if (!args.title && !args.content) {
      const question = '你想记下什么内容？';
      await operations.awaitInput(operationId, 'create', payload, question, input.userMessage);
      return this.reply(question, operationId);
    }

    let scheduledAt: number | null = null;
    let scheduledTimezone: string | null = null;
    if (args.dateExpr || args.timeExpr) {
      if (args.remindInMinutes !== null) {
        const message = '请只保留一个提醒基准：要么告诉我具体日期时间，要么告诉我多少分钟之后提醒。';
        await operations.markFailed(operationId, message);
        return this.reply(message, operationId);
      }
      const parsed = new TimeParser().parse({ dateExpr: args.dateExpr, timeExpr: args.timeExpr, repeatRule: args.repeatRule }, now);
      if (repeatRule && parsed.timestamp !== null && parsed.clarification === 'past_time') {
        scheduledAt = firstFutureReminderOccurrence(parsed.timestamp, repeatRule, now);
        if (scheduledAt === null) {
          const message = '无法计算下一次重复提醒时间，请换一个更近的开始时间。';
          await operations.markFailed(operationId, message);
          return this.reply(message, operationId);
        }
        scheduledTimezone = parsed.timezone;
      } else if (parsed.clarification || parsed.timestamp === null) {
        const question = parsed.clarification === 'past_time'
          ? '这个时间已经过去了，请告诉我新的具体日期和时间。'
          : args.dateExpr && !args.timeExpr ? '具体几点？请告诉我时间。' : '我还没听清具体日期和时间，能再说得具体一些吗？';
        await operations.awaitInput(operationId, 'create', { ...payload, scheduleRequested: true }, question, input.userMessage);
        return this.reply(question, operationId);
      } else {
        scheduledAt = parsed.timestamp;
        scheduledTimezone = parsed.timezone;
      }
    } else if (args.remindInMinutes !== null) {
      if (args.remindInMinutes <= 0) {
        const message = '延后提醒的分钟数必须大于 0。';
        await operations.markFailed(operationId, message);
        return this.reply(message, operationId);
      }
      scheduledAt = now + args.remindInMinutes * 60_000;
      scheduledTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
    } else if (args.remindBeforeMinutes !== null || args.remindAfterMinutes !== null) {
      const question = '提前或延后提醒需要一个明确的事项时间，请告诉我具体日期和时间。';
      await operations.awaitInput(operationId, 'create', { ...payload, scheduleRequested: true }, question, input.userMessage);
      return this.reply(question, operationId);
    }
    if (repeatRule && scheduledAt === null) {
      const question = '重复提醒需要开始日期和具体时间，请告诉我第一次提醒安排在什么时候。';
      await operations.awaitInput(operationId, 'create', { ...payload, repeatRule, scheduleRequested: true }, question, input.userMessage);
      return this.reply(question, operationId);
    }

    if (scheduledAt !== null) {
      const remindBeforeMinutes = args.remindBeforeMinutes ?? 0;
      const remindAfterMinutes = args.remindAfterMinutes ?? 0;
      if (remindBeforeMinutes > 0 && remindAfterMinutes > 0) {
        const message = '一条提醒不能同时设置提前和延后，请只保留一种方式。';
        await operations.markFailed(operationId, message);
        return this.reply(message, operationId);
      }
      const title = args.title || args.content!.slice(0, 40);
      const category = args.categoryName
        ? categories.find((item) => item.name === args.categoryName) ?? categories.find((item) => args.categoryName && item.name.includes(args.categoryName))
        : null;
      try {
        const result = await operations.createMemo(operationId, {
          title,
          content: args.content && args.content !== title ? args.content : '',
          categoryId: category?.id ?? null,
          scheduledAt,
          timezone: scheduledTimezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'Asia/Shanghai',
          remindBeforeMinutes,
          remindAfterMinutes,
          repeatRule,
          priority: args.priority ?? 'normal',
        });
        return this.reply(result.summary, operationId, result.card);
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
      return this.reply(result.summary, operationId, result.card);
    } catch (error) {
      return this.fail(operations, operationId, error);
    }
  }

  private async handleDelete(
    services: ServiceRegistry,
    input: SendMessageInput,
    plan: AssistantPlan,
    pending: AssistantOperation | null,
  ): Promise<ChatActionResult> {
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
          return this.reply(result.summary, operationId, result.card);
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
    let candidates = await operations.resolveCandidates(target);
    if (!candidates.length && (target.dateExpr || target.timeExpr || target.period)) {
      // 时间线索可能说错或与记录对不上：先去掉时间条件按词义重试，不让删除落空。
      candidates = await operations.resolveCandidates({ ...target, dateExpr: null, timeExpr: null, period: null });
    }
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
      return this.reply(result.summary, freshId, result.card);
    } catch (error) {
      return this.fail(operations, freshId, error);
    }
  }

  private async handleRevertUpdate(
    services: ServiceRegistry,
    input: SendMessageInput,
  ): Promise<ChatActionResult> {
    const operations = services.assistantOperations;
    const operation = await operations.findLatestSucceededUpdate(input.conversationId);
    if (!operation) {
      return this.reply('当前会话里还没有可以还原的修改。');
    }
    if (operation.result?.reverted === true) {
      return this.reply('刚才那次修改已经还原过了，不需要重复还原。', operation.id);
    }
    try {
      const { memo, reminderWarning } = await operations.revertLatestUpdate(operation.id);
      const restoredTime = memo.scheduledAt
        ? `，计划时间 ${new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(memo.scheduledAt))}`
        : '';
      const warning = reminderWarning ? ` 提醒状态还原提示：${reminderWarning}` : '';
      return { ...this.reply(`已把刚才改错的内容还原：${memo.title}${restoredTime}。${warning}`, operation.id), revertedOperationId: operation.id };
    } catch (error) {
      return this.reply(`自动还原没有完成：${error instanceof Error ? error.message : '未知错误'}`, operation.id);
    }
  }

  private async handleUpdate(
    services: ServiceRegistry,
    input: SendMessageInput,
    plan: AssistantPlan,
    pending: AssistantOperation | null,
    categories: Array<{ id: string; name: string; enabled: number }>,
    now: number,
  ): Promise<ChatActionResult> {
    const operations = services.assistantOperations;
    const previousPayload = pending?.payload ?? {};
    const args = updateArgs(plan, previousPayload);
    const operationId = pending?.id ?? createId();
    let payload: Record<string, unknown> = { ...previousPayload, updateArgs: args as unknown as Record<string, unknown> };
    if (!pending) {
      await operations.create({ id: operationId, conversationId: input.conversationId ?? null, userMessage: input.userMessage, action: 'update', payload });
    }

    let selected = payload.selected && typeof payload.selected === 'object'
      ? payload.selected as OperationCandidate
      : null;
    const candidates = candidateList(payload.candidates);
    const requestedIndexes = plan.candidateIndexes.length ? plan.candidateIndexes : plan.candidateIndex !== null ? [plan.candidateIndex] : [];
    if (!selected && candidates.length && requestedIndexes.length) {
      if (requestedIndexes.length !== 1) {
        const question = '一次只能修改一条备忘录，请告诉我一个序号。';
        await operations.awaitInput(operationId, 'update', payload, question, input.userMessage);
        return this.reply(question, operationId);
      }
      selected = candidates[requestedIndexes[0]! - 1] ?? null;
      if (!selected) {
        const question = `请回复 1 到 ${candidates.length} 之间的序号。`;
        await operations.awaitInput(operationId, 'update', payload, question, input.userMessage);
        return this.reply(question, operationId);
      }
      payload = { ...payload, selected };
    }

    if (!selected && candidates.length > 1) {
      const question = `找到多条可能的备忘录，请告诉我要修改哪一条：\n${candidates.slice(0, 10).map(formatCandidate).join('\n')}`;
      await operations.awaitInput(operationId, 'update', payload, question, input.userMessage);
      return this.reply(question, operationId);
    }

    if (!selected) {
      const rawTarget = plan.target ?? (payload.target && typeof payload.target === 'object' ? payload.target as AssistantTarget : null);
      if (!rawTarget || (!rawTarget.query && rawTarget.terms.length === 0)) {
        const question = '你想修改哪一条备忘录？请告诉我事项的主要内容。';
        await operations.awaitInput(operationId, 'update', payload, question, input.userMessage);
        return this.reply(question, operationId);
      }
      const target: AssistantTarget = { ...rawTarget, kind: 'memo', terms: rawTarget.terms.length ? rawTarget.terms : rawTarget.query ? [rawTarget.query] : [] };
      payload = { ...payload, target };
      if (args.status === 'active' && target.id) {
        const restored = await this.restoreDeletedByShortCode(services, target.id);
        if (restored) {
          payload = { ...payload, target, restoredDeletedId: restored.id };
          if (this.isRestoreOnlyUpdate(args)) {
            return this.restoreDeletedMemoReply(services, operationId, restored, now);
          }
          // 附带新字段的恢复：记录已回到正常列表，继续走普通修改流程应用新字段。
        }
      }
      let matches = await operations.resolveCandidates(target, now, { includeCompleted: true });
      if (!matches.length && (target.dateExpr || target.timeExpr || target.period)) {
        // 模型可能把要改成的新时间误填进 target，或旧时间线索有偏差：先去掉时间条件按词义重试，再考虑新建兜底。
        matches = await operations.resolveCandidates({ ...target, dateExpr: null, timeExpr: null, period: null }, now, { includeCompleted: true });
      }
      const fallbackPlan = await this.rescheduleFallbackCreatePlan(services, args, target, matches);
      if (fallbackPlan) {
        // 修改意图匹配不到进行中的记录（或只匹配到已完成旧记录）且带了新时间：语义匹配后直接新建，不让操作落空。
        await operations.cancel(operationId);
        return this.handleCreate(services, input, fallbackPlan, null, categories, now);
      }
      if (!matches.length) {
        const message = `没有找到与「${target.query ?? target.terms[0] ?? ''}」匹配的备忘录，本次没有修改。`;
        await operations.markFailed(operationId, message);
        return this.reply(message, operationId);
      }
      if (matches.length > 1) {
        const shown = matches.slice(0, 10);
        const question = `找到多条可能的备忘录，请告诉我要修改哪一条：\n${shown.map(formatCandidate).join('\n')}`;
        await operations.awaitInput(operationId, 'update', { ...payload, candidates: shown }, question, input.userMessage);
        return this.reply(question, operationId);
      }
      selected = matches[0] as OperationCandidate;
      payload = { ...payload, selected };
    }

    await operations.updatePlanned(operationId, 'update', payload, 'memo', selected.id);
    const before = await services.memo.findById(selected.id);
    if (!before || before.deletedAt !== null) {
      return this.fail(operations, operationId, new Error('要修改的备忘录不存在或已被删除。'));
    }

    const patch: AssistantMemoUpdatePatch = {};
    try {
      if (args.title !== null) {
        const title = args.title.trim();
        if (!title) throw new Error('修改后的标题不能为空。');
        if (title !== before.title) patch.title = title;
      }
      if (args.content !== null) {
        if (args.content !== before.content) patch.content = args.content;
      } else if (args.clearFields.includes('content') && before.content) {
        patch.content = '';
      }
      if (args.clearFields.includes('category')) {
        if (before.categoryId !== null) patch.categoryId = null;
      } else if (args.categoryName !== null) {
        const categoryName = args.categoryName.trim();
        const uncategorized = /^(未分类|无分类|没有分类)$/.test(categoryName);
        const category = uncategorized ? null : categories.find((item) => item.name === categoryName) ?? categories.find((item) => categoryName && item.name.includes(categoryName));
        if (!uncategorized && !category) throw new Error(`没有找到可用分类「${categoryName}」。`);
        const nextCategoryId = category?.id ?? null;
        if (nextCategoryId !== before.categoryId) patch.categoryId = nextCategoryId;
      }

      if (args.clearFields.includes('schedule')) {
        if (before.scheduledAt !== null) {
          patch.scheduledAt = null;
          patch.timezone = null;
          patch.reminderAction = 'disable';
          if (before.remindBeforeMinutes !== 0) patch.remindBeforeMinutes = 0;
          if (before.remindAfterMinutes !== 0) patch.remindAfterMinutes = 0;
        }
      } else if (args.dateExpr !== null || args.timeExpr !== null) {
        let dateExpr = args.dateExpr;
        let timeExpr = args.timeExpr;
        if (dateExpr !== null && timeExpr === null) {
          if (before.scheduledAt === null) {
            const question = '具体几点？请告诉我修改后的时间。';
            await operations.awaitInput(operationId, 'update', payload, question, input.userMessage);
            return this.reply(question, operationId);
          }
          timeExpr = localClockText(before.scheduledAt);
        } else if (timeExpr !== null && dateExpr === null && before.scheduledAt !== null) {
          dateExpr = localDateText(before.scheduledAt);
        }
        const parsed = new TimeParser().parse({ dateExpr, timeExpr, repeatRule: null }, now);
        if (parsed.clarification || parsed.timestamp === null) {
          const question = parsed.clarification === 'past_time'
            ? '修改后的时间已经过去了，请告诉我新的具体日期和时间。'
            : '我还没听清要改成什么日期和时间，请说得具体一些。';
          await operations.awaitInput(operationId, 'update', payload, question, input.userMessage);
          return this.reply(question, operationId);
        }
        if (parsed.timestamp !== before.scheduledAt || parsed.timezone !== before.timezone) {
          patch.scheduledAt = parsed.timestamp;
          patch.timezone = parsed.timezone;
        }
      } else if (args.scheduleRequested) {
        const question = '要改成什么日期和时间？请说具体一点。';
        await operations.awaitInput(operationId, 'update', payload, question, input.userMessage);
        return this.reply(question, operationId);
      }

      if (args.priority && args.priority !== before.priority) patch.priority = args.priority;
      const leadRequested = args.remindBeforeMinutes !== null || args.remindAfterMinutes !== null || args.remindInMinutes !== null;
      if (args.remindInMinutes !== null) {
        if (args.remindInMinutes <= 0) throw new Error('延后提醒的分钟数必须大于 0。');
        patch.scheduledAt = now + args.remindInMinutes * 60_000;
        patch.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
      }
      if (args.remindBeforeMinutes !== null && args.remindAfterMinutes !== null && args.remindBeforeMinutes > 0 && args.remindAfterMinutes > 0) {
        throw new Error('一条提醒不能同时设置提前和延后，请只保留一种方式。');
      }
      if (args.remindBeforeMinutes !== null && args.remindBeforeMinutes !== before.remindBeforeMinutes) {
        patch.remindBeforeMinutes = args.remindBeforeMinutes;
      }
      if (args.remindBeforeMinutes !== null && args.remindAfterMinutes === null && before.remindAfterMinutes !== 0) patch.remindAfterMinutes = 0;
      if (args.remindAfterMinutes !== null && args.remindAfterMinutes !== before.remindAfterMinutes) {
        patch.remindAfterMinutes = args.remindAfterMinutes;
      }
      if (args.remindAfterMinutes !== null && args.remindAfterMinutes > 0 && before.remindBeforeMinutes !== 0) patch.remindBeforeMinutes = 0;
      if (args.remindInMinutes !== null) {
        patch.remindBeforeMinutes = 0;
        patch.remindAfterMinutes = 0;
      }
      if (args.status && args.status !== before.status) patch.status = args.status;

      const finalStatus = patch.status ?? before.status;
      const finalScheduledAt = patch.scheduledAt !== undefined ? patch.scheduledAt : before.scheduledAt;
      const finalBefore = patch.remindBeforeMinutes ?? before.remindBeforeMinutes;
      const finalAfter = patch.remindAfterMinutes ?? before.remindAfterMinutes;
      const finalTriggerAt = finalScheduledAt === null ? null : reminderTriggerAt(finalScheduledAt, finalBefore, finalAfter);
      if (args.reminderAction === 'enable' || (leadRequested && args.reminderAction !== 'disable')) {
        if (finalStatus === 'completed') throw new Error('已完成的备忘录不能开启提醒，请先重新打开。');
        if (finalScheduledAt === null || finalTriggerAt === null || finalTriggerAt <= now) {
          throw new Error(finalBefore > 0 ? `按提前 ${finalBefore} 分钟计算，提醒时间已经过去，请调整提前量或计划时间。` : '请先设置一个未来的计划时间，再开启提醒。');
        }
        patch.reminderAction = 'enable';
      } else if (args.reminderAction === 'disable') {
        patch.reminderAction = 'disable';
      }

      if (Object.keys(patch).length === 0) {
        const message = '没有识别到需要修改的内容，本次没有改动备忘录。';
        await operations.markFailed(operationId, message);
        return this.reply(message, operationId);
      }
      const reminderBefore = await services.reminder.findByMemoId(before.id);
      const outcome = await operations.updateMemo(operationId, before, reminderBefore, patch);
      const memo = outcome.memo;
      if (payload.restoredDeletedId === memo.id && outcome.reminderScheduled !== true && memo.status === 'active' && memo.scheduledAt !== null) {
        // 删除会连带取消提醒：恢复回来的记录只要计划时间仍在未来，就按原重复规则把提醒补挂回去。
        const triggerAt = reminderTriggerAt(memo.scheduledAt, memo.remindBeforeMinutes, memo.remindAfterMinutes);
        if (triggerAt > now) {
          try {
            await services.reminder.schedule(memo.id, triggerAt, reminderBefore?.repeatRule ?? null);
            outcome.reminderScheduled = true;
          } catch { /* 恢复主体已成功，提醒补挂失败不阻断本次修改 */ }
        }
      }
      const changes: string[] = [];
      if ('title' in patch) changes.push(`标题改为「${memo.title}」`);
      if ('content' in patch) changes.push(patch.content ? '内容已更新' : '内容已清空');
      if ('categoryId' in patch) changes.push(`分类改为「${categories.find((item) => item.id === memo.categoryId)?.name ?? '未分类'}」`);
      if ('scheduledAt' in patch) changes.push(patch.scheduledAt === null ? '已清除计划时间' : `计划时间改为 ${new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(patch.scheduledAt as number))}`);
      if (memo.remindBeforeMinutes > 0 && 'remindBeforeMinutes' in patch) {
        changes.push(`提前 ${memo.remindBeforeMinutes} 分钟提醒`);
      } else if (memo.remindAfterMinutes > 0 && 'remindAfterMinutes' in patch) {
        changes.push(`延后 ${memo.remindAfterMinutes} 分钟提醒`);
      } else if (args.remindInMinutes !== null) {
        changes.push(`${args.remindInMinutes} 分钟后提醒`);
      } else if ('remindBeforeMinutes' in patch || 'remindAfterMinutes' in patch) {
        changes.push('改为到点提醒');
      }
      if ('priority' in patch) changes.push(`优先级改为「${memo.priority === 'urgent' ? '紧急' : memo.priority === 'important' ? '重要' : '普通'}」`);
      if ('status' in patch) changes.push(memo.status === 'completed' ? '已标记为完成' : '已重新打开为待办');
      if ('reminderAction' in patch) {
        changes.push(patch.reminderAction === 'enable'
          ? outcome.reminderScheduled === false && outcome.reminderWarning ? '提醒未能成功开启' : '提醒已开启'
          : '提醒已关闭');
      }
      if (outcome.reminderWarning) changes.push(`提醒处理提示：${outcome.reminderWarning}`);
      const summary = `已修改备忘录「${memo.title}」：${changes.join('；')}。\n如果不是你想要的结果，可以撤回本次修改。`;
      const currentReminder = await services.reminder.findByMemoId(memo.id);
      const reminderAt = currentReminder?.status === 'scheduled' ? currentReminder.remindAt : null;
      const reminderStatus = currentReminder?.status === 'scheduled'
        ? 'scheduled' as const
        : currentReminder?.status === 'failed' || outcome.reminderWarning
          ? 'failed' as const
          : currentReminder?.status === 'cancelled' ? 'disabled' as const : undefined;
      const card: AssistantActionCard = {
        version: 1,
        action: 'update',
        occurredAt: memo.updatedAt,
        operationId,
        feedback: 'pending',
        notice: outcome.reminderWarning,
        items: [{
          targetType: 'memo', title: memo.title, content: memo.content,
          scheduledAt: memo.scheduledAt, reminderAt,
          reminderStatus,
          remindBeforeMinutes: memo.remindBeforeMinutes, remindAfterMinutes: memo.remindAfterMinutes,
          changes: changes.filter((change) => !change.startsWith('提醒处理提示：')),
        }],
      };
      const result = {
        summary,
        targetType: 'memo' as const,
        targetId: memo.id,
        reversible: true,
        reverted: false,
        changedFields: [...Object.keys(patch)],
        reminderScheduled: outcome.reminderScheduled,
        reminderWarning: outcome.reminderWarning,
        card,
      };
      await operations.markSucceeded(operationId, result);
      return this.reply(summary, operationId, card);
    } catch (error) {
      return this.fail(operations, operationId, error);
    }
  }

  private async handleQuery(
    services: ServiceRegistry,
    input: SendMessageInput,
    plan: AssistantPlan,
    pending: AssistantOperation | null,
  ): Promise<ChatActionResult> {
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

  private reply(text: string, operationId?: string, card?: AssistantActionCard): ChatActionResult {
    return { finalText: text, toolCalls: [], pendingConfirmation: null, operationId, card };
  }

  private async fail(operations: ServiceRegistry['assistantOperations'], operationId: string, error: unknown): Promise<ChatActionResult> {
    const message = error instanceof Error ? error.message : '操作没有完成。';
    await operations.markFailed(operationId, message);
    return this.reply(`操作没有完成：${message}`, operationId);
  }

  private async resolveModel(agent: AiAgent): Promise<AiModel> {
    const services = getServiceRegistry();
    const models = await services.models.list('chat');
    const enabled = models.filter((model) => model.isEnabled === 1);
    if (agent.modelId) {
      const bound = enabled.find((model) => model.id === agent.modelId);
      if (bound) return bound;
    }
    const fallback = enabled.find((model) => model.isDefault === 1) ?? enabled[0];
    if (!fallback) throw new Error('请先在模型配置中配置并启用一个对话模型。');
    return fallback;
  }
}
