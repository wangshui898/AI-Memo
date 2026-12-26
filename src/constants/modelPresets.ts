import type { ModelIconId } from './modelIcons';

export interface ModelChoice {
  id: string;
  label: string;
  temperature?: number;
  maxTokens?: number;
  timeout?: number;
}

export interface ProviderPreset {
  id: string;
  name: string;
  iconId?: ModelIconId;
  color: string;
  baseUrl: string;
  apiType: string;
  description: string;
  models: ModelChoice[];
  /** 仅语音识别预设需要声明协议能力与单次录音上限。 */
  speech?: {
    maxAudioSeconds: number;
    supportsLanguage: boolean;
    supportsResponseFormat: boolean;
  };
}

const ZHIPU_BASE = 'https://open.bigmodel.cn/api/paas/v4';
const DASHSCOPE_BASE = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const ARK_BASE = 'https://ark.cn-beijing.volces.com/api/v3';
const MOONSHOT_BASE = 'https://api.moonshot.cn/v1';

const DEEPSEEK_MODELS: ModelChoice[] = [
  { id: 'deepseek-chat', label: 'DeepSeek Chat', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
  { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner', temperature: 0.6, maxTokens: 8192, timeout: 60000 },
];

const QWEN_MODELS: ModelChoice[] = [
  { id: 'qwen-plus', label: 'Qwen Plus', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
  { id: 'qwen-max', label: 'Qwen Max', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
  { id: 'qwen-turbo', label: 'Qwen Turbo', temperature: 0.7, maxTokens: 4096, timeout: 20000 },
];

const GLM_MODELS: ModelChoice[] = [
  { id: 'glm-4-plus', label: 'GLM-4 Plus', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
  { id: 'glm-4-air', label: 'GLM-4 Air', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
  { id: 'glm-4-flash', label: 'GLM-4 Flash', temperature: 0.7, maxTokens: 4096, timeout: 20000 },
];

const MOONSHOT_MODELS: ModelChoice[] = [
  { id: 'moonshot-v1-8k', label: 'Moonshot 8K', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
  { id: 'moonshot-v1-32k', label: 'Moonshot 32K', temperature: 0.7, maxTokens: 4096, timeout: 45000 },
];

const MANUAL_MODEL_NOTE = '模型 ID 由接入平台提供，可在模型列表中刷新或手动填写。';

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'deepseek', name: 'DeepSeek', iconId: 'deepseek', color: '#4d6bfe', baseUrl: 'https://api.deepseek.com/v1', apiType: 'openai',
    description: '深度求索官方 OpenAI 兼容接口', models: DEEPSEEK_MODELS,
  },
  {
    id: 'qwen', name: '通义千问', iconId: 'qwen', color: '#615ced', baseUrl: DASHSCOPE_BASE, apiType: 'openai',
    description: '阿里云百炼兼容模式', models: QWEN_MODELS,
  },
  {
    id: 'doubao', name: '豆包', iconId: 'doubao', color: '#2563eb', baseUrl: ARK_BASE, apiType: 'openai',
    description: '火山方舟兼容接口，具体模型可使用平台提供的接入点 ID', models: [
      { id: '', label: '填写接入点 ID', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
    ],
  },
  {
    id: 'moonshot', name: 'Kimi 月之暗面', iconId: 'kimi', color: '#111827', baseUrl: MOONSHOT_BASE, apiType: 'openai',
    description: 'Moonshot Kimi 开放平台', models: MOONSHOT_MODELS,
  },
  {
    id: 'moonshot-brand', name: 'Moonshot', iconId: 'moonshot', color: '#111827', baseUrl: MOONSHOT_BASE, apiType: 'openai',
    description: '月之暗面 Moonshot 的单色品牌入口', models: MOONSHOT_MODELS,
  },
  {
    id: 'zhipu', name: '智谱 GLM', iconId: 'zhipu', color: '#2f6bff', baseUrl: ZHIPU_BASE, apiType: 'openai',
    description: '智谱开放平台 OpenAI 兼容接口', models: GLM_MODELS,
  },
  {
    id: 'alibabacloud', name: '阿里云百炼', iconId: 'alibabacloud', color: '#ff6a00', baseUrl: DASHSCOPE_BASE, apiType: 'openai',
    description: '阿里云百炼平台入口；模型 ID 可从百炼控制台填写', models: QWEN_MODELS,
  },
  {
    id: 'volcengine', name: '火山引擎', iconId: 'volcengine', color: '#3370ff', baseUrl: ARK_BASE, apiType: 'openai',
    description: `火山引擎方舟平台入口。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'chatglm', name: 'ChatGLM', iconId: 'chatglm', color: '#3b82f6', baseUrl: ZHIPU_BASE, apiType: 'openai',
    description: `智谱 ChatGLM 品牌入口。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'qingyan', name: '智谱清言', iconId: 'qingyan', color: '#2563eb', baseUrl: ZHIPU_BASE, apiType: 'openai',
    description: `智谱清言品牌入口，使用智谱开放平台接口。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'zai', name: 'Z.ai', iconId: 'zai', color: '#0f172a', baseUrl: 'https://api.z.ai/api/paas/v4', apiType: 'openai',
    description: `Z.ai 国际站兼容接口。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'codegeex', name: 'CodeGeeX', iconId: 'codegeex', color: '#4f46e5', baseUrl: ZHIPU_BASE, apiType: 'openai',
    description: `CodeGeeX 品牌入口，请填写平台当前开放的模型 ID。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'cogview', name: 'CogView', iconId: 'cogview', color: '#2563eb', baseUrl: ZHIPU_BASE, apiType: 'openai',
    description: `CogView 品牌入口，仅当你拥有兼容的模型 ID 时使用。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'cogvideo', name: 'CogVideo', iconId: 'cogvideo', color: '#0ea5e9', baseUrl: ZHIPU_BASE, apiType: 'openai',
    description: `CogVideo 品牌入口，仅当你拥有兼容的服务地址与模型 ID 时使用。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'glmv', name: 'GLM-V', iconId: 'glmv', color: '#2563eb', baseUrl: ZHIPU_BASE, apiType: 'openai',
    description: `GLM-V 品牌入口。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'baidu', name: '百度', iconId: 'baidu', color: '#2932e1', baseUrl: 'https://qianfan.baidubce.com/v2', apiType: 'openai',
    description: `百度智能云千帆兼容接口。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'hunyuan', name: '腾讯混元', iconId: 'hunyuan', color: '#2563eb', baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1', apiType: 'openai',
    description: `腾讯混元兼容接口。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'yuanbao', name: '腾讯元宝', iconId: 'yuanbao', color: '#1d4ed8', baseUrl: '', apiType: 'openai',
    description: `腾讯元宝品牌图标入口；如使用自有兼容网关，请在高级设置填写地址与模型 ID。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'minimax', name: 'MiniMax', iconId: 'minimax', color: '#f97316', baseUrl: 'https://api.minimax.chat/v1', apiType: 'openai',
    description: 'MiniMax 开放平台', models: [
      { id: 'MiniMax-Text-01', label: 'MiniMax Text 01', temperature: 0.7, maxTokens: 4096, timeout: 45000 },
    ],
  },
  {
    id: 'baichuan', name: '百川', iconId: 'baichuan', color: '#f97316', baseUrl: 'https://api.baichuan-ai.com/v1', apiType: 'openai',
    description: `百川智能兼容接口。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'yi', name: '零一万物 Yi', iconId: 'yi', color: '#0f766e', baseUrl: 'https://api.lingyiwanwu.com/v1', apiType: 'openai',
    description: `零一万物 Yi 兼容接口。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'baai', name: '智源 BAAI', iconId: 'baai', color: '#0f172a', baseUrl: '', apiType: 'openai',
    description: `智源 BAAI 品牌图标入口；请在高级设置填写可用的 OpenAI 兼容地址与模型 ID。`, models: [],
  },
  {
    id: 'tiangong', name: '天工', iconId: 'tiangong', color: '#2563eb', baseUrl: '', apiType: 'openai',
    description: `天工品牌图标入口；请在高级设置填写可用的 OpenAI 兼容地址与模型 ID。`, models: [],
  },
  {
    id: 'sensenova', name: '商汤 SenseNova', iconId: 'sensenova', color: '#2563eb', baseUrl: 'https://api.sensenova.cn/compatible-mode/v1', apiType: 'openai',
    description: `商汤 SenseNova 兼容接口。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'stepfun', name: '阶跃星辰', iconId: 'stepfun', color: '#111827', baseUrl: 'https://api.stepfun.com/v1', apiType: 'openai',
    description: `阶跃星辰兼容接口。${MANUAL_MODEL_NOTE}`, models: [],
  },
  {
    id: 'kling', name: '快手可灵', iconId: 'kling', color: '#111827', baseUrl: '', apiType: 'openai',
    description: `快手可灵品牌图标入口；仅当你拥有可用的文本对话兼容网关时使用。`, models: [],
  },
  {
    id: 'longcat', name: 'LongCat', iconId: 'longcat', color: '#f59e0b', baseUrl: '', apiType: 'openai',
    description: `LongCat 品牌图标入口；请在高级设置填写可用的 OpenAI 兼容地址与模型 ID。`, models: [],
  },
  {
    id: 'siliconflow', name: '硅基流动', color: '#10b981', baseUrl: 'https://api.siliconflow.cn/v1', apiType: 'openai',
    description: 'SiliconFlow OpenAI 兼容接口（未提供对应品牌 SVG，使用通用图标）', models: [
      { id: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek V3', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
      { id: 'Qwen/Qwen2.5-72B-Instruct', label: 'Qwen 2.5 72B', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
    ],
  },
];

/**
 * 语音识别统一使用 multipart/form-data，仅收录官方文档明确提供该协议的服务。
 * 不在列表中臆造厂商参数；其他兼容服务可以通过“自定义兼容接口”接入。
 */
export const SPEECH_PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'openai', name: 'OpenAI', color: '#10a37f', baseUrl: 'https://api.openai.com/v1', apiType: 'openai',
    description: 'OpenAI 语音转文字接口（/audio/transcriptions）',
    models: [
      { id: 'gpt-4o-mini-transcribe', label: 'GPT-4o mini Transcribe', timeout: 60000 },
      { id: 'whisper-1', label: 'Whisper 1', timeout: 60000 },
    ],
    speech: { maxAudioSeconds: 120, supportsLanguage: true, supportsResponseFormat: true },
  },
  {
    id: 'siliconflow', name: '硅基流动', color: '#10b981', baseUrl: 'https://api.siliconflow.cn/v1', apiType: 'openai',
    description: 'SiliconFlow 语音转文本接口（/audio/transcriptions）',
    models: [
      { id: 'FunAudioLLM/SenseVoiceSmall', label: 'SenseVoice Small', timeout: 60000 },
      { id: 'TeleAI/TeleSpeechASR', label: 'TeleSpeech ASR', timeout: 60000 },
    ],
    speech: { maxAudioSeconds: 120, supportsLanguage: false, supportsResponseFormat: false },
  },
  {
    id: 'zhipu', name: '智谱 GLM-ASR', iconId: 'zhipu', color: '#2f6bff', baseUrl: ZHIPU_BASE, apiType: 'openai',
    description: '智谱开放平台语音转文本；GLM-ASR-2512 单段最长 30 秒',
    models: [
      { id: 'glm-asr-2512', label: 'GLM-ASR-2512', timeout: 60000 },
    ],
    speech: { maxAudioSeconds: 30, supportsLanguage: false, supportsResponseFormat: false },
  },
  {
    id: 'zai', name: 'Z.ai GLM-ASR', iconId: 'zai', color: '#0f172a', baseUrl: 'https://api.z.ai/api/paas/v4', apiType: 'openai',
    description: 'Z.ai 国际站语音转文本；GLM-ASR-2512 单段最长 30 秒',
    models: [
      { id: 'glm-asr-2512', label: 'GLM-ASR-2512', timeout: 60000 },
    ],
    speech: { maxAudioSeconds: 30, supportsLanguage: false, supportsResponseFormat: false },
  },
  {
    id: 'groq', name: 'Groq', color: '#f55036', baseUrl: 'https://api.groq.com/openai/v1', apiType: 'openai',
    description: 'Groq OpenAI 兼容语音转写接口（/audio/transcriptions）',
    models: [
      { id: 'whisper-large-v3-turbo', label: 'Whisper Large v3 Turbo', timeout: 60000 },
      { id: 'whisper-large-v3', label: 'Whisper Large v3', timeout: 60000 },
    ],
    speech: { maxAudioSeconds: 120, supportsLanguage: true, supportsResponseFormat: true },
  },
];

export function findProvider(id: string, presets: ProviderPreset[] = PROVIDER_PRESETS): ProviderPreset | undefined {
  return presets.find((item) => item.id === id);
}

export function providerForModel(modelName: string): ProviderPreset | undefined {
  return PROVIDER_PRESETS.find((provider) => provider.models.some((model) => model.id === modelName));
}

interface ModelIdentity {
  name: string;
  baseUrl: string;
  modelName: string;
}

function normalizeEndpoint(value: string): string {
  return value.trim().replace(/\/+$/, '').toLowerCase();
}

export function providerForModelRecord(model: ModelIdentity, presets: ProviderPreset[] = PROVIDER_PRESETS): ProviderPreset | undefined {
  const byName = presets.find((provider) => provider.name === model.name.trim());
  if (byName) return byName;
  const byModel = presets.find((provider) => provider.models.some((choice) => choice.id && choice.id === model.modelName));
  if (byModel) return byModel;
  const endpoint = normalizeEndpoint(model.baseUrl);
  if (!endpoint) return undefined;
  return presets.find((provider) => {
    if (!provider.baseUrl) return false;
    const presetEndpoint = normalizeEndpoint(provider.baseUrl);
    return endpoint === presetEndpoint || endpoint.startsWith(`${presetEndpoint}/`) || presetEndpoint.startsWith(`${endpoint}/`);
  });
}
