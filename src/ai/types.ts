export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface AssistantMessage extends ChatMessage {
  role: 'assistant';
  toolCalls?: ToolCall[];
}

export interface AssistantTurn {
  content: string;
  toolCalls: ToolCall[];
  finishReason?: string | null;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  riskLevel: 'read' | 'write' | 'dangerous';
  requiresConfirmation: boolean;
}

export type ToolResultStatus = 'ok' | 'error' | 'confirmation_required';

export interface ToolExecutionResult {
  toolCallId: string;
  name: string;
  status: ToolResultStatus;
  content: string;
  confirmationId?: string;
}

export interface AgentRunInput {
  messages: ChatMessage[];
  toolNames?: string[];
  confirmations?: Record<string, boolean>;
  context?: Record<string, string | number | null>;
}

export interface PendingConfirmation {
  id: string;
  toolCall: ToolCall;
  preview: string;
}

export interface AgentRunResult {
  finalText: string;
  toolCalls: ToolCall[];
  pendingConfirmation: PendingConfirmation | null;
  iterations: number;
}

export interface AiClientOptions {
  baseUrl: string;
  apiKey: string;
  modelName: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  allowInsecureBaseUrl?: boolean;
}

export type StreamChatHandler = (event: StreamChatEvent) => void;

export interface AiChatClient {
  readonly maxToolIterations: number;
  chat(messages: ChatMessage[], tools?: ToolDefinition[], options?: Partial<AiClientOptions>, signal?: AbortSignal): Promise<AssistantTurn>;
  stream?(onEvent: StreamChatHandler, messages: ChatMessage[], tools?: ToolDefinition[], options?: Partial<AiClientOptions>, signal?: AbortSignal): Promise<AssistantTurn>;
}

export interface StreamChatEvent {
  type: 'text' | 'tool_call' | 'done' | 'error';
  text?: string;
  toolCall?: ToolCall;
  content?: string;
  toolCalls?: ToolCall[];
  error?: Error;
}

export interface TimeParseInput {
  dateExpr?: string | null;
  timeExpr?: string | null;
  repeatRule?: string | null;
}

export type TimeClarification = 'ambiguous_time' | 'past_time' | null;

export interface TimeParseResult {
  timestamp: number | null;
  timezone: string;
  repeatRule: string | null;
  clarification: TimeClarification;
  display: string | null;
  warning: string | null;
}
