import { buildAssistantSystemPrompt } from '@/ai';
import type { AiPrompt, AiPromptVersion, PromptVersionSource } from '@/types/models';
import type { SqliteDriver } from '@/database';
import { createId } from '@/utils/id';
import {
  REMOTE_PROMPT_CACHE_KEY,
  REMOTE_PROMPT_CONFIG_KEY,
  parseRemotePromptCache,
  parseRemotePromptConfig,
} from './promptRemoteService';

export interface EffectivePrompt {
  content: string;
  source: 'remote' | 'custom' | 'default';
  versionId: string | null;
  remoteVersion: string | null;
}

interface PromptRow {
  id: string;
  agent_id: string;
  default_prompt: string;
  custom_prompt: string | null;
  active_version_id: string | null;
  is_customized: number;
  created_at: number;
  updated_at: number;
}

interface VersionRow {
  id: string;
  prompt_id: string;
  version: number;
  content: string;
  source: PromptVersionSource;
  is_archived: number;
  remark: string | null;
  created_at: number;
}

function mapPrompt(row: PromptRow): AiPrompt {
  return {
    id: row.id,
    agentId: row.agent_id,
    defaultPrompt: row.default_prompt,
    customPrompt: row.custom_prompt,
    activeVersionId: row.active_version_id,
    isCustomized: Number(row.is_customized),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function mapVersion(row: VersionRow): AiPromptVersion {
  return {
    id: row.id,
    promptId: row.prompt_id,
    version: Number(row.version),
    content: row.content,
    source: row.source,
    isArchived: Number(row.is_archived),
    remark: row.remark,
    createdAt: Number(row.created_at),
  };
}

export class DefaultPromptService {
  constructor(private readonly driver: SqliteDriver) {}

  async getByAgent(agentId: string): Promise<AiPrompt | null> {
    const rows = await this.driver.query<PromptRow>('SELECT * FROM ai_prompts WHERE agent_id = ? LIMIT 1', [agentId]);
    return rows[0] ? mapPrompt(rows[0]) : null;
  }

  async getEffective(agentId: string): Promise<EffectivePrompt> {
    const prompt = await this.getByAgent(agentId);
    if (!prompt) {
      return { content: '', source: 'default', versionId: null, remoteVersion: null };
    }
    const rows = await this.driver.query<{ key: string; value: string }>(
      'SELECT key, value FROM app_settings WHERE key IN (?, ?)',
      [REMOTE_PROMPT_CONFIG_KEY, REMOTE_PROMPT_CACHE_KEY],
    );
    const values = new Map(rows.map((row) => [row.key, row.value]));
    const config = parseRemotePromptConfig(values.get(REMOTE_PROMPT_CONFIG_KEY));
    const cache = parseRemotePromptCache(values.get(REMOTE_PROMPT_CACHE_KEY));
    if (config.enabled && cache?.prompt) {
      return { content: cache.prompt, source: 'remote', versionId: null, remoteVersion: cache.version };
    }
    const custom = prompt.customPrompt?.trim();
    return {
      content: custom || prompt.defaultPrompt.trim(),
      source: custom ? 'custom' : 'default',
      versionId: prompt.activeVersionId,
      remoteVersion: null,
    };
  }

  async saveCustom(agentId: string, content: string, remark?: string): Promise<AiPrompt> {
    const prompt = await this.getByAgent(agentId);
    if (!prompt) {
      throw new Error('该智能体还没有提示词记录。');
    }
    if (!content.trim()) {
      throw new Error('智能体提示词不能为空。');
    }
    const now = Date.now();
    await this.driver.transaction(async (executor) => {
      const nextRows = await executor.query<{ max_version: number | null }>('SELECT MAX(version) AS max_version FROM ai_prompt_versions WHERE prompt_id = ?', [prompt.id]);
      const version = Number(nextRows[0]?.max_version ?? 0) + 1;
      const versionId = createId();
      await executor.execute(
        `INSERT INTO ai_prompt_versions (id, prompt_id, version, content, source, is_archived, remark, created_at)
         VALUES (?, ?, ?, ?, 'user_edit', 0, ?, ?)`,
        [versionId, prompt.id, version, content, remark?.trim() || null, now],
      );
      await executor.execute(
        'UPDATE ai_prompts SET custom_prompt = ?, active_version_id = ?, is_customized = 1, updated_at = ? WHERE id = ?',
        [content, versionId, now, prompt.id],
      );
      const promptRows = await executor.query<{ active_version_id: string | null }>('SELECT active_version_id FROM ai_prompts WHERE id = ?', [prompt.id]);
      const referenced = await executor.query<{ prompt_version_id: string | null }>('SELECT DISTINCT prompt_version_id FROM ai_conversations WHERE prompt_version_id IS NOT NULL');
      const referencedIds = new Set(referenced.map((row) => row.prompt_version_id));
      const allVersions = await executor.query<{ id: string; version: number }>('SELECT id, version FROM ai_prompt_versions WHERE prompt_id = ? ORDER BY version DESC', [prompt.id]);
      for (let index = 0; index < allVersions.length; index += 1) {
        const row = allVersions[index] as { id: string; version: number };
        const protectedVersion = row.id === promptRows[0]?.active_version_id || referencedIds.has(row.id);
        const archived = index >= 50 && !protectedVersion ? 1 : 0;
        await executor.execute('UPDATE ai_prompt_versions SET is_archived = ? WHERE id = ?', [archived, row.id]);
      }
    });
    return (await this.getByAgent(agentId)) as AiPrompt;
  }

  async restoreDefault(agentId: string): Promise<AiPrompt> {
    const prompt = await this.getByAgent(agentId);
    if (!prompt) {
      throw new Error('该智能体还没有提示词记录。');
    }
    const now = Date.now();
    await this.driver.transaction(async (executor) => {
      const nextRows = await executor.query<{ max_version: number | null }>('SELECT MAX(version) AS max_version FROM ai_prompt_versions WHERE prompt_id = ?', [prompt.id]);
      const version = Number(nextRows[0]?.max_version ?? 0) + 1;
      await executor.execute(
        `INSERT INTO ai_prompt_versions (id, prompt_id, version, content, source, is_archived, remark, created_at)
         VALUES (?, ?, ?, ?, 'restore', 0, ?, ?)`,
        [createId(), prompt.id, version, prompt.defaultPrompt, '恢复默认', now],
      );
      await executor.execute(
        'UPDATE ai_prompts SET custom_prompt = NULL, active_version_id = NULL, is_customized = 0, updated_at = ? WHERE id = ?',
        [now, prompt.id],
      );
    });
    return (await this.getByAgent(agentId)) as AiPrompt;
  }

  async versions(agentId: string): Promise<AiPromptVersion[]> {
    const prompt = await this.getByAgent(agentId);
    if (!prompt) {
      return [];
    }
    const rows = await this.driver.query<VersionRow>('SELECT * FROM ai_prompt_versions WHERE prompt_id = ? ORDER BY version DESC LIMIT 50', [prompt.id]);
    return rows.map(mapVersion);
  }

  async preview(agentId: string, _agentName: string, categories: Array<{ id: string; name: string }>): Promise<string> {
    const effective = await this.getEffective(agentId);
    if (!effective.content) {
      return '';
    }
    return buildAssistantSystemPrompt({
      editablePrompt: effective.content,
      categories: categories.map((category) => category.name),
    });
  }
}
