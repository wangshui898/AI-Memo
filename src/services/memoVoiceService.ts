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
import { applyExplicitAdvanceReminder } from '@/utils/reminderOffset';
import { firstFutureReminderOccurrence, isSupportedReminderRepeatRule, normalizeReminderRepeatRule } from '@/utils/reminderRepeat';
import { DefaultAgentService } from './agentService';
import { DefaultCategoryService } from './categoryService';
import { DefaultModelService } from './modelService';
import { DefaultPromptService } from './promptService';

export interface VoiceMemoDraft {
  transcript: string;
  title: string;
  content: string;
  categoryId: string | null;
  scheduledAt: number | null;
  timezone: string | null;
  remindBeforeMinutes: number;
  remindAfterMinutes: number;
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
    if (!clean) throw new Error('没有识别到可整理的内容。');

    await this.agents.ensureBuiltinAgents();
    const agents = await this.agents.list();
    const general = agents.find((item) => item.id === SINGLE_ASSISTANT_ID) ?? agents[0] ?? null;
    const enabledModels = (await this.models.list('chat')).filter((item) => item.isEnabled === 1);
    const model = (general?.modelId ? enabledModels.find((item) => item.id === general.modelId) : null)
      ?? enabledModels.find((item) => item.isDefault === 1)
      ?? enabledModels[0]
      ?? null;
    const fallback: VoiceMemoDraft = {
      transcript: clean,
      title: clean.slice(0, 40),
      content: clean,
      categoryId: null,
      scheduledAt: null,
      timezone: null,
      remindBeforeMinutes: 0,
      remindAfterMinutes: 0,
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
      fallback.warning = '尚未配置可用对话模型，已将输入内容填入标题和正文，可手动调整。';
      return fallback;
    }
    const apiKey = await getSecret(`model_api_key:${model.id}`);
    if (!apiKey) {
      fallback.warning = '当前对话模型尚未配置 API Key，已将输入内容填入标题和正文，可手动调整。';
      return fallback;
    }

    try {
      const now = Date.now();
      const categories = await this.categories.listEnabled();
      const effectivePrompt = general ? await this.prompts.getEffective(general.id) : null;
      // 语音提取只产出新建事项参数，使用裁剪后的 extract 版协议。
      const systemPrompt = buildAssistantSystemPrompt({
        editablePrompt: effectivePrompt?.content || null,
        mode: 'extract',
        now,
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
      const plan = applyExplicitAdvanceReminder(clean, parseAssistantPlan(response.content));
      const title = plan.title?.trim() || fallback.title;
      const content = plan.content?.trim() ?? '';
      const category = plan.categoryName
        ? categories.find((item) => item.name === plan.categoryName)
          ?? categories.find((item) => plan.categoryName && item.name.includes(plan.categoryName))
        : null;
      const priority: MemoPriority = plan.priority ?? 'normal';
      const requestedRepeatRule = plan.repeatRule?.trim() || null;
      const repeatSupported = !requestedRepeatRule || isSupportedReminderRepeatRule(requestedRepeatRule);
      const repeatRule = repeatSupported ? normalizeReminderRepeatRule(requestedRepeatRule) : null;
      let scheduledAt: number | null = null;
      let timezone: string | null = null;
      let warning: string | null = null;
      let remindBeforeMinutes = plan.remindBeforeMinutes ?? 0;
      let remindAfterMinutes = plan.remindAfterMinutes ?? 0;
      // 显式“提前 N 分钟”兜底会用 0 清掉上一轮误填的相对提醒；0 不表示“0 分钟后”。
      const remindInMinutes = plan.remindInMinutes === 0 && remindBeforeMinutes > 0 ? null : plan.remindInMinutes;

      if (plan.dateExpr || plan.timeExpr) {
        const parsedTime = new TimeParser().parse({ dateExpr: plan.dateExpr, timeExpr: plan.timeExpr, repeatRule }, now);
        if (repeatRule && parsedTime.timestamp !== null && parsedTime.clarification === 'past_time') {
          scheduledAt = firstFutureReminderOccurrence(parsedTime.timestamp, repeatRule, now);
          timezone = parsedTime.timezone;
          if (scheduledAt === null) warning = '无法计算下一次重复提醒时间，请重新选择计划时间。';
        } else if (parsedTime.timestamp !== null && parsedTime.clarification === null) {
          scheduledAt = parsedTime.timestamp;
          timezone = parsedTime.timezone;
        } else {
          warning = parsedTime.clarification === 'past_time'
            ? '识别到的时间早于当前时间，请重新选择计划时间。'
            : parsedTime.warning || '时间信息不完整，请补全计划时间。';
        }
      } else if (remindInMinutes !== null) {
        if (remindInMinutes <= 0) {
          warning = '多久之后提醒需要一个大于 0 的分钟数。';
        } else {
          scheduledAt = now + remindInMinutes * 60_000;
          timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
        }
        remindBeforeMinutes = 0;
        remindAfterMinutes = 0;
      }
      if ((plan.dateExpr || plan.timeExpr) && remindInMinutes !== null) {
        warning = '同时识别到具体事项时间和相对当前时间的提醒，请手动确认提醒时间。';
        remindBeforeMinutes = 0;
        remindAfterMinutes = 0;
      } else if (remindBeforeMinutes > 0 && remindAfterMinutes > 0) {
        warning = '一条提醒不能同时提前和延后，请保留其中一种。';
      } else if ((remindBeforeMinutes > 0 || remindAfterMinutes > 0) && scheduledAt === null) {
        warning = '提前或延后提醒需要明确的计划时间，请先补全日期和时间。';
      }
      if (!repeatSupported) {
        warning = '重复提醒目前只支持每小时、每天、每周或每月，请重新选择频率。';
      } else if (repeatRule && scheduledAt === null && !warning) {
        warning = '重复提醒需要先选择一个未来的开始日期和具体时间。';
      }
      if (plan.action !== 'create' && !plan.title && !plan.content) {
        warning = '这段语音没有形成完整的新建事项参数，已将转写填入表单，请手动调整。';
      }

      return {
        transcript: clean,
        title,
        content,
        categoryId: category?.id ?? null,
        scheduledAt,
        timezone,
        remindBeforeMinutes,
        remindAfterMinutes,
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
      fallback.warning = `智能体整理失败（${error instanceof Error ? error.message : '未知错误'}），已将输入内容填入标题和正文。`;
      return fallback;
    }
  }
}
