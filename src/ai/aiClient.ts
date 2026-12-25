import type { AiChatClient, AiClientOptions, AssistantMessage, AssistantTurn, ChatMessage, StreamChatHandler, ToolCall, ToolDefinition } from './types';

export class AiRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly detail?: string,
  ) {
    super(message);
    this.name = 'AiRequestError';
  }
}

export function repairJson(raw: string): unknown {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!text) {
    throw new Error('响应为空，无法解析 JSON。');
  }
  const objectStart = text.indexOf('{');
  const arrayStart = text.indexOf('[');
  let start = objectStart;
  if (start < 0 || (arrayStart >= 0 && arrayStart < start)) {
    start = arrayStart;
  }
  const container = text[start] === '{' ? '{' : '[';
  const closer = container === '{' ? '}' : ']';
  const end = text.lastIndexOf(closer);
  if (start < 0 || end <= start) {
    throw new Error('响应中未找到 JSON 对象。');
  }
  const candidate = text
    .slice(start, end + 1)
    .replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(candidate);
}

export function normalizeBaseUrl(raw: string, allowInsecure = false): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!allowInsecure && !withScheme.startsWith('https://')) {
    throw new AiRequestError('模型 Base URL 必须使用 HTTPS。');
  }
  return withScheme;
}

export class OpenAiCompatibleClient implements AiChatClient {
  readonly maxToolIterations: number;

  constructor(
    private readonly options: AiClientOptions,
    maxToolIterations = 5,
  ) {
    this.maxToolIterations = Math.max(1, Math.min(20, maxToolIterations));
    this.options.baseUrl = normalizeBaseUrl(options.baseUrl, options.allowInsecureBaseUrl);
  }

  async stream(
    onEvent: StreamChatHandler,
    messages: ChatMessage[],
    tools: ToolDefinition[] = [],
    overrides: Partial<AiClientOptions> = {},
    signal?: AbortSignal,
  ): Promise<AssistantTurn> {
    try {
      return await this.streamChat(messages, tools, overrides, onEvent, signal);
    } catch (error) {
      if (error instanceof AiRequestError && error.message.includes('流式')) {
        return this.completeChat(messages, tools, overrides, signal);
      }
      throw error;
    }
  }

  async chat(
    messages: ChatMessage[],
    tools: ToolDefinition[] = [],
    overrides: Partial<AiClientOptions> = {},
  ): Promise<AssistantTurn> {
    try {
      return await this.streamChat(messages, tools, overrides);
    } catch (error) {
      if (error instanceof AiRequestError && error.message.includes('流式')) {
        return this.completeChat(messages, tools, overrides);
      }
      throw error;
    }
  }

