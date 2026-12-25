import type { CategoryService, MemoService, ReminderService } from '@/services';
import type { ToolCall, ToolExecutionResult } from '../types';
import { TimeParser } from '../timeParser';
import type { ToolRegistry } from './toolRegistry';

export interface ToolExecutionContext {
  confirmations?: Record<string, boolean>;
  now?: number;
}

export interface ToolServices {
  memo: MemoService;
  category: CategoryService;
  reminder: ReminderService;
}

export class ToolExecutor {
  private readonly timeParser = new TimeParser();

  constructor(
    private readonly registry: ToolRegistry,
    private readonly services: ToolServices,
  ) {}

  async execute(call: ToolCall, context: ToolExecutionContext = {}): Promise<ToolExecutionResult> {
    const definition = this.registry.get(call.name);
    if (!definition) {
      return this.error(call, `未授权或不存在的工具：${call.name}`);
    }
    if (definition.requiresConfirmation && !context.confirmations?.[call.id]) {
      return {
        toolCallId: call.id,
        name: call.name,
        status: 'confirmation_required',
        content: await this.buildPreview(call),
        confirmationId: call.id,
      };
    }
    try {
      const args = this.registry.validate(call);
      const content = await this.dispatch(call.name, args, context);
      return { toolCallId: call.id, name: call.name, status: 'ok', content };
    } catch (error) {
      return this.error(call, error instanceof Error ? error.message : '工具执行失败。');
    }
  }

  private async dispatch(name: string, args: Record<string, unknown>, context: ToolExecutionContext): Promise<string> {
    switch (name) {
      case 'query_memos': {
        const rows = await this.services.memo.list({
          search: typeof args.query === 'string' ? args.query : undefined,
          categoryId: Object.prototype.hasOwnProperty.call(args, 'category_id') ? (args.category_id as string | null) : undefined,
          status: args.status === 'active' || args.status === 'completed' ? args.status : undefined,
          limit: typeof args.limit === 'number' ? args.limit : undefined,
        });
        return JSON.stringify(rows);
      }
      case 'create_memo': {
        if (typeof args.title !== 'string' || !args.title.trim()) {
          throw new Error('create_memo 的 title 必填。');
        }
        if (args.repeat_rule) {
          throw new Error('重复规则需通过 set_reminder 设置；原生提醒将在后续阶段接入。');
        }
        const schedule = this.parseSchedule(args, context.now);
        const memo = await this.services.memo.create({
          title: args.title,
          content: typeof args.content === 'string' ? args.content : '',
          remarks: typeof args.remarks === 'string' ? args.remarks : '',
          categoryId: args.category_id === null || typeof args.category_id === 'string' ? args.category_id : null,
          scheduledAt: schedule?.timestamp ?? null,
          timezone: schedule?.timezone ?? null,
          priority: args.priority === 'important' || args.priority === 'urgent' ? args.priority : 'normal',
          source: 'ai',
        });
        return JSON.stringify({ id: memo.id, title: memo.title, scheduled_at: memo.scheduledAt, warning: schedule?.warning ?? null });
      }
      case 'update_memo': {
        const id = String(args.id ?? '');
        const patch: Record<string, unknown> = {};
        for (const key of ['title', 'content', 'remarks', 'priority'] as const) {
          if (typeof args[key] === 'string') {
            patch[key] = args[key];
          }
        }
        if (Object.prototype.hasOwnProperty.call(args, 'category_id')) {
          patch.categoryId = args.category_id as string | null;
        }
        if (typeof args.date_expr === 'string' || typeof args.time_expr === 'string') {
          const schedule = this.parseSchedule(args, context.now);
          if (schedule) {
            patch.scheduledAt = schedule.timestamp;
            patch.timezone = schedule.timezone;
          }
        }
        const memo = await this.services.memo.update(id, patch as never);
        return JSON.stringify(memo ?? { error: '备忘录不存在' });
      }
      case 'delete_memo':
        return JSON.stringify({ deleted: await this.services.memo.remove(String(args.id)) });
      case 'complete_memo':
        return JSON.stringify(await this.services.memo.complete(String(args.id)));
      case 'reopen_memo':
        return JSON.stringify(await this.services.memo.reopen(String(args.id)));
      case 'update_category': {
        const memo = await this.services.memo.update(String(args.memo_id), { categoryId: args.category_id as string | null });
        return JSON.stringify(memo ?? { error: '备忘录不存在' });
      }
      case 'query_calendar': {
        const rows = await this.services.memo.list({ status: 'active' });
        const scheduled = rows.filter((item) => item.scheduledAt);
        return JSON.stringify(scheduled.map((item) => ({
          id: item.id,
          title: item.title,
          scheduled_at: item.scheduledAt,
          timezone: item.timezone,
          category: item.categoryName,
          status: item.status,
        })));
      }
      case 'set_reminder':
      case 'cancel_reminder':
        throw new Error('原生提醒将在后续阶段接入，当前请先保存计划时间。');
      case 'batch_update':
        throw new Error('批量操作将在撤销机制阶段接入，请逐条处理。');
      default:
        throw new Error(`工具 ${name} 尚未实现。`);
    }
  }

  private parseSchedule(args: Record<string, unknown>, now?: number): { timestamp: number | null; timezone: string; warning: string | null } | null {
    const hasDate = typeof args.date_expr === 'string' && args.date_expr;
    const hasTime = typeof args.time_expr === 'string' && args.time_expr;
    if (!hasDate && !hasTime) {
      return null;
    }
    const parsed = this.timeParser.parse(
      {
        dateExpr: typeof args.date_expr === 'string' ? args.date_expr : null,
        timeExpr: typeof args.time_expr === 'string' ? args.time_expr : null,
        repeatRule: typeof args.repeat_rule === 'string' ? args.repeat_rule : null,
      },
      now ?? Date.now(),
    );
    if (parsed.clarification) {
      throw new Error(parsed.warning ?? '时间表达不完整，请追问确认。');
    }
    return { timestamp: parsed.timestamp, timezone: parsed.timezone, warning: parsed.warning };
  }

  private async buildPreview(call: ToolCall): Promise<string> {
    if (call.name === 'delete_memo') {
      const id = String(this.tryParse(call)?.id ?? '');
      const memo = await this.services.memo.findById(id);
      return JSON.stringify({ action: '删除备忘录', id, title: memo?.title ?? '未知' });
    }
    if (call.name === 'batch_update') {
      const args = this.tryParse(call);
      return JSON.stringify({ action: '批量修改', ids: Array.isArray(args?.ids) ? args.ids.length : 0 });
    }
    return JSON.stringify({ action: call.name, arguments: call.arguments });
  }

  private tryParse(call: ToolCall): Record<string, unknown> | null {
    try {
      return JSON.parse(call.arguments) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  private error(call: ToolCall, message: string): ToolExecutionResult {
    return { toolCallId: call.id, name: call.name, status: 'error', content: JSON.stringify({ error: message }) };
  }
}