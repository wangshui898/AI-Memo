import type { SqliteDriver } from '@/database';
import type { Memo, MemoPriority, Reminder, ReminderStatus } from '@/types/models';
import { formatDateTime } from '@/utils/format';
import type { AssistantTarget } from '@/ai/assistantProtocol';
import { buildMemoCreatedActionCard, type AssistantActionCard } from '@/types/assistantCards';
import type { DefaultClassificationService } from './classificationService';
import type { DefaultMemoService } from './memoService';
import type { DefaultQuickNoteService } from './quickNoteService';
import type { DefaultReminderService } from './reminderService';
import type { DefaultAlarmSettingsService } from './alarmSettingsService';
import type { UpdateMemoInput } from './contracts';
import { reminderTriggerAt } from '@/utils/reminderTime';
import { normalizeReminderRepeatRule, reminderRepeatLabel, type ReminderRepeatRule } from '@/utils/reminderRepeat';

export type AssistantOperationStatus = 'planned' | 'awaiting_input' | 'succeeded' | 'failed' | 'cancelled';
export type AssistantTargetType = 'memo' | 'note';

export interface AssistantOperation {
  id: string;
  conversationId: string | null;
  userMessage: string;
  action: string;
  status: AssistantOperationStatus;
  payload: Record<string, unknown>;
  clarification: string | null;
  targetType: AssistantTargetType | null;
  targetId: string | null;
  result: AssistantOperationResult | null;
  error: string | null;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export interface AssistantOperationResult {
  summary: string;
  targetType: AssistantTargetType | null;
  targetId: string | null;
  duplicate?: boolean;
  reminderScheduled?: boolean | null;
  reminderWarning?: string | null;
  reversible?: boolean;
  reverted?: boolean;
  changedFields?: string[];
  card?: AssistantActionCard;
}

export interface AssistantMemoSnapshot {
  id: string;
  title: string;
  content: string;
  remarks: string;
  categoryId: string | null;
  scheduledAt: number | null;
  timezone: string | null;
  remindBeforeMinutes: number;
  remindAfterMinutes: number;
  priority: MemoPriority;
  status: 'active' | 'completed';
  completedAt: number | null;
}

export interface AssistantReminderSnapshot {
  status: ReminderStatus | null;
  remindAt: number | null;
  repeatRule: string | null;
}

export interface AssistantMemoUpdatePatch {
  title?: string;
  content?: string;
  remarks?: string;
  categoryId?: string | null;
  scheduledAt?: number | null;
  timezone?: string | null;
  remindBeforeMinutes?: number;
  remindAfterMinutes?: number;
  priority?: MemoPriority;
  status?: 'active' | 'completed';
  reminderAction?: 'enable' | 'disable';
}

export interface OperationCandidate {
  type: AssistantTargetType;
  id: string;
  title: string;
  scheduledAt: number | null;
}

export interface AssistantMemoDraft {
  title: string;
  content: string;
  categoryId: string | null;
  scheduledAt: number;
  timezone: string;
  remindBeforeMinutes?: number;
  remindAfterMinutes?: number;
  repeatRule?: ReminderRepeatRule;
  priority: MemoPriority;
}

export interface AssistantNoteDraft {
  title: string;
  content: string;
}

interface OperationRow {
  id: string;
  conversation_id: string | null;
  user_message: string;
  action: string;
  status: AssistantOperationStatus;
  payload: string;
  clarification: string | null;
  target_type: AssistantTargetType | null;
  target_id: string | null;
  result: string | null;
  error: string | null;
  created_at: number;
  updated_at: number;
  completed_at: number | null;
}

function parseObject(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function mapOperation(row: OperationRow): AssistantOperation {
  let result: AssistantOperationResult | null = null;
  if (row.result) {
    try {
      result = JSON.parse(row.result) as AssistantOperationResult;
    } catch {
      result = null;
    }
  }
  return {
    id: row.id,
    conversationId: row.conversation_id,
    userMessage: row.user_message,
    action: row.action,
    status: row.status,
    payload: parseObject(row.payload),
    clarification: row.clarification,
    targetType: row.target_type,
    targetId: row.target_id,
    result,
    error: row.error,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    completedAt: row.completed_at === null ? null : Number(row.completed_at),
  };
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[\s，。,.!?！？、"'“”‘’：:；;（）()【】\[\]-]/g, '');
}

function startOfLocalDay(timestamp: number): number {
  const value = new Date(timestamp);
  value.setHours(0, 0, 0, 0);
  return value.getTime();
}

function dateRange(expr: string | null, now: number): [number, number] | null {
  if (!expr) return null;
  const value = expr.trim().toLowerCase();
  if (value === 'today' || value === '今天') {
    const start = startOfLocalDay(now);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return [start, end.getTime()];
  }
  if (value === 'tomorrow' || value === '明天') {
    const start = startOfLocalDay(now);
    const date = new Date(start);
    date.setDate(date.getDate() + 1);
    const end = new Date(date);
    end.setDate(end.getDate() + 1);
    return [date.getTime(), end.getTime()];
  }
  if (value === 'yesterday' || value === '昨天') {
    const start = startOfLocalDay(now);
    const date = new Date(start);
    date.setDate(date.getDate() - 1);
    return [date.getTime(), start];
  }
  const match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return null;
  const start = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();
  if (!Number.isFinite(start)) return null;
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return [start, end.getTime()];
}

function localClock(timestamp: number): [number, number] {
  const value = new Date(timestamp);
  return [value.getHours(), value.getMinutes()];
}

function parseClock(expr: string | null): [number, number] | null {
  if (!expr) return null;
  const clock = expr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (clock) return [Number(clock[1]), Number(clock[2])];
  const chinese = expr.trim().match(/^(上午|下午|晚上|中午)?\s*(\d{1,2})点(?:\s*(\d{1,2})分)?$/);
  if (!chinese) return null;
  let hour = Number(chinese[2]);
  if ((chinese[1] === '下午' || chinese[1] === '晚上') && hour < 12) hour += 12;
  if (chinese[1] === '中午' && hour < 11) hour += 12;
  if (chinese[1] === '上午' && hour === 12) hour = 0;
  return [hour, Number(chinese[3] ?? 0)];
}

const MATCH_SYNONYMS: string[][] = [
  ['饭局', '吃饭', '聚餐', '约饭', '用餐'],
  ['开会', '会议', '例会'],
  ['买东西', '购物', '采购'],
  ['取快递', '拿快递', '快递'],
  ['看病', '就医', '挂号', '复诊'],
];

function inPeriod(timestamp: number, period: AssistantTarget['period']): boolean {
  const hour = new Date(timestamp).getHours();
  if (period === 'morning') return hour >= 5 && hour < 12;
  if (period === 'noon') return hour >= 11 && hour < 15;
  if (period === 'afternoon') return hour >= 12 && hour < 18;
  if (period === 'evening') return hour >= 18 && hour < 24;
  return true;
}

export class AssistantOperationService {
  constructor(
    private readonly driver: SqliteDriver,
    private readonly memos: DefaultMemoService,
    private readonly notes: DefaultQuickNoteService,
    private readonly reminders: DefaultReminderService,
    private readonly classification?: DefaultClassificationService,
    private readonly alarmSettings?: DefaultAlarmSettingsService,
  ) {}

  async create(input: { id: string; conversationId: string | null; userMessage: string; action: string; payload: Record<string, unknown> }): Promise<AssistantOperation> {
    const now = Date.now();
    await this.driver.execute(
      `INSERT INTO assistant_operations (id, conversation_id, user_message, action, status, payload, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'planned', ?, ?, ?)`,
      [input.id, input.conversationId, input.userMessage, input.action, JSON.stringify(input.payload), now, now],
    );
    return (await this.findById(input.id)) as AssistantOperation;
  }

  async findById(id: string): Promise<AssistantOperation | null> {
    const rows = await this.driver.query<OperationRow>('SELECT * FROM assistant_operations WHERE id = ? LIMIT 1', [id]);
    return rows[0] ? mapOperation(rows[0]) : null;
  }

  async findLatestAwaiting(conversationId?: string | null): Promise<AssistantOperation | null> {
    const rows = conversationId
      ? await this.driver.query<OperationRow>("SELECT * FROM assistant_operations WHERE status = 'awaiting_input' AND conversation_id = ? ORDER BY updated_at DESC LIMIT 1", [conversationId])
      : await this.driver.query<OperationRow>("SELECT * FROM assistant_operations WHERE status = 'awaiting_input' ORDER BY updated_at DESC LIMIT 1");
    return rows[0] ? mapOperation(rows[0]) : null;
  }

  async findLatestSucceededUpdate(conversationId?: string | null): Promise<AssistantOperation | null> {
    const rows = conversationId
      ? await this.driver.query<OperationRow>("SELECT * FROM assistant_operations WHERE action = 'update' AND status = 'succeeded' AND conversation_id = ? ORDER BY completed_at DESC, updated_at DESC, rowid DESC LIMIT 1", [conversationId])
      : await this.driver.query<OperationRow>("SELECT * FROM assistant_operations WHERE action = 'update' AND status = 'succeeded' ORDER BY completed_at DESC, updated_at DESC, rowid DESC LIMIT 1");
    return rows[0] ? mapOperation(rows[0]) : null;
  }

  async attachConversation(id: string, conversationId: string): Promise<void> {
    await this.driver.execute('UPDATE assistant_operations SET conversation_id = ?, updated_at = ? WHERE id = ?', [conversationId, Date.now(), id]);
  }

  async awaitInput(id: string, action: string, payload: Record<string, unknown>, clarification: string, userMessage?: string): Promise<AssistantOperation> {
    const now = Date.now();
    const current = await this.findById(id);
    if (current) {
      await this.driver.execute(
        "UPDATE assistant_operations SET action = ?, status = 'awaiting_input', payload = ?, clarification = ?, error = NULL, user_message = COALESCE(?, user_message), updated_at = ? WHERE id = ?",
        [action, JSON.stringify(payload), clarification, userMessage ?? null, now, id],
      );
    } else {
      await this.driver.execute(
        "INSERT INTO assistant_operations (id, conversation_id, user_message, action, status, payload, clarification, created_at, updated_at) VALUES (?, NULL, ?, ?, 'awaiting_input', ?, ?, ?, ?)",
        [id, userMessage ?? '', action, JSON.stringify(payload), clarification, now, now],
      );
    }
    return (await this.findById(id)) as AssistantOperation;
  }

  async updatePlanned(id: string, action: string, payload: Record<string, unknown>, targetType: AssistantTargetType | null = null, targetId: string | null = null): Promise<void> {
    await this.driver.execute(
      "UPDATE assistant_operations SET action = ?, status = 'planned', payload = ?, target_type = ?, target_id = ?, clarification = NULL, error = NULL, updated_at = ? WHERE id = ?",
      [action, JSON.stringify(payload), targetType, targetId, Date.now(), id],
    );
  }

  async markSucceeded(id: string, result: AssistantOperationResult): Promise<void> {
    const now = Date.now();
    await this.driver.execute(
      "UPDATE assistant_operations SET status = 'succeeded', result = ?, target_type = ?, target_id = ?, clarification = NULL, error = NULL, updated_at = ?, completed_at = ? WHERE id = ?",
      [JSON.stringify(result), result.targetType, result.targetId, now, now, id],
    );
  }

  async markFailed(id: string, message: string): Promise<void> {
    const now = Date.now();
    await this.driver.execute(
      "UPDATE assistant_operations SET status = 'failed', error = ?, updated_at = ?, completed_at = ? WHERE id = ?",
      [message, now, now, id],
    );
  }

  async cancel(id: string): Promise<void> {
    const now = Date.now();
    await this.driver.execute(
      "UPDATE assistant_operations SET status = 'cancelled', updated_at = ?, completed_at = ? WHERE id = ? AND status IN ('planned', 'awaiting_input')",
      [now, now, id],
    );
  }

  async cancelLatestAwaiting(conversationId?: string | null): Promise<void> {
    const pending = await this.findLatestAwaiting(conversationId);
    if (pending) await this.cancel(pending.id);
  }

  async createMemo(operationId: string, draft: AssistantMemoDraft): Promise<AssistantOperationResult> {
    const existing = await this.driver.query<{ id: string; title: string; content: string; scheduled_at: number; remind_before_minutes: number; remind_after_minutes: number; deleted_at: number | null; created_at: number }>(
      'SELECT id, title, content, scheduled_at, remind_before_minutes, remind_after_minutes, deleted_at, created_at FROM memo WHERE assistant_operation_id = ? LIMIT 1',
      [operationId],
    );
    if (existing[0]) {
      if (existing[0].deleted_at !== null) throw new Error('该操作对应的备忘录已被删除，不能重复确认成功。');
      const reminder = await this.reminders.findByMemoId(existing[0].id);
      const scheduled = reminder?.status === 'scheduled';
      const disabledByDefault = !scheduled && (await this.alarmSettings?.get())?.defaultEnabled === false;
      const result = this.memoCreatedResult(existing[0].title, existing[0].content ?? '', existing[0].scheduled_at, Number(existing[0].remind_before_minutes ?? 0), Number(existing[0].remind_after_minutes ?? 0), normalizeReminderRepeatRule(reminder?.repeatRule), existing[0].id, false, scheduled, scheduled || disabledByDefault ? null : '提醒尚未成功注册', disabledByDefault, Number(existing[0].created_at), operationId);
      await this.markSucceeded(operationId, result);
      return result;
    }
    const beforeMinutes = draft.remindBeforeMinutes ?? 0;
    const afterMinutes = draft.remindAfterMinutes ?? 0;
    const repeatRule = normalizeReminderRepeatRule(draft.repeatRule);
    const duplicate = await this.driver.query<{ id: string; title: string; content: string; scheduled_at: number; remind_before_minutes: number; remind_after_minutes: number; created_at: number }>(
      "SELECT id, title, content, scheduled_at, remind_before_minutes, remind_after_minutes, created_at FROM memo WHERE deleted_at IS NULL AND status = 'active' AND title = ? AND scheduled_at = ? ORDER BY created_at ASC LIMIT 1",
      [draft.title, draft.scheduledAt],
    );
    if (duplicate[0]) {
      if (Number(duplicate[0].remind_before_minutes ?? 0) !== beforeMinutes || Number(duplicate[0].remind_after_minutes ?? 0) !== afterMinutes) {
        await this.memos.update(duplicate[0].id, { remindBeforeMinutes: beforeMinutes, remindAfterMinutes: afterMinutes });
      }
      const reminderState = await this.scheduleVerifiedReminder(duplicate[0].id, duplicate[0].scheduled_at, beforeMinutes, afterMinutes, repeatRule);
      const result = this.memoCreatedResult(duplicate[0].title, duplicate[0].content ?? '', duplicate[0].scheduled_at, beforeMinutes, afterMinutes, repeatRule, duplicate[0].id, true, reminderState.scheduled, reminderState.warning, reminderState.disabled, Number(duplicate[0].created_at), operationId);
      await this.markSucceeded(operationId, result);
      return result;
    }
    const created = await this.memos.create({
      title: draft.title,
      content: draft.content,
      categoryId: draft.categoryId,
      scheduledAt: draft.scheduledAt,
      timezone: draft.timezone,
      remindBeforeMinutes: beforeMinutes,
      remindAfterMinutes: afterMinutes,
      priority: draft.priority,
      source: 'ai',
      assistantOperationId: operationId,
    });
    const verified = await this.memos.findById(created.id);
    if (!verified || verified.deletedAt !== null || verified.assistantOperationId !== operationId || verified.scheduledAt !== draft.scheduledAt || verified.remindBeforeMinutes !== beforeMinutes || verified.remindAfterMinutes !== afterMinutes) {
      throw new Error('备忘录写入后的校验未通过，未确认保存成功。');
    }
    if (this.classification) {
      try {
        await this.classification.evaluate({ memo: verified, modelScore: null });
      } catch {
        // Classification is an optional follow-up; a suggestion failure never changes the verified memo result.
      }
    }
    const reminderState = await this.scheduleVerifiedReminder(verified.id, draft.scheduledAt, beforeMinutes, afterMinutes, repeatRule);
    const result = this.memoCreatedResult(verified.title, verified.content, draft.scheduledAt, beforeMinutes, afterMinutes, repeatRule, verified.id, false, reminderState.scheduled, reminderState.warning, reminderState.disabled, verified.createdAt, operationId);
    await this.markSucceeded(operationId, result);
    return result;
  }

  private async scheduleVerifiedReminder(memoId: string, scheduledAt: number, remindBeforeMinutes = 0, remindAfterMinutes = 0, repeatRule: ReminderRepeatRule = null): Promise<{ scheduled: boolean; warning: string | null; disabled: boolean }> {
    const settings = await this.alarmSettings?.get();
    if (settings && !settings.defaultEnabled) {
      return { scheduled: false, warning: null, disabled: true };
    }
    try {
      const reminder = await this.reminders.schedule(memoId, reminderTriggerAt(scheduledAt, remindBeforeMinutes, remindAfterMinutes), repeatRule, null, true);
      const verified = await this.reminders.findByMemoId(memoId);
      if (reminder.status !== 'scheduled' || verified?.status !== 'scheduled') {
        return { scheduled: false, warning: '提醒未成功注册，请检查通知和精确闹钟权限', disabled: false };
      }
      return { scheduled: true, warning: null, disabled: false };
    } catch (error) {
      return { scheduled: false, warning: error instanceof Error ? error.message : '提醒未成功注册，请检查通知和精确闹钟权限', disabled: false };
    }
  }

  private memoCreatedResult(title: string, content: string, scheduledAt: number, remindBeforeMinutes: number, remindAfterMinutes: number, repeatRule: ReminderRepeatRule, id: string, duplicate: boolean, reminderScheduled: boolean, reminderWarning: string | null, reminderDisabled: boolean, createdAt: number, operationId: string): AssistantOperationResult {
    const prefix = duplicate ? '已有一条相同安排，没有重复添加：' : '已添加到备忘录：';
    const reminderText = reminderScheduled
      ? remindBeforeMinutes > 0
        ? `，提醒已开启（提前 ${remindBeforeMinutes} 分钟，${formatDateTime(reminderTriggerAt(scheduledAt, remindBeforeMinutes, remindAfterMinutes))} 提醒）。`
        : remindAfterMinutes > 0
          ? `，提醒已开启（延后 ${remindAfterMinutes} 分钟，${formatDateTime(reminderTriggerAt(scheduledAt, remindBeforeMinutes, remindAfterMinutes))} 提醒）。`
          : '，提醒已开启。'
      : reminderDisabled ? '，已按默认设置关闭闹钟。' : `；${reminderWarning ?? '提醒未成功注册'}。`;
    const repeatText = repeatRule ? `，每${reminderRepeatLabel(repeatRule).slice(1)}重复` : '';
    return {
      summary: `${prefix}${formatDateTime(scheduledAt)} · ${title}${repeatText}${reminderText}`,
      targetType: 'memo',
      targetId: id,
      duplicate,
      reminderScheduled,
      reminderWarning,
      card: buildMemoCreatedActionCard({
        title, content, scheduledAt, createdAt, operationId,
        duplicate,
        remindBeforeMinutes, remindAfterMinutes, reminderScheduled, reminderDisabled, reminderWarning,
        repeatRule,
      }),
    };
  }

  async createNote(operationId: string, draft: AssistantNoteDraft): Promise<AssistantOperationResult> {
    const existing = await this.driver.query<{ id: string; title: string; content: string; created_at: number; deleted_at: number | null }>(
      'SELECT id, title, content, created_at, deleted_at FROM quick_notes WHERE assistant_operation_id = ? LIMIT 1',
      [operationId],
    );
    if (existing[0]) {
      if (existing[0].deleted_at !== null) throw new Error('该操作对应的便签已被删除，不能重复确认成功。');
      const result: AssistantOperationResult = {
        summary: `已保存到便签：${existing[0].title}`, targetType: 'note', targetId: existing[0].id, duplicate: false,
        card: { version: 1, action: 'create', occurredAt: Number(existing[0].created_at), operationId, duplicate: false, items: [{ targetType: 'note', title: existing[0].title, content: existing[0].content ?? '' }] },
      };
      await this.markSucceeded(operationId, result);
      return result;
    }
    const duplicate = await this.driver.query<{ id: string; title: string; content: string; created_at: number }>(
      'SELECT id, title, content, created_at FROM quick_notes WHERE deleted_at IS NULL AND title = ? AND content = ? ORDER BY created_at ASC LIMIT 1',
      [draft.title, draft.content],
    );
    if (duplicate[0]) {
      const result: AssistantOperationResult = {
        summary: `已经有一条相同便签，没有重复添加：${duplicate[0].title}`, targetType: 'note', targetId: duplicate[0].id, duplicate: true,
        card: { version: 1, action: 'create', occurredAt: Number(duplicate[0].created_at), operationId, duplicate: true, items: [{ targetType: 'note', title: duplicate[0].title, content: duplicate[0].content ?? '' }] },
      };
      await this.markSucceeded(operationId, result);
      return result;
    }
    const created = await this.notes.create(draft.title, draft.content, operationId);
    const verified = await this.notes.findById(created.id);
    if (!verified || verified.deletedAt !== null || verified.assistantOperationId !== operationId) {
      throw new Error('便签写入后的校验未通过，未确认保存成功。');
    }
    const result: AssistantOperationResult = {
      summary: `已保存到便签：${verified.title}`, targetType: 'note', targetId: verified.id, duplicate: false,
      card: { version: 1, action: 'create', occurredAt: verified.createdAt, operationId, duplicate: false, items: [{ targetType: 'note', title: verified.title, content: verified.content }] },
    };
    await this.markSucceeded(operationId, result);
    return result;
  }

  async updateMemo(
    operationId: string,
    before: Memo,
    reminderBefore: Reminder | null,
    patch: AssistantMemoUpdatePatch,
    batchIndex?: number,
  ): Promise<{ memo: Memo; reminderScheduled: boolean | null; reminderWarning: string | null }> {
    const operation = await this.findById(operationId);
    const snapshot = {
      before: this.memoSnapshot(before),
      reminderBefore: this.reminderSnapshot(reminderBefore),
      updatePatch: patch as unknown as Record<string, unknown>,
    };
    let payload: Record<string, unknown>;
    if (batchIndex === undefined) {
      payload = { ...(operation?.payload ?? {}), ...snapshot };
      await this.updatePlanned(operationId, 'update', payload, 'memo', before.id);
    } else {
      // 批量修改：把每条记录的快照按序累积，撤回时逐条还原。
      const base = operation?.payload ?? {};
      const batch = Array.isArray(base.batch) ? [...(base.batch as Array<Record<string, unknown>>)] : [];
      batch[batchIndex] = snapshot;
      const first = batch[0] as Record<string, unknown> | undefined;
      payload = { ...base, batch, before: first?.before, reminderBefore: first?.reminderBefore, updatePatch: first?.updatePatch };
      await this.updatePlanned(operationId, 'update', payload, batchIndex === 0 ? 'memo' : null, batchIndex === 0 ? before.id : null);
    }
    let touched = false;
    try {
      if (Object.keys(patch).some((key) => key !== 'status' && key !== 'reminderAction')) {
        touched = true;
        await this.memos.update(before.id, patch as UpdateMemoInput);
      }
      let current = await this.memos.findById(before.id);
      if (!current || current.deletedAt !== null) throw new Error('要修改的备忘录不存在或已被删除。');
      if (patch.status && current.status !== patch.status) {
        touched = true;
        current = patch.status === 'completed'
          ? await this.memos.complete(before.id)
          : await this.memos.reopen(before.id);
        if (!current) throw new Error('备忘录状态修改失败。');
      }
      const verified = await this.memos.findById(before.id);
      if (!verified || verified.deletedAt !== null || !this.verifyMemoPatch(before, verified, patch)) {
        throw new Error('备忘录修改后的回读校验未通过。');
      }
      const reminderState = await this.syncReminderAfterUpdate(before, reminderBefore, verified, patch);
      return { memo: verified, ...reminderState };
    } catch (error) {
      if (touched) {
        try { await this.restoreMemoPatch(before, this.reminderSnapshot(reminderBefore), patch); } catch { /* keep the original update failure */ }
      }
      throw error;
    }
  }

  async revertLatestUpdate(operationId: string): Promise<{ memos: Memo[]; warnings: string[]; failures: string[] }> {
    const operation = await this.findById(operationId);
    if (!operation || operation.action !== 'update' || operation.status !== 'succeeded') {
      throw new Error('找不到可以还原的修改记录。');
    }
    if (operation.result?.reverted === true) throw new Error('这条修改已经还原过了。');
    type BatchEntry = { before?: AssistantMemoSnapshot; reminderBefore?: AssistantReminderSnapshot; updatePatch?: AssistantMemoUpdatePatch };
    const rawBatch = Array.isArray(operation.payload.batch) ? operation.payload.batch as BatchEntry[] : [];
    const entries: BatchEntry[] = rawBatch.length
      ? rawBatch
      : [{
          before: operation.payload.before as AssistantMemoSnapshot | undefined,
          reminderBefore: operation.payload.reminderBefore as AssistantReminderSnapshot | undefined,
          updatePatch: operation.payload.updatePatch as AssistantMemoUpdatePatch | undefined,
        }];
    const usable = entries.filter((entry) => Boolean(entry.before?.id) && Boolean(entry.updatePatch) && typeof entry.updatePatch === 'object');
    if (!usable.length) throw new Error('这条修改缺少可还原的快照。');
    const memos: Memo[] = [];
    const warnings: string[] = [];
    const failures: string[] = [];
    for (const entry of usable) {
      const before = entry.before as AssistantMemoSnapshot;
      const originalPatch = entry.updatePatch as AssistantMemoUpdatePatch;
      const reminderBefore = entry.reminderBefore ?? { status: null, remindAt: null, repeatRule: null };
      try {
        const current = await this.memos.findById(before.id);
        if (!current) { failures.push(`「${before.title}」已经不存在，无法自动还原。`); continue; }
        if (current.deletedAt !== null) { failures.push(`「${before.title}」已被删除，无法自动还原。`); continue; }
        const { warning } = await this.restoreMemoPatch(before, reminderBefore, originalPatch);
        const restored = await this.memos.findById(before.id);
        if (!restored || restored.deletedAt !== null || !this.verifyMemoRestored(before, restored, originalPatch)) {
          failures.push(`「${before.title}」自动还原后的回读校验未通过，请到备忘录详情手动确认。`);
          continue;
        }
        memos.push(restored);
        if (warning) warnings.push(warning);
      } catch (error) {
        failures.push(`「${before.title}」：${error instanceof Error ? error.message : '还原失败'}`);
      }
    }
    if (!memos.length) throw new Error(failures[0] ?? '自动还原没有完成。');
    const result: AssistantOperationResult = {
      ...(operation.result ?? { summary: '', targetType: 'memo', targetId: memos[0]!.id }),
      targetType: 'memo',
      targetId: memos[0]!.id,
      reversible: false,
      reverted: true,
      reminderWarning: warnings.length ? warnings.join('；') : null,
      card: operation.result?.card ? { ...operation.result.card, feedback: 'reverted', revertedAt: Date.now() } : undefined,
    };
    await this.driver.execute(
      'UPDATE assistant_operations SET payload = ?, result = ?, updated_at = ? WHERE id = ?',
      [JSON.stringify({ ...operation.payload, revertedAt: Date.now() }), JSON.stringify(result), Date.now(), operationId],
    );
    return { memos, warnings, failures };
  }

  private memoSnapshot(memo: Memo): AssistantMemoSnapshot {
    return {
      id: memo.id,
      title: memo.title,
      content: memo.content,
      remarks: memo.remarks,
      categoryId: memo.categoryId,
      scheduledAt: memo.scheduledAt,
      timezone: memo.timezone,
      remindBeforeMinutes: memo.remindBeforeMinutes,
      remindAfterMinutes: memo.remindAfterMinutes,
      priority: memo.priority,
      status: memo.status,
      completedAt: memo.completedAt,
    };
  }

  private reminderSnapshot(reminder: Reminder | null): AssistantReminderSnapshot {
    return reminder
      ? { status: reminder.status, remindAt: reminder.remindAt, repeatRule: reminder.repeatRule }
      : { status: null, remindAt: null, repeatRule: null };
  }

  private verifyMemoPatch(before: AssistantMemoSnapshot, after: Memo, patch: AssistantMemoUpdatePatch): boolean {
    const expected = { ...before, ...patch };
    return expected.title === after.title
      && expected.content === after.content
      && expected.remarks === after.remarks
      && expected.categoryId === after.categoryId
      && expected.scheduledAt === after.scheduledAt
      && expected.timezone === after.timezone
      && expected.remindBeforeMinutes === after.remindBeforeMinutes
      && expected.remindAfterMinutes === after.remindAfterMinutes
      && expected.priority === after.priority
      && expected.status === after.status;
  }

  private verifyMemoRestored(before: AssistantMemoSnapshot, after: Memo, patch: AssistantMemoUpdatePatch): boolean {
    return (!('title' in patch) || before.title === after.title)
      && (!('content' in patch) || before.content === after.content)
      && (!('remarks' in patch) || before.remarks === after.remarks)
      && (!('categoryId' in patch) || before.categoryId === after.categoryId)
      && (!('scheduledAt' in patch) || before.scheduledAt === after.scheduledAt)
      && (!('timezone' in patch) || before.timezone === after.timezone)
      && (!('remindBeforeMinutes' in patch) || before.remindBeforeMinutes === after.remindBeforeMinutes)
      && (!('remindAfterMinutes' in patch) || before.remindAfterMinutes === after.remindAfterMinutes)
      && (!('priority' in patch) || before.priority === after.priority)
      && (!('status' in patch) || before.status === after.status);
  }

  private async syncReminderAfterUpdate(
    before: Memo,
    reminderBefore: Reminder | null,
    after: Memo,
    patch: AssistantMemoUpdatePatch,
  ): Promise<{ reminderScheduled: boolean | null; reminderWarning: string | null }> {
    let current = await this.reminders.findByMemoId(after.id);
    let warning: string | null = null;
    if (after.status === 'completed' || after.scheduledAt === null || patch.reminderAction === 'disable') {
      if (current && (current.status === 'scheduled' || current.status === 'failed')) {
        try { await this.reminders.cancelByMemoId(after.id); } catch (error) { warning = error instanceof Error ? error.message : '关闭提醒失败。'; }
      }
      return { reminderScheduled: false, reminderWarning: warning };
    }
    let shouldSchedule = patch.reminderAction === 'enable';
    const wasEnabled = reminderBefore?.status === 'scheduled' || reminderBefore?.status === 'failed';
    if (!shouldSchedule && (patch.scheduledAt !== undefined || patch.remindBeforeMinutes !== undefined || patch.remindAfterMinutes !== undefined || patch.title !== undefined || patch.content !== undefined)) {
      shouldSchedule = wasEnabled;
    }
    // 过期任务的 reminder 会处于 triggered/cancelled；重新改到未来时间等同于恢复这场提醒，必须按新计划时间重建。
    const expiredBefore = before.scheduledAt !== null && before.scheduledAt <= Date.now();
    if (!shouldSchedule && patch.scheduledAt !== undefined && expiredBefore && after.scheduledAt !== null && after.scheduledAt > Date.now()) {
      shouldSchedule = true;
    }
    if (!shouldSchedule && patch.status === 'active' && before.status === 'completed' && reminderBefore?.status === 'cancelled') {
      shouldSchedule = true;
    }
    if (!shouldSchedule) {
      const triggerAt = reminderTriggerAt(after.scheduledAt, after.remindBeforeMinutes, after.remindAfterMinutes);
      const unchanged = current?.status === 'scheduled' && current.remindAt === triggerAt;
      return { reminderScheduled: unchanged ? true : current?.status === 'failed' ? false : null, reminderWarning: null };
    }
    const triggerAt = reminderTriggerAt(after.scheduledAt, after.remindBeforeMinutes, after.remindAfterMinutes);
    if (!after.scheduledAt || triggerAt <= Date.now()) {
      if (patch.reminderAction === 'enable') throw new Error('请先设置一个未来的计划时间，再开启提醒。');
      return { reminderScheduled: false, reminderWarning: null };
    }
    try {
      await this.reminders.schedule(after.id, triggerAt, current?.repeatRule ?? reminderBefore?.repeatRule ?? null);
      current = await this.reminders.findByMemoId(after.id);
      if (current?.status !== 'scheduled') throw new Error('提醒未成功注册，请检查通知和精确闹钟权限。');
      return { reminderScheduled: true, reminderWarning: null };
    } catch (error) {
      return { reminderScheduled: false, reminderWarning: error instanceof Error ? error.message : '提醒未成功注册。' };
    }
  }

  private async restoreMemoPatch(
    before: AssistantMemoSnapshot,
    reminderBefore: AssistantReminderSnapshot,
    patch: AssistantMemoUpdatePatch,
  ): Promise<{ warning: string | null }> {
    const restore: UpdateMemoInput = {};
    if ('title' in patch) restore.title = before.title;
    if ('content' in patch) restore.content = before.content;
    if ('remarks' in patch) restore.remarks = before.remarks;
    if ('categoryId' in patch) restore.categoryId = before.categoryId;
    if ('scheduledAt' in patch) {
      restore.scheduledAt = before.scheduledAt;
      restore.timezone = before.timezone;
    }
    if ('remindBeforeMinutes' in patch) restore.remindBeforeMinutes = before.remindBeforeMinutes;
    if ('remindAfterMinutes' in patch) restore.remindAfterMinutes = before.remindAfterMinutes;
    if ('priority' in patch) restore.priority = before.priority;
    if (Object.keys(restore).length) await this.memos.update(before.id, restore);
    if ('status' in patch) {
      const current = await this.memos.findById(before.id);
      if (current && current.status !== before.status) {
        if (before.status === 'completed') await this.memos.complete(before.id);
        else await this.memos.reopen(before.id);
      }
    }
    const reminderTouched = 'scheduledAt' in patch || 'remindBeforeMinutes' in patch || 'remindAfterMinutes' in patch || 'status' in patch || 'reminderAction' in patch || 'title' in patch || 'content' in patch;
    let warning: string | null = null;
    if (reminderTouched) {
      const currentReminder = await this.reminders.findByMemoId(before.id);
      const shouldRestoreScheduled = before.status === 'active'
        && reminderBefore.status === 'scheduled'
        && reminderBefore.remindAt !== null
        && reminderBefore.remindAt > Date.now();
      if (shouldRestoreScheduled) {
        try {
          await this.reminders.schedule(before.id, reminderBefore.remindAt as number, reminderBefore.repeatRule);
        } catch (error) {
          warning = error instanceof Error ? error.message : '提醒状态还原失败。';
        }
      } else if (currentReminder && (currentReminder.status === 'scheduled' || currentReminder.status === 'failed')) {
        try { await this.reminders.cancelByMemoId(before.id); } catch (error) { warning = error instanceof Error ? error.message : '提醒状态还原失败。'; }
      }
    }
    return { warning };
  }

  async deleteCandidate(operationId: string, candidate: OperationCandidate): Promise<AssistantOperationResult> {
    const result = await this.deleteCandidateCore(operationId, candidate);
    await this.markSucceeded(operationId, result);
    return result;
  }

  async deleteCandidates(operationId: string, candidates: OperationCandidate[]): Promise<AssistantOperationResult> {
    const unique = [...new Map(candidates.map((candidate) => [`${candidate.type}:${candidate.id}`, candidate])).values()];
    if (unique.length === 1) return this.deleteCandidate(operationId, unique[0] as OperationCandidate);
    const completed: AssistantOperationResult[] = [];
    const failures: string[] = [];
    for (const candidate of unique) {
      try {
        completed.push(await this.deleteCandidateCore(operationId, candidate));
      } catch (error) {
        failures.push(`${candidate.title}：${error instanceof Error ? error.message : '删除失败'}`);
      }
    }
    if (!completed.length) throw new Error(failures[0] ?? '没有删除任何记录。');
    const full = failures.length === 0;
    const result: AssistantOperationResult = {
      summary: `已${full ? '全部' : '部分'}处理 ${completed.length} 条：${completed.map((item) => item.summary).join(' ')}${failures.length ? ` 未完成：${failures.join('；')}` : ''}`,
      targetType: null,
      targetId: null,
      card: {
        version: 1,
        action: 'delete',
        occurredAt: Date.now(),
        operationId,
        notice: failures.length ? `部分未完成：${failures.join('；')}` : null,
        items: completed.flatMap((item) => item.card?.items ?? []),
      },
    };
    await this.markSucceeded(operationId, result);
    return result;
  }

  private async deleteCandidateCore(operationId: string, candidate: OperationCandidate): Promise<AssistantOperationResult> {
    if (candidate.type === 'memo') {
      const memo = await this.memos.findById(candidate.id);
      if (!memo) throw new Error('要删除的备忘录不存在。');
      if (memo.deletedAt === null) {
        try { await this.reminders.cancelByMemoId(candidate.id); } catch { /* deletion remains verified even if the OS no longer has the alarm */ }
        const removed = await this.memos.remove(candidate.id);
        if (!removed) throw new Error('删除备忘录没有产生有效变更。');
      }
      const verified = await this.memos.findById(candidate.id);
      if (!verified || verified.deletedAt === null) throw new Error('删除后的回读校验未通过。');
      return {
        summary: `已取消备忘录「${verified.title}」并移入回收站。`, targetType: 'memo', targetId: verified.id,
        card: { version: 1, action: 'delete', occurredAt: verified.deletedAt ?? Date.now(), operationId, items: [{ targetType: 'memo', title: verified.title, content: verified.content }] },
      };
    }
    const note = await this.notes.findById(candidate.id);
    if (!note) throw new Error('要删除的便签不存在。');
    if (note.deletedAt === null) {
      const removed = await this.notes.remove(candidate.id);
      if (!removed) throw new Error('删除便签没有产生有效变更。');
    }
    const verified = await this.notes.findById(candidate.id);
    if (!verified || verified.deletedAt === null) throw new Error('删除便签后的回读校验未通过。');
    return {
      summary: `已删除便签「${verified.title}」。`, targetType: 'note', targetId: verified.id,
      card: { version: 1, action: 'delete', occurredAt: verified.deletedAt ?? Date.now(), operationId, items: [{ targetType: 'note', title: verified.title, content: verified.content }] },
    };
  }

  async resolveCandidates(target: AssistantTarget | null, now = Date.now(), options: { includeCompleted?: boolean; includeDeleted?: boolean } = {}): Promise<OperationCandidate[]> {
    const listMemos = async () => {
      const rows = [...await this.memos.list({ smartView: 'pending' })];
      if (options.includeCompleted) rows.push(...await this.memos.list({ smartView: 'completed' }));
      if (options.includeDeleted) rows.push(...await this.memos.list({ smartView: 'deleted' }));
      return rows;
    };
    const kind = target?.kind ?? 'auto';
    const idCode = String(target?.id ?? '').trim().toLowerCase().replace(/[^0-9a-z]/g, '');
    if (idCode) {
      const rows: Array<{ type: 'memo' | 'note'; id: string; title: string; scheduledAt: number | null }> = [];
      if (kind !== 'note') {
        for (const memo of await listMemos()) rows.push({ type: 'memo', id: memo.id, title: memo.title, scheduledAt: memo.scheduledAt });
      }
      if (kind !== 'memo') {
        for (const note of await this.notes.list(false)) rows.push({ type: 'note', id: note.id, title: note.title, scheduledAt: null });
      }
      const hits = rows.filter((row) => row.id.toLowerCase().startsWith(idCode));
      const hit = hits.length === 1 ? hits[0] : undefined;
      if (hit) {
        return [{ type: hit.type, id: hit.id, title: hit.title, scheduledAt: hit.scheduledAt }];
      }
      // 短码过期、抄错或命中多条时不猜：落回下面的词义匹配兜底。
    }
    const stopWords = new Set(['取消', '删除', '删掉', '去掉', '撤销', '备忘录', '便签', '一下', '那个', '这个']);
    const primaryTerms = [target?.query ?? '', ...(target?.terms ?? [])]
      .map(normalizeText)
      .filter((item) => item.length > 0 && !stopWords.has(item));
    const matchTerms = new Set<string>();
    for (const term of primaryTerms) {
      matchTerms.add(term);
      for (const group of MATCH_SYNONYMS) {
        if (group.some((word) => term.includes(word) || word.includes(term))) {
          for (const word of group) matchTerms.add(normalizeText(word));
        }
      }
    }
    const terms = [...matchTerms];
    const range = dateRange(target?.dateExpr ?? null, now);
    const clock = parseClock(target?.timeExpr ?? null);
    const hasTimeFilter = Boolean(range || clock || target?.period);
    const memos: OperationCandidate[] = [];
    if (kind !== 'note') {
      for (const memo of await listMemos()) {
        if (hasTimeFilter) {
          if (memo.scheduledAt === null) continue;
          if (range && (memo.scheduledAt < range[0] || memo.scheduledAt >= range[1])) continue;
          if (clock && (localClock(memo.scheduledAt)[0] !== clock[0] || localClock(memo.scheduledAt)[1] !== clock[1])) continue;
          if (target?.period && !inPeriod(memo.scheduledAt, target.period)) continue;
        }
        const haystack = normalizeText(`${memo.title} ${memo.content} ${memo.categoryName ?? ''}`);
        if (terms.length && !terms.some((term) => haystack.includes(term))) continue;
        memos.push({ type: 'memo', id: memo.id, title: memo.title, scheduledAt: memo.scheduledAt });
      }
    }
    const notes: OperationCandidate[] = [];
    if (kind !== 'memo' && !hasTimeFilter) {
      for (const note of await this.notes.list(false)) {
        const haystack = normalizeText(`${note.title} ${note.content}`);
        if (terms.length && !terms.some((term) => haystack.includes(term))) continue;
        notes.push({ type: 'note', id: note.id, title: note.title, scheduledAt: null });
      }
    }
    const all = [...memos, ...notes];
    const exact = terms.length ? all.filter((item) => terms.includes(normalizeText(item.title))) : [];
    const chosen = exact.length ? exact : all;
    return chosen.sort((a, b) => (a.scheduledAt ?? Number.MAX_SAFE_INTEGER) - (b.scheduledAt ?? Number.MAX_SAFE_INTEGER) || a.title.localeCompare(b.title, 'zh-CN') || a.type.localeCompare(b.type));
  }

}
