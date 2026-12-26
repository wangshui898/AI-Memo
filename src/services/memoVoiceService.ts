import { OpenAiCompatibleClient, SINGLE_ASSISTANT_NAME, repairJson, TimeParser } from '@/ai';
import type { SqliteDriver } from '@/database';
import { getSecret } from '@/security';
import type { MemoPriority } from '@/types/models';
import { DefaultAgentService } from './agentService';
import { DefaultCategoryService } from './categoryService';
import { DefaultModelService } from './modelService';

export interface VoiceMemoDraft {
  transcript: string;
  title: string;
  content: string;
  remarks: string;
  categoryId: string | null;
  scheduledAt: number | null;
  timezone: string | null;
  priority: MemoPriority;
  reminderEnabled: boolean;
  repeatRule: string | null;
  agentId: string | null;
  agentName: string;
  modelId: string | null;
  modelName: string | null;
  warning: string | null;
}

interface ExtractedJson {
  title?: unknown;
  content?: unknown;
  remarks?: unknown;
  category?: unknown;
  priority?: unknown;
  date_expr?: unknown;
  time_expr?: unknown;
  repeat_rule?: unknown;
  reminder?: unknown;
}

export class MemoVoiceExtractionService {
  private readonly models: DefaultModelService;
  private readonly categories: DefaultCategoryService;
  private readonly agents: DefaultAgentService;

  constructor(driver: SqliteDriver) {
    this.models = new DefaultModelService(driver);
    this.categories = new DefaultCategoryService(driver);
    this.agents = new DefaultAgentService(driver);
  }

  async extract(transcript: string): Promise<VoiceMemoDraft> {
    const clean = transcript.trim();
    if (!clean) throw new Error('没有识别到语音内容。');
    const agents = await this.agents.list();
    const general = agents.find((item) => item.id === 'builtin-general') ?? agents[0] ?? null;
    const models = (await this.models.list()).filter((item) => item.isEnabled === 1);
    const model = models.find((item) => item.isDefault === 1) ?? models[0] ?? null;
    const fallback: VoiceMemoDraft = {
      transcript: clean, title: clean.slice(0, 40), content: clean, remarks: '', categoryId: null, scheduledAt: null, timezone: null,
      priority: 'normal', reminderEnabled: false, repeatRule: null, agentId: general?.id ?? null, agentName: general?.name ?? SINGLE_ASSISTANT_NAME,
      modelId: model?.id ?? null, modelName: model?.modelName ?? null, warning: null,
    };
    if (!model) {
      fallback.warning = '尚未配置可用模型，已将识别内容填入标题和正文，可手动调整。';
      return fallback;
    }
    const apiKey = await getSecret(`model_api_key:${model.id}`);
    if (!apiKey) {
      fallback.warning = '当前模型尚未配置 API Key，已将识别内容填入标题和正文。';
      return fallback;
    }
    try {
      const categories = await this.categories.listEnabled();
      const client = new OpenAiCompatibleClient({
        baseUrl: model.baseUrl, apiKey, modelName: model.modelName, temperature: 0.1, maxTokens: 800,
        timeoutMs: model.timeout ?? 30000, allowInsecureBaseUrl: model.baseUrl.startsWith('http://'),
      });
      const categoryNames = categories.map((item) => item.name).join('、') || '无';
      const response = await client.chat([
        { role: 'system', content: `你是备忘录信息提取助手。请从用户口述中提取信息，只输出一个 JSON 对象，不要 Markdown，不要解释。\n字段：title 标题；content 正文；remarks 备注；category 只能从这些分类名中选择：${categoryNames}，不确定为 null；priority 只能是 normal、important、urgent；date_expr 只能是 today、tomorrow、yesterday 或 YYYY-MM-DD，否则 null；time_expr 用 HH:mm 或“下午3点”，否则 null；repeat_rule 用 FREQ=DAILY、FREQ=WEEKLY、FREQ=MONTHLY 或 null；reminder 布尔值，用户明确要求提醒时为 true。\n不要输出时间戳，不要编造用户没有提供的信息。` },
        { role: 'user', content: clean },
      ]);
      const parsed = repairJson(response.content) as ExtractedJson;
      const title = typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : fallback.title;
      const content = typeof parsed.content === 'string' ? parsed.content.trim() : '';
      const remarks = typeof parsed.remarks === 'string' ? parsed.remarks.trim() : '';
      const categoryName = typeof parsed.category === 'string' ? parsed.category.trim() : '';
      const category = categories.find((item) => item.name === categoryName) ?? categories.find((item) => categoryName && item.name.includes(categoryName));
      const priority: MemoPriority = parsed.priority === 'urgent' || parsed.priority === 'important' ? parsed.priority : 'normal';
      const dateExpr = typeof parsed.date_expr === 'string' ? parsed.date_expr : null;
      const timeExpr = typeof parsed.time_expr === 'string' ? parsed.time_expr : null;
      const repeatRule = typeof parsed.repeat_rule === 'string' && parsed.repeat_rule.trim() ? parsed.repeat_rule.trim() : null;
      let scheduledAt: number | null = null;
      let timezone: string | null = null;
      if (dateExpr || timeExpr) {
        const parsedTime = new TimeParser().parse({ dateExpr, timeExpr, repeatRule });
        scheduledAt = parsedTime.timestamp;
        timezone = parsedTime.timestamp ? parsedTime.timezone : null;
      }
      return {
        transcript: clean, title, content, remarks, categoryId: category?.id ?? null, scheduledAt, timezone, priority,
        reminderEnabled: parsed.reminder === true, repeatRule, agentId: general?.id ?? null, agentName: general?.name ?? SINGLE_ASSISTANT_NAME,
        modelId: model.id, modelName: model.modelName, warning: parsedTimeWarning(dateExpr, timeExpr),
      };
    } catch (error) {
      fallback.warning = `AI 解析失败（${error instanceof Error ? error.message : '未知错误'}），已将识别内容填入标题和正文。`;
      return fallback;
    }
  }
}

function parsedTimeWarning(dateExpr: string | null, timeExpr: string | null): string | null {
  if ((dateExpr && !timeExpr) || (!dateExpr && timeExpr)) return '时间信息不完整，请检查或补全计划时间。';
  return null;
}
