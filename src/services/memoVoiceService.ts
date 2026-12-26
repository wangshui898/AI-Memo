import {
  OpenAiCompatibleClient,
  SINGLE_ASSISTANT_ID,
  SINGLE_ASSISTANT_NAME,
  TimeParser,
  buildAssistantSystemPrompt,
  parseAssistantPlan,
} from '@/ai';
import type { SqliteDriver } from '@/database';
import { getSecret } from '@/security';
import type { MemoPriority } from '@/types/models';
import { DefaultAgentService } from './agentService';
import { DefaultCategoryService } from './categoryService';
import { DefaultModelService } from './modelService';
import { DefaultPromptService } from './promptService';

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

export class MemoVoiceExtractionService {
  private readonly models: DefaultModelService;
  private readonly categories: DefaultCategoryService;
  private readonly agents: DefaultAgentService;
  private readonly prompts: DefaultPromptService;

  constructor(driver: SqliteDriver) {
    this.models = new DefaultModelService(driver);
    this.categories = new DefaultCategoryService(driver);
    this.agents = new DefaultAgentService(driver);
    this.prompts = new DefaultPromptService(driver);
  }

  async extract(transcript: string): Promise<VoiceMemoDraft> {
    const clean = transcript.trim();
    if (!clean) throw new Error('没有识别到语音内容。');

    await this.agents.ensureBuiltinAgents();
    const agents = await this.agents.list();
    const general = agents.find((item) => item.id === SINGLE_ASSISTANT_ID) ?? agents[0] ?? null;
    const enabledModels = (await this.models.list()).filter((item) => item.isEnabled === 1);
    const model = (general?.modelId ? enabledModels.find((item) => item.id === general.modelId) : null)
      ?? enabledModels.find((item) => item.isDefault === 1)
      ?? enabledModels[0]
      ?? null;
    const fallback: VoiceMemoDraft = {
      transcript: clean,
      title: clean.slice(0, 40),
      content: clean,
      remarks: '',
      categoryId: null,
      scheduledAt: null,
      timezone: null,
      priority: 'normal',
      reminderEnabled: false,
      repeatRule: null,
      agentId: general?.id ?? null,
      agentName: general?.name ?? SINGLE_ASSISTANT_NAME,
      modelId: model?.id ?? null,
      modelName: model?.modelName ?? null,
      warning: null,
    };

    if (!model) {
      fallback.warning = '尚未配置可用模型，已将语音转写填入标题和正文，可手动调整。';
      return fallback;
    }
    const apiKey = await getSecret(`model_api_key:${model.id}`);
    if (!apiKey) {
      fallback.warning = '当前模型尚未配置 API Key，已将语音转写填入标题和正文，可手动调整。';
      return fallback;
    }

    try {
      const categories = await this.categories.listEnabled();
      const prompt = general ? await this.prompts.getByAgent(general.id) : null;
      // 与聊天共用同一套备忘录智能体协议；上传的只有系统识别后的文字，没有音频。
      const systemPrompt = buildAssistantSystemPrompt({
        editablePrompt: prompt?.customPrompt?.trim() || prompt?.defaultPrompt?.trim() || null,
        now: Date.now(),
        categories: categories.map((item) => item.name),
      });
      const client = new OpenAiCompatibleClient({
        baseUrl: model.baseUrl,
        apiKey,
        modelName: model.modelName,
        temperature: general?.temperature ?? Math.min(model.temperature ?? 0.2, 0.3),
        maxTokens: general?.maxTokens ?? model.maxTokens ?? 1200,
        timeoutMs: general?.timeout ?? model.timeout ?? 30_000,
        allowInsecureBaseUrl: model.baseUrl.startsWith('http://'),
      });
      const response = await client.chat([
        { role: 'system', content: systemPrompt },
        { role: 'user', content: clean },
      ]);
      const plan = parseAssistantPlan(response.content);
      const title = plan.title?.trim() || fallback.title;
      const content = plan.content?.trim() ?? '';
      const remarks = plan.remarks?.trim() ?? '';
      const category = plan.categoryName
        ? categories.find((item) => item.name === plan.categoryName)
          ?? categories.find((item) => plan.categoryName && item.name.includes(plan.categoryName))
        : null;
      const priority: MemoPriority = plan.priority ?? 'normal';
      const repeatRule = plan.repeatRule?.trim() || null;
      let scheduledAt: number | null = null;
      let timezone: string | null = null;
      let warning: string | null = null;

      if (plan.dateExpr || plan.timeExpr) {
        const parsedTime = new TimeParser().parse({ dateExpr: plan.dateExpr, timeExpr: plan.timeExpr, repeatRule }, Date.now());
        if (parsedTime.timestamp !== null && parsedTime.clarification === null) {
          scheduledAt = parsedTime.timestamp;
          timezone = parsedTime.timezone;
        } else {
          warning = parsedTime.clarification === 'past_time'
            ? '识别到的时间早于当前时间，请重新选择计划时间。'
            : parsedTime.warning || '时间信息不完整，请补全计划时间。';
        }
      }
      if (plan.action !== 'create' && !plan.title && !plan.content) {
        warning = '这段语音没有形成完整的新建事项参数，已将转写填入表单，请手动调整。';
      }

      return {
        transcript: clean,
        title,
        content,
        remarks,
        categoryId: category?.id ?? null,
        scheduledAt,
        timezone,
        priority,
        reminderEnabled: scheduledAt !== null,
        repeatRule,
        agentId: general?.id ?? null,
        agentName: general?.name ?? SINGLE_ASSISTANT_NAME,
        modelId: model.id,
        modelName: model.modelName,
        warning,
      };
    } catch (error) {
      fallback.warning = `智能体整理失败（${error instanceof Error ? error.message : '未知错误'}），已将语音转写填入标题和正文。`;
      return fallback;
    }
  }
}