  private requestBody(messages: ChatMessage[], tools: ToolDefinition[], overrides: Partial<AiClientOptions>): Record<string, unknown> {
    const options = { ...this.options, ...overrides };
    const body: Record<string, unknown> = {
      model: options.modelName,
      messages,
      temperature: options.temperature ?? 0.7,
    };
    if (options.maxTokens && options.maxTokens > 0) {
      body.max_tokens = options.maxTokens;
    }
    if (tools.length > 0) {
      body.tools = tools.map((tool) => ({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        },
      }));
    }
    return body;
  }

  private endpoint(): string {
    const base = this.options.baseUrl;
    if (/\/v1$/i.test(base)) {
      return `${base}/chat/completions`;
    }
    return `${base}/v1/chat/completions`;
  }

  private async completeChat(messages: ChatMessage[], tools: ToolDefinition[], overrides: Partial<AiClientOptions>, signal?: AbortSignal): Promise<AssistantTurn> {
    const timeout = overrides.timeoutMs ?? this.options.timeoutMs ?? 30_000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const abortFromCaller = () => controller.abort();
    signal?.addEventListener('abort', abortFromCaller);
    try {
      const response = await fetch(this.endpoint(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.options.apiKey}`,
        },
        body: JSON.stringify({ ...this.requestBody(messages, tools, overrides), stream: false }),
        signal: controller.signal,
      });
      const text = await response.text();
      if (!response.ok) {
        throw new AiRequestError('模型请求失败。', response.status, text.slice(0, 500));
      }
      const data = repairJson(text) as { choices?: Array<{ message?: AssistantMessage }> };
      const message = data.choices?.[0]?.message;
      return {
        content: message?.content ?? '',
        toolCalls: message?.toolCalls ?? [],
        finishReason: (data.choices?.[0] as { finish_reason?: string } | undefined)?.finish_reason ?? null,
      };
    } catch (error) {
      if (error instanceof AiRequestError) {
        throw error;
      }
      throw new AiRequestError(error instanceof Error ? error.message : '非流式请求失败。');
    } finally {
      signal?.removeEventListener('abort', abortFromCaller);
      clearTimeout(timer);
    }
  }

  private async streamChat(
    messages: ChatMessage[],
    tools: ToolDefinition[],
    overrides: Partial<AiClientOptions>,
    onEvent?: StreamChatHandler,
    signal?: AbortSignal,
  ): Promise<AssistantTurn> {
    const timeout = overrides.timeoutMs ?? this.options.timeoutMs ?? 30_000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const abortFromCaller = () => controller.abort();
    signal?.addEventListener('abort', abortFromCaller);
    try {
      const response = await fetch(this.endpoint(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.options.apiKey}`,
        },
        body: JSON.stringify({ ...this.requestBody(messages, tools, overrides), stream: true }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new AiRequestError('模型流式请求失败。', response.status, detail.slice(0, 500));
      }
      if (!response.body) {
        throw new AiRequestError('模型流式响应不可用。');
      }
      let content = '';
      const toolCalls = new Map<number, ToolCall>();
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let finishReason: string | null = null;
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? '';
        for (const frame of frames) {
          for (const line of frame.split(/\r?\n/)) {
            if (!line.startsWith('data:')) {
              continue;
            }
            const payload = line.slice(5).trim();
            if (payload === '[DONE]') {
              break;
            }
            if (!payload) {
              continue;
            }
            const event = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string; tool_calls?: Array<{ index?: number; id?: string; function?: { name?: string; arguments?: string } }> }; finish_reason?: string | null }>;
            };
            const delta = event.choices?.[0]?.delta;
            if (delta?.content) {
              content += delta.content;
              onEvent?.({ type: 'text', text: delta.content });
            }
            if (delta?.tool_calls) {
              for (const chunk of delta.tool_calls) {
                const index = chunk.index ?? 0;
                const existing = toolCalls.get(index) ?? { id: chunk.id ?? `call_${index}`, name: '', arguments: '' };
                if (chunk.id) {
                  existing.id = chunk.id;
                }
                if (chunk.function?.name) {
                  existing.name += chunk.function.name;
                }
                if (chunk.function?.arguments) {
                  existing.arguments += chunk.function.arguments;
                }
                toolCalls.set(index, existing);
              }
            }
            finishReason = event.choices?.[0]?.finish_reason ?? finishReason;
          }
        }
      }
      if (!content && toolCalls.size === 0) {
        throw new AiRequestError('流式响应没有产生内容。');
      }
      const result = {
        content,
        toolCalls: [...toolCalls.values()].filter((call) => call.name),
        finishReason,
      };
      onEvent?.({ type: 'done', content: result.content, toolCalls: result.toolCalls });
      return result;
    } catch (error) {
      const wrapped = error instanceof AiRequestError ? error : new AiRequestError(error instanceof Error ? error.message : '流式请求失败。');
      onEvent?.({ type: 'error', error: wrapped });
      throw wrapped;
    } finally {
      signal?.removeEventListener('abort', abortFromCaller);
      clearTimeout(timer);
    }
  }
}