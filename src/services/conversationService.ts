import type { AiConversation, AiMessage, MessageRole } from '@/types/models';
import type { SqliteDriver } from '@/database';
import { createId } from '@/utils/id';

export interface NewConversationInput {
  title: string;
  agentId: string;
  agentName: string;
  modelId: string | null;
  modelName: string | null;
  promptVersionId: string | null;
  promptVersionSnapshot?: string | null;
}

interface ConversationRow {
  id: string;
  title: string;
  agent_id: string;
  agent_name_snapshot: string;
  model_id: string | null;
  model_name_snapshot: string | null;
  prompt_version_id: string | null;
  prompt_version_snapshot: string | null;
  created_at: number;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  role: MessageRole;
  content: string;
  tool_calls: string | null;
  metadata: string | null;
  created_at: number;
}

function mapConversation(row: ConversationRow): AiConversation {
  return {
    id: row.id,
    title: row.title,
    agentId: row.agent_id,
    agentNameSnapshot: row.agent_name_snapshot,
    modelId: row.model_id,
    modelNameSnapshot: row.model_name_snapshot,
    promptVersionId: row.prompt_version_id,
    promptVersionSnapshot: row.prompt_version_snapshot,
    createdAt: Number(row.created_at),
  };
}

function mapMessage(row: MessageRow): AiMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    toolCalls: row.tool_calls,
    metadata: row.metadata ?? null,
    createdAt: Number(row.created_at),
  };
}

export class DefaultConversationService {
  constructor(private readonly driver: SqliteDriver) {}

  async create(input: NewConversationInput): Promise<AiConversation> {
    const id = createId();
    const now = Date.now();
    await this.driver.execute(
      `INSERT INTO ai_conversations (id, title, agent_id, agent_name_snapshot, model_id, model_name_snapshot, prompt_version_id, prompt_version_snapshot, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, input.title, input.agentId, input.agentName, input.modelId, input.modelName, input.promptVersionId, input.promptVersionSnapshot ?? null, now],
    );
    return (await this.findById(id)) as AiConversation;
  }

  async findById(id: string): Promise<AiConversation | null> {
    const rows = await this.driver.query<ConversationRow>('SELECT * FROM ai_conversations WHERE id = ? LIMIT 1', [id]);
    return rows[0] ? mapConversation(rows[0]) : null;
  }

  async list(): Promise<AiConversation[]> {
    const rows = await this.driver.query<ConversationRow>('SELECT * FROM ai_conversations ORDER BY created_at DESC, rowid DESC LIMIT 100');
    return rows.map(mapConversation);
  }

  async messages(conversationId: string): Promise<AiMessage[]> {
    const rows = await this.driver.query<MessageRow>('SELECT * FROM ai_messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC', [conversationId]);
    return rows.map(mapMessage);
  }

  async append(conversationId: string, message: { role: MessageRole; content: string; toolCalls?: string | null; metadata?: string | null }): Promise<AiMessage> {
    const id = createId();
    const createdAt = Date.now();
    await this.driver.execute(
      'INSERT INTO ai_messages (id, conversation_id, role, content, tool_calls, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, conversationId, message.role, message.content, message.toolCalls ?? null, message.metadata ?? null, createdAt],
    );
    return { id, conversationId, role: message.role, content: message.content, toolCalls: message.toolCalls ?? null, metadata: message.metadata ?? null, createdAt };
  }

  /** 只更新助手消息的展示元数据（如卡片确认/已撤回），不改写聊天正文或模型历史。 */
  async updateMessageMetadata(messageId: string, metadata: string | null): Promise<boolean> {
    const result = await this.driver.execute("UPDATE ai_messages SET metadata = ? WHERE id = ? AND role = 'assistant'", [metadata, messageId]);
    return (result.changes ?? 0) > 0;
  }

  async remove(conversationId: string): Promise<boolean> {
    return this.driver.transaction(async (executor) => {
      // 会话操作账本没有外键，手动随会话一起删除，避免聊天原话残留在备份或数据库里。
      await executor.execute('DELETE FROM assistant_operations WHERE conversation_id = ?', [conversationId]);
      const result = await executor.execute('DELETE FROM ai_conversations WHERE id = ?', [conversationId]);
      return (result.changes ?? 0) > 0;
    });
  }

  /** 清空全部聊天记录；未关联会话的独立操作账本保留。 */
  async clear(): Promise<number> {
    return this.driver.transaction(async (executor) => {
      await executor.execute('DELETE FROM assistant_operations WHERE conversation_id IS NOT NULL');
      const result = await executor.execute('DELETE FROM ai_conversations');
      return result.changes ?? 0;
    });
  }
}
