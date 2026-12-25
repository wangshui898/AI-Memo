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
  icon: string;
  color: string;
  baseUrl: string;
  apiType: string;
  description: string;
  models: ModelChoice[];
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'deepseek', name: 'DeepSeek', icon: '🐋', color: '#4d6bfe', baseUrl: 'https://api.deepseek.com/v1', apiType: 'openai',
    description: '深度求索官方 OpenAI 兼容接口',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek Chat', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
      { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner', temperature: 0.6, maxTokens: 8192, timeout: 60000 },
    ],
  },
  {
    id: 'qwen', name: '通义千问', icon: '☁️', color: '#615ced', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', apiType: 'openai',
    description: '阿里云百炼兼容模式',
    models: [
      { id: 'qwen-plus', label: 'Qwen Plus', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
      { id: 'qwen-max', label: 'Qwen Max', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
      { id: 'qwen-turbo', label: 'Qwen Turbo', temperature: 0.7, maxTokens: 4096, timeout: 20000 },
    ],
  },
  {
    id: 'zhipu', name: '智谱 GLM', icon: '智', color: '#2f6bff', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', apiType: 'openai',
    description: '智谱清言开放平台',
    models: [
      { id: 'glm-4-plus', label: 'GLM-4 Plus', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
      { id: 'glm-4-air', label: 'GLM-4 Air', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
      { id: 'glm-4-flash', label: 'GLM-4 Flash', temperature: 0.7, maxTokens: 4096, timeout: 20000 },
    ],
  },
  {
    id: 'moonshot', name: 'Kimi 月之暗面', icon: 'K', color: '#111827', baseUrl: 'https://api.moonshot.cn/v1', apiType: 'openai',
    description: 'Moonshot Kimi 开放平台',
    models: [
      { id: 'moonshot-v1-8k', label: 'Moonshot 8K', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
      { id: 'moonshot-v1-32k', label: 'Moonshot 32K', temperature: 0.7, maxTokens: 4096, timeout: 45000 },
    ],
  },
  {
    id: 'doubao', name: '豆包', icon: '豆', color: '#2563eb', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', apiType: 'openai',
    description: '火山方舟兼容接口（模型 ID 可使用接入点 ID）',
    models: [
      { id: '', label: '填写接入点 ID', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
    ],
  },
  {
    id: 'siliconflow', name: '硅基流动', icon: '硅', color: '#10b981', baseUrl: 'https://api.siliconflow.cn/v1', apiType: 'openai',
    description: 'SiliconFlow OpenAI 兼容接口',
    models: [
      { id: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek V3', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
      { id: 'Qwen/Qwen2.5-72B-Instruct', label: 'Qwen 2.5 72B', temperature: 0.7, maxTokens: 4096, timeout: 30000 },
    ],
  },
  {
    id: 'minimax', name: 'MiniMax', icon: 'M', color: '#f97316', baseUrl: 'https://api.minimax.chat/v1', apiType: 'openai',
    description: 'MiniMax 开放平台',
    models: [
      { id: 'MiniMax-Text-01', label: 'MiniMax Text 01', temperature: 0.7, maxTokens: 4096, timeout: 45000 },
    ],
  },
];

export function findProvider(id: string): ProviderPreset | undefined {
  return PROVIDER_PRESETS.find((item) => item.id === id);
}

export function providerForModel(modelName: string): ProviderPreset | undefined {
  return PROVIDER_PRESETS.find((provider) => provider.models.some((model) => model.id === modelName));
}