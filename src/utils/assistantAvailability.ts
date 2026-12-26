export interface AssistantModelAvailabilityInput {
  enabledModelCount: number;
  selectedModelName: string | null;
  selectedModelHasKey: boolean;
}

const MANUAL_FALLBACK = '你仍可以手动添加备忘录。';

/** 配置层面的阻断原因；返回 null 表示可以尝试调用模型。 */
export function assistantModelWarning(input: AssistantModelAvailabilityInput): string | null {
  if (input.enabledModelCount <= 0) {
    return `模型未配置，AI 对话暂不可用。${MANUAL_FALLBACK}`;
  }
  if (!input.selectedModelName) {
    return `当前模型不可用，AI 对话暂不可用。${MANUAL_FALLBACK}`;
  }
  if (!input.selectedModelHasKey) {
    return `模型「${input.selectedModelName}」未配置 API Key，AI 对话暂不可用。${MANUAL_FALLBACK}`;
  }
  return null;
}

/** 请求时模型/网络失败同样给出替代路径，普通的本地保存错误不套用此提示。 */
export function modelRuntimeWarning(message?: string | null): string | null {
  const clean = message?.trim();
  if (!clean) return null;
  if (!/(模型|智能体|API Key|接口|连接|响应|网络|密钥|请求失败|服务)/i.test(clean)) return null;
  const body = clean.replace(/[。.!！]+$/u, '');
  return `${body}。AI 功能暂不可用，${MANUAL_FALLBACK}`;
}
