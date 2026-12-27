import { OpenAiCompatibleClient } from '@/ai';
import type { AiModel, ModelPurpose } from '@/types/models';
import type { SqliteDriver } from '@/database';
import { getSecret, removeSecret, setSecret } from '@/security';
import { createId } from '@/utils/id';
import { PROVIDER_PRESETS, SPEECH_PROVIDER_PRESETS, type ProviderPreset } from '@/constants/modelPresets';

export const MODEL_API_KEY_SECRET_PREFIX = 'model_api_key:';

export interface ModelInput {
  name: string;
  purpose?: ModelPurpose;
  baseUrl: string;
  modelName: string;
  apiType?: string;
  apiKey?: string;
  temperature?: number | null;
  maxTokens?: number | null;
  timeout?: number | null;
  extraParams?: string | null;
  isEnabled?: boolean;
  isDefault?: boolean;
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
}

interface ModelRow {
  id: string;
  name: string;
  purpose: ModelPurpose;
  base_url: string;
  model_name: string;
  api_type: string;
  temperature: number | null;
  max_tokens: number | null;
  timeout: number | null;
  extra_params: string | null;
  is_enabled: number;
  is_default: number;
  created_at: number;
  updated_at: number;
}

function mapRow(row: ModelRow): AiModel {
  return {
    id: row.id,
    name: row.name,
    purpose: row.purpose === 'speech' ? 'speech' : 'chat',
    baseUrl: row.base_url,
    modelName: row.model_name,
    apiType: row.api_type,
    temperature: row.temperature,
    maxTokens: row.max_tokens,
    timeout: row.timeout,
    extraParams: row.extra_params,
    isEnabled: Number(row.is_enabled),
    isDefault: Number(row.is_default),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export class DefaultModelService {
  constructor(private readonly driver: SqliteDriver) {}

  async list(purpose?: ModelPurpose): Promise<AiModel[]> {
    const rows = purpose
      ? await this.driver.query<ModelRow>('SELECT * FROM ai_models WHERE purpose = ? ORDER BY is_default DESC, created_at ASC', [purpose])
      : await this.driver.query<ModelRow>('SELECT * FROM ai_models ORDER BY purpose ASC, is_default DESC, created_at ASC');
    return rows.map(mapRow);
  }

  async findById(id: string): Promise<AiModel | null> {
    const rows = await this.driver.query<ModelRow>('SELECT * FROM ai_models WHERE id = ? LIMIT 1', [id]);
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async create(input: ModelInput): Promise<AiModel> {
    this.validate(input);
    const id = createId();
    const now = Date.now();
    const purpose: ModelPurpose = input.purpose === 'speech' ? 'speech' : 'chat';
    // 每一类第一次添加的模型必须自动成为该类默认，不能因表单传入 false 而留下无默认状态。
    const shouldDefault = input.isDefault === true || (await this.count(purpose)) === 0;
    if (shouldDefault) {
      await this.clearDefault(purpose);
    }
    await this.driver.execute(
      `INSERT INTO ai_models (id, name, purpose, base_url, model_name, api_type, temperature, max_tokens, timeout, extra_params, is_enabled, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.name.trim(),
        purpose,
        input.baseUrl.trim(),
        input.modelName.trim(),
        input.apiType?.trim() || 'openai',
        input.temperature ?? null,
        input.maxTokens ?? null,
        input.timeout ?? null,
        input.extraParams ?? null,
        input.isEnabled === false ? 0 : 1,
        shouldDefault ? 1 : 0,
        now,
        now,
      ],
    );
    if (input.apiKey) {
      await setSecret(this.apiKeyName(id), input.apiKey);
    }
    return (await this.findById(id)) as AiModel;
  }

  async update(id: string, input: Partial<ModelInput>): Promise<AiModel | null> {
    const current = await this.findById(id);
    if (!current) {
      return null;
    }
    const name = input.name?.trim();
    if (name === '') {
      throw new Error('模型名称不能为空。');
    }
    if (input.baseUrl === '') {
      throw new Error('Base URL 不能为空。');
    }
    if (input.modelName === '') {
      throw new Error('模型名称不能为空。');
    }
    const shouldDefault = input.isDefault ?? current.isDefault === 1;
    const enabled = input.isEnabled === undefined ? current.isEnabled === 1 : input.isEnabled;
    if (!enabled && shouldDefault) {
      throw new Error('默认模型必须保持启用。');
    }
    if (shouldDefault && current.isDefault !== 1) {
      await this.clearDefault(current.purpose);
    }
    await this.driver.execute(
      `UPDATE ai_models SET name = ?, base_url = ?, model_name = ?, api_type = ?,
        temperature = ?, max_tokens = ?, timeout = ?, extra_params = ?, is_enabled = ?, is_default = ?, updated_at = ?
       WHERE id = ?`,
      [
        name ?? current.name,
        input.baseUrl?.trim() ?? current.baseUrl,
        input.modelName?.trim() ?? current.modelName,
        input.apiType?.trim() ?? current.apiType,
        input.temperature !== undefined ? input.temperature : current.temperature,
        input.maxTokens !== undefined ? input.maxTokens : current.maxTokens,
        input.timeout !== undefined ? input.timeout : current.timeout,
        input.extraParams !== undefined ? input.extraParams : current.extraParams,
        enabled ? 1 : 0,
        shouldDefault ? 1 : 0,
        Date.now(),
        id,
      ],
    );
    if (input.apiKey) {
      await setSecret(this.apiKeyName(id), input.apiKey);
    }
    return this.findById(id);
  }

  async remove(id: string): Promise<boolean> {
    const current = await this.findById(id);
    if (!current) {
      return false;
    }
    if (current.isDefault === 1) {
      throw new Error('请先把默认模型切换到其他模型，再删除该模型。');
    }
    await this.driver.transaction(async (executor) => {
      await executor.execute('UPDATE ai_agents SET model_id = NULL, updated_at = ? WHERE model_id = ?', [Date.now(), id]);
      await executor.execute('DELETE FROM ai_models WHERE id = ?', [id]);
    });
    await removeSecret(this.apiKeyName(id));
    return true;
  }

  async setDefault(id: string): Promise<AiModel | null> {
    const model = await this.findById(id);
    if (!model || model.isEnabled !== 1) {
      throw new Error('默认模型必须存在且已启用。');
    }
    await this.driver.transaction(async (executor) => {
      await executor.execute('UPDATE ai_models SET is_default = 0 WHERE purpose = ?', [model.purpose]);
      await executor.execute('UPDATE ai_models SET is_default = 1, updated_at = ? WHERE id = ?', [Date.now(), id]);
    });
    return this.findById(id);
  }

  async setEnabled(id: string, enabled: boolean): Promise<AiModel | null> {
    const current = await this.findById(id);
    if (!current || (current.isDefault === 1 && !enabled)) {
      throw new Error('默认模型不能停用。');
    }
    await this.driver.execute('UPDATE ai_models SET is_enabled = ?, updated_at = ? WHERE id = ?', [enabled ? 1 : 0, Date.now(), id]);
    return this.findById(id);
  }

  async hasApiKey(id: string): Promise<boolean> {
    return Boolean(await getSecret(this.apiKeyName(id)));
  }

  async fetchAvailableModels(id: string): Promise<{ models: string[]; source: 'remote' | 'preset'; message: string }> {
    const model = await this.findById(id);
    if (!model) {
      return { models: [], source: 'preset', message: '模型不存在。' };
    }
    const presets = model.purpose === 'speech' ? SPEECH_PROVIDER_PRESETS : PROVIDER_PRESETS;
    const preset = this.findPreset(model.baseUrl, presets);
    const presetModels = preset?.models.map((item) => item.id).filter(Boolean) ?? [];
    if (model.purpose === 'speech') {
      return {
        models: presetModels,
        source: 'preset',
        message: presetModels.length ? '语音模型使用预制列表；如厂商新增模型，可在高级设置手动填写模型 ID。' : '自定义语音接口请手动填写模型 ID。',
      };
    }
    const apiKey = await getSecret(this.apiKeyName(id));
    if (!apiKey) {
      return { models: presetModels, source: 'preset', message: '未配置 API Key，显示预制模型列表。' };
    }
    const endpoint = /\/v\d+$/i.test(model.baseUrl) ? `${model.baseUrl}/models` : `${model.baseUrl}/v1/models`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${apiKey}` }, cache: 'no-store', signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as { data?: Array<{ id?: string }> };
      const remote = (data.data ?? []).map((item) => item.id).filter((item): item is string => Boolean(item));
      if (!remote.length) {
        throw new Error('厂商未返回模型列表');
      }
      return { models: [...new Set([...remote, ...presetModels])], source: 'remote', message: `已从厂商更新 ${remote.length} 个模型。` };
    } catch (error) {
      return { models: presetModels, source: 'preset', message: `在线更新失败，已使用预制列表：${error instanceof Error ? error.message : '网络错误'}` };
    } finally {
      clearTimeout(timeout);
    }
  }
  async testConnection(id: string, override?: { apiKey?: string }): Promise<ConnectionTestResult> {
    const model = await this.findById(id);
    if (!model) {
      return { ok: false, latencyMs: 0, message: '模型不存在。' };
    }
    if (model.purpose === 'speech') {
      return { ok: false, latencyMs: 0, message: '语音识别模型不使用文字对话测试，请在语音输入时验证。' };
    }
    const apiKey = override?.apiKey || (await getSecret(this.apiKeyName(id)));
    if (!apiKey) {
      return { ok: false, latencyMs: 0, message: '尚未配置 API Key。' };
    }
    const client = new OpenAiCompatibleClient({
      baseUrl: model.baseUrl,
      apiKey,
      modelName: model.modelName,
      temperature: model.temperature ?? undefined,
      // A connectivity probe must tolerate providers that spend a few tokens on reasoning before content.
      maxTokens: Math.max(model.maxTokens ?? 64, 64),
      timeoutMs: model.timeout ?? 15_000,
      allowInsecureBaseUrl: model.baseUrl.startsWith('http://'),
    });
    const started = performance.now();
    try {
      // `chat` is a single non-streaming request. Any schema-valid API response proves the connection works,
      // even if a reasoning model returns no visible prose.
      await client.chat([{ role: 'user', content: '请只回复 ok' }]);
      return { ok: true, latencyMs: Math.round(performance.now() - started), message: '连接成功。' };
    } catch (error) {
      return { ok: false, latencyMs: Math.round(performance.now() - started), message: error instanceof Error ? error.message : '连接失败。' };
    }
  }

  private apiKeyName(id: string): string {
    return `${MODEL_API_KEY_SECRET_PREFIX}${id}`;
  }

  private findPreset(baseUrl: string, presets: ProviderPreset[]): ProviderPreset | undefined {
    const endpoint = baseUrl.trim().replace(/\/+$/, '').toLowerCase();
    return presets.find((item) => {
      if (!item.baseUrl) return false;
      const presetEndpoint = item.baseUrl.trim().replace(/\/+$/, '').toLowerCase();
      return endpoint === presetEndpoint || endpoint.startsWith(`${presetEndpoint}/`) || presetEndpoint.startsWith(`${endpoint}/`);
    });
  }

  private async clearDefault(purpose: ModelPurpose): Promise<void> {
    await this.driver.execute('UPDATE ai_models SET is_default = 0 WHERE purpose = ?', [purpose]);
  }

  private async count(purpose: ModelPurpose): Promise<number> {
    const rows = await this.driver.query<{ count: number }>('SELECT COUNT(*) AS count FROM ai_models WHERE purpose = ?', [purpose]);
    return Number(rows[0]?.count ?? 0);
  }

  private validate(input: ModelInput): void {
    if (!input.name.trim()) {
      throw new Error('模型名称不能为空。');
    }
    if (!input.baseUrl.trim()) {
      throw new Error('Base URL 不能为空。');
    }
    if (!input.modelName.trim()) {
      throw new Error('模型名称不能为空。');
    }
  }
}
