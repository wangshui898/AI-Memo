import { DEFAULT_ASSISTANT_PROMPT, SINGLE_ASSISTANT_ID, SINGLE_ASSISTANT_NAME } from '@/ai/assistantProtocol';
import type { AiAgent } from '@/types/models';
import type { SqliteDriver } from '@/database';
import { createId } from '@/utils/id';

export interface ToolPermission {
  v: number;
  allowed: string[];
}

export interface AgentInput {
  name: string;
  description?: string;
  icon?: string;
  modelId?: string | null;
  toolPermissions?: ToolPermission;
  temperature?: number | null;
  maxTokens?: number | null;
  timeout?: number | null;
  isEnabled?: boolean;
  autoRouteEnabled?: boolean;
  isDefault?: boolean;
}

interface AgentRow {
  id: string;
  name: string;
  description: string;
  icon: string;
  model_id: string | null;
  tool_permissions: string;
  temperature: number | null;
  max_tokens: number | null;
  timeout: number | null;
  is_builtin: number;
  is_enabled: number;
  is_default: number;
  auto_route_enabled: number;
  sort_order: number;
  is_deleted: number;
  created_at: number;
  updated_at: number;
}

function mapRow(row: AgentRow): AiAgent {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    icon: row.icon,
    modelId: row.model_id,
    toolPermissions: row.tool_permissions,
    temperature: row.temperature,
    maxTokens: row.max_tokens,
    timeout: row.timeout,
    isBuiltin: Number(row.is_builtin),
    isEnabled: Number(row.is_enabled),
    isDefault: Number(row.is_default),
    autoRouteEnabled: Number(row.auto_route_enabled),
    sortOrder: Number(row.sort_order),
    isDeleted: Number(row.is_deleted),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

const FULL_TOOLS: ToolPermission = { v: 1, allowed: ['query_memos', 'create_memo', 'update_memo', 'delete_memo', 'complete_memo', 'reopen_memo', 'set_reminder', 'cancel_reminder', 'query_calendar', 'batch_update', 'update_category'] };
const SAFE_TOOLS: ToolPermission = { v: 1, allowed: ['query_memos', 'create_memo', 'update_memo', 'complete_memo', 'reopen_memo', 'query_calendar', 'update_category'] };

export class DefaultAgentService {
  constructor(private readonly driver: SqliteDriver) {}

  async list(includeDeleted = false): Promise<AiAgent[]> {
    const where = includeDeleted ? '' : 'WHERE is_deleted = 0';
    const rows = await this.driver.query<AgentRow>(`SELECT * FROM ai_agents ${where} ORDER BY is_default DESC, sort_order ASC, created_at ASC`);
    return rows.map(mapRow);
  }

  async findById(id: string): Promise<AiAgent | null> {
    const rows = await this.driver.query<AgentRow>('SELECT * FROM ai_agents WHERE id = ? LIMIT 1', [id]);
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async ensureBuiltinAgents(): Promise<void> {
    const now = Date.now();
    const id = SINGLE_ASSISTANT_ID;
    const description = '备忘录智能体：理解自然语言、提取事项和时间参数，由 APP 校验后完成备忘录与便签的新增、删除或查询。';
    await this.driver.transaction(async (executor) => {
      // Keep legacy rows for conversation/backup compatibility, but expose only the single assistant.
      await executor.execute(
        'UPDATE ai_agents SET is_enabled = 0, auto_route_enabled = 0, is_deleted = 1, updated_at = ? WHERE id <> ? AND (is_deleted = 0 OR is_enabled = 1 OR auto_route_enabled = 1)',
        [now, id],
      );
      const existing = await executor.query<{ id: string }>('SELECT id FROM ai_agents WHERE id = ? LIMIT 1', [id]);
      if (existing[0]) {
        await executor.execute(
          `UPDATE ai_agents SET name = ?, description = ?, icon = ?, tool_permissions = ?, is_builtin = 1, is_enabled = 1,
            is_default = 1, auto_route_enabled = 0, sort_order = 0, is_deleted = 0, updated_at = ? WHERE id = ?`,
          [SINGLE_ASSISTANT_NAME, description, '📝', JSON.stringify(FULL_TOOLS), now, id],
        );
      } else {
        await executor.execute(
          `INSERT INTO ai_agents (id, name, description, icon, model_id, tool_permissions, temperature, max_tokens, timeout,
            is_builtin, is_enabled, is_default, auto_route_enabled, sort_order, is_deleted, created_at, updated_at)
           VALUES (?, ?, ?, ?, NULL, ?, NULL, NULL, NULL, 1, 1, 1, 0, 0, 0, ?, ?)`,
          [id, SINGLE_ASSISTANT_NAME, description, '📝', JSON.stringify(FULL_TOOLS), now, now],
        );
      }
      const prompt = await executor.query<{ id: string }>('SELECT id FROM ai_prompts WHERE agent_id = ? LIMIT 1', [id]);
      if (prompt[0]) {
        await executor.execute('UPDATE ai_prompts SET default_prompt = ?, updated_at = ? WHERE agent_id = ?', [DEFAULT_ASSISTANT_PROMPT, now, id]);
      } else {
        await executor.execute(
          `INSERT INTO ai_prompts (id, agent_id, default_prompt, custom_prompt, active_version_id, is_customized, created_at, updated_at)
           VALUES (?, ?, ?, NULL, NULL, 0, ?, ?)`,
          [createId(), id, DEFAULT_ASSISTANT_PROMPT, now, now],
        );
      }
    });
  }

  async create(input: AgentInput): Promise<AiAgent> {
    const name = input.name.trim();
    if (!name) {
      throw new Error('智能体名称不能为空。');
    }
    const id = createId();
    const now = Date.now();
    const permissions = input.toolPermissions ?? SAFE_TOOLS;
    await this.driver.execute(
      `INSERT INTO ai_agents (id, name, description, icon, model_id, tool_permissions, temperature, max_tokens, timeout,
        is_builtin, is_enabled, is_default, auto_route_enabled, sort_order, is_deleted, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 0, ?, ?)`,
      [
        id,
        name,
        input.description?.trim() || '',
        input.icon?.trim() || '🤖',
        input.modelId || null,
        JSON.stringify(permissions),
        input.temperature ?? null,
        input.maxTokens ?? null,
        input.timeout ?? null,
        input.isEnabled === false ? 0 : 1,
        input.isDefault ? 1 : 0,
        input.autoRouteEnabled === false ? 0 : 1,
        await this.nextSortOrder(),
        now,
        now,
      ],
    );
    await this.driver.execute(
      `INSERT INTO ai_prompts (id, agent_id, default_prompt, custom_prompt, active_version_id, is_customized, created_at, updated_at)
       VALUES (?, ?, ?, NULL, NULL, 0, ?, ?)`,
      [createId(), id, '你是自定义智能体。请简洁直接地完成任务，信息不足时主动追问。', now, now],
    );
    return (await this.findById(id)) as AiAgent;
  }

  async update(id: string, input: Partial<AgentInput>): Promise<AiAgent | null> {
    const current = await this.findById(id);
    if (!current || current.isDeleted === 1) {
      return null;
    }
    if (current.isBuiltin === 1 && current.isDefault === 1 && input.isEnabled === false) {
      throw new Error('备忘录智能体不可停用。');
    }
    if (current.isBuiltin === 1 && input.autoRouteEnabled === false && current.isDefault === 1) {
      throw new Error('备忘录智能体不可关闭路由。');
    }
    const name = input.name?.trim() || current.name;
    await this.driver.execute(
      `UPDATE ai_agents SET name = ?, description = ?, icon = ?, model_id = ?, tool_permissions = ?,
        temperature = ?, max_tokens = ?, timeout = ?, is_enabled = ?, is_default = ?, auto_route_enabled = ?, updated_at = ?
       WHERE id = ?`,
      [
        name,
        input.description !== undefined ? input.description.trim() : current.description,
        input.icon !== undefined ? input.icon.trim() || '🤖' : current.icon,
        input.modelId !== undefined ? input.modelId : current.modelId,
        input.toolPermissions ? JSON.stringify(input.toolPermissions) : current.toolPermissions,
        input.temperature !== undefined ? input.temperature : current.temperature,
        input.maxTokens !== undefined ? input.maxTokens : current.maxTokens,
        input.timeout !== undefined ? input.timeout : current.timeout,
        input.isEnabled !== undefined ? (input.isEnabled ? 1 : 0) : current.isEnabled,
        input.isDefault !== undefined ? (input.isDefault ? 1 : 0) : current.isDefault,
        input.autoRouteEnabled !== undefined ? (input.autoRouteEnabled ? 1 : 0) : current.autoRouteEnabled,
        Date.now(),
        id,
      ],
    );
    return this.findById(id);
  }

  async remove(id: string): Promise<boolean> {
    const current = await this.findById(id);
    if (!current || current.isDeleted === 1) {
      return false;
    }
    if (current.isBuiltin === 1) {
      throw new Error('内置智能体不可删除。');
    }
    await this.driver.execute('UPDATE ai_agents SET is_deleted = 1, updated_at = ? WHERE id = ?', [Date.now(), id]);
    return true;
  }

  async clone(id: string): Promise<AiAgent | null> {
    const source = await this.findById(id);
    if (!source) {
      return null;
    }
    const copy = await this.create({
      name: `${source.name} 副本`,
      description: source.description,
      icon: source.icon,
      modelId: source.modelId,
      toolPermissions: this.parsePermissions(source.toolPermissions),
      temperature: source.temperature,
      maxTokens: source.maxTokens,
      timeout: source.timeout,
      isEnabled: source.isEnabled === 1,
      autoRouteEnabled: source.autoRouteEnabled === 1,
    });
    const prompt = await this.driver.query<{ default_prompt: string; custom_prompt: string | null }>(
      'SELECT default_prompt, custom_prompt FROM ai_prompts WHERE agent_id = ? LIMIT 1',
      [id],
    );
    if (prompt[0]) {
      await this.driver.execute(
        'UPDATE ai_prompts SET default_prompt = ?, custom_prompt = ?, updated_at = ? WHERE agent_id = ?',
        [prompt[0].custom_prompt || prompt[0].default_prompt, null, Date.now(), copy.id],
      );
    }
    return copy;
  }

  async setEnabled(id: string, enabled: boolean): Promise<AiAgent | null> {
    return this.update(id, { isEnabled: enabled });
  }

  parsePermissions(value: string): ToolPermission {
    try {
      const parsed = JSON.parse(value) as ToolPermission;
      return { v: 1, allowed: Array.isArray(parsed.allowed) ? parsed.allowed : [] };
    } catch {
      return { v: 1, allowed: [] };
    }
  }

  private async nextSortOrder(): Promise<number> {
    const rows = await this.driver.query<{ max_order: number | null }>('SELECT MAX(sort_order) AS max_order FROM ai_agents');
    return Number(rows[0]?.max_order ?? -1) + 1;
  }
}
