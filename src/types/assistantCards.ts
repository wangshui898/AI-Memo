import { reminderTriggerAt } from '@/utils/reminderTime';

export type AssistantActionCardAction = 'create' | 'update' | 'delete';

export type AssistantActionCardTarget = 'memo' | 'note';

export type AssistantActionCardFeedback = 'pending' | 'confirmed' | 'reverted';

export type AssistantReminderDisplayStatus = 'scheduled' | 'disabled' | 'failed';

export interface AssistantActionCardItem {
  targetType: AssistantActionCardTarget;
  title: string;
  content?: string;
  scheduledAt?: number | null;
  reminderAt?: number | null;
  reminderStatus?: AssistantReminderDisplayStatus;
  remindBeforeMinutes?: number;
  remindAfterMinutes?: number;
  repeatRule?: string | null;
  changes?: string[];
}

/** 仅由 APP 在业务写入并回读校验成功后生成，模型不能直接提供或修改此结构。 */
export interface AssistantActionCard {
  version: 1;
  action: AssistantActionCardAction;
  occurredAt: number;
  items: AssistantActionCardItem[];
  duplicate?: boolean;
  operationId?: string | null;
  feedback?: AssistantActionCardFeedback;
  confirmedAt?: number | null;
  revertedAt?: number | null;
  notice?: string | null;
}

export interface AssistantMessageMetadata {
  assistantCard?: AssistantActionCard;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 读取历史消息里的卡片；旧消息或损坏元数据回退为普通文字气泡。 */
export function parseAssistantActionCard(raw: string | null | undefined): AssistantActionCard | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed) || !isRecord(parsed.assistantCard)) return null;
    const card = parsed.assistantCard;
    if (card.version !== 1 || !['create', 'update', 'delete'].includes(String(card.action))) return null;
    if (typeof card.occurredAt !== 'number' || !Number.isFinite(card.occurredAt) || !Array.isArray(card.items)) return null;
    const items = card.items.filter(isRecord).filter((item) => (item.targetType === 'memo' || item.targetType === 'note') && typeof item.title === 'string');
    if (!items.length) return null;
    const feedback = card.feedback === 'pending' || card.feedback === 'confirmed' || card.feedback === 'reverted' ? card.feedback : undefined;
    return {
      version: 1,
      action: card.action as AssistantActionCardAction,
      occurredAt: card.occurredAt,
      items: items as unknown as AssistantActionCardItem[],
      duplicate: card.duplicate === true,
      operationId: typeof card.operationId === 'string' ? card.operationId : null,
      feedback,
      confirmedAt: typeof card.confirmedAt === 'number' ? card.confirmedAt : null,
      revertedAt: typeof card.revertedAt === 'number' ? card.revertedAt : null,
      notice: typeof card.notice === 'string' && card.notice.trim() ? card.notice.trim() : null,
    };
  } catch {
    return null;
  }
}

export function serializeAssistantActionCard(card: AssistantActionCard): string {
  const metadata: AssistantMessageMetadata = { assistantCard: card };
  return JSON.stringify(metadata);
}

export interface MemoCreatedCardInput {
  title: string;
  content: string;
  scheduledAt: number | null;
  createdAt: number;
  operationId?: string | null;
  duplicate: boolean;
  remindBeforeMinutes: number;
  remindAfterMinutes: number;
  reminderScheduled: boolean;
  reminderDisabled: boolean;
  reminderWarning: string | null;
  repeatRule?: string | null;
}

/** AI 对话创建与手动页自然语言识别保存共用同一备忘录新增卡片结构。 */
export function buildMemoCreatedActionCard(input: MemoCreatedCardInput): AssistantActionCard {
  const reminderAt = input.scheduledAt !== null && input.reminderScheduled
    ? reminderTriggerAt(input.scheduledAt, input.remindBeforeMinutes, input.remindAfterMinutes)
    : null;
  return {
    version: 1,
    action: 'create',
    occurredAt: input.createdAt,
    duplicate: input.duplicate,
    operationId: input.operationId ?? null,
    notice: input.reminderWarning,
    items: [{
      targetType: 'memo', title: input.title, content: input.content, scheduledAt: input.scheduledAt,
      reminderAt,
      reminderStatus: input.reminderScheduled ? 'scheduled' : input.reminderDisabled ? 'disabled' : 'failed',
      remindBeforeMinutes: input.remindBeforeMinutes, remindAfterMinutes: input.remindAfterMinutes, repeatRule: input.repeatRule ?? null,
    }],
  };
}
