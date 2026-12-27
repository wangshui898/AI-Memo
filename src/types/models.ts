export type MemoPriority = 'normal' | 'important' | 'urgent';
export type MemoStatus = 'active' | 'completed';
export type MemoSource = 'manual' | 'ai';

export interface Memo {
  id: string;
  title: string;
  content: string;
  remarks: string;
  categoryId: string | null;
  scheduledAt: number | null;
  timezone: string | null;
  remindBeforeMinutes: number;
  remindAfterMinutes: number;
  priority: MemoPriority;
  status: MemoStatus;
  source: MemoSource;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
  pinnedAt: number | null;
  deletedAt: number | null;
  assistantOperationId: string | null;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  keywords: string;
  sortOrder: number;
  enabled: number;
  createdAt: number;
}

export type ReminderStatus = 'scheduled' | 'triggered' | 'cancelled' | 'completed' | 'failed';

export interface Reminder {
  id: string;
  memoId: string;
  remindAt: number;
  timezone: string;
  repeatRule: string | null;
  ringCount: 1 | 3 | null;
  notificationId: number | null;
  status: ReminderStatus;
  createdAt: number;
  updatedAt: number;
}

export type CategorySuggestionStatus = 'pending' | 'accepted' | 'rejected' | 'expired';

export interface CategorySuggestion {
  id: string;
  memoId: string;
  suggestedCategoryId: string | null;
  confidence: number;
  status: CategorySuggestionStatus;
  createdAt: number;
  expiresAt: number;
  handledAt: number | null;
}

export type ModelPurpose = 'chat' | 'speech';

export interface AiModel {
  id: string;
  name: string;
  purpose: ModelPurpose;
  baseUrl: string;
  modelName: string;
  apiType: string;
  temperature: number | null;
  maxTokens: number | null;
  timeout: number | null;
  extraParams: string | null;
  isEnabled: number;
  isDefault: number;
  createdAt: number;
  updatedAt: number;
}

export interface AiAgent {
  id: string;
  name: string;
  description: string;
  icon: string;
  modelId: string | null;
  toolPermissions: string;
  temperature: number | null;
  maxTokens: number | null;
  timeout: number | null;
  isBuiltin: number;
  isEnabled: number;
  isDefault: number;
  autoRouteEnabled: number;
  sortOrder: number;
  isDeleted: number;
  createdAt: number;
  updatedAt: number;
}

export interface AiPrompt {
  id: string;
  agentId: string;
  defaultPrompt: string;
  customPrompt: string | null;
  activeVersionId: string | null;
  isCustomized: number;
  createdAt: number;
  updatedAt: number;
}

export type PromptVersionSource = 'default' | 'user_edit' | 'import' | 'restore';

export interface AiPromptVersion {
  id: string;
  promptId: string;
  version: number;
  content: string;
  source: PromptVersionSource;
  isArchived: number;
  remark: string | null;
  createdAt: number;
}

export interface AiConversation {
  id: string;
  title: string;
  agentId: string;
  agentNameSnapshot: string;
  modelId: string | null;
  modelNameSnapshot: string | null;
  promptVersionId: string | null;
  promptVersionSnapshot: string | null;
  createdAt: number;
}

export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface AiMessage {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  toolCalls: string | null;
  metadata: string | null;
  createdAt: number;
}

export interface OperationLog {
  id: string;
  batchId: string;
  actionType: string;
  targetId: string | null;
  beforeData: string | null;
  afterData: string | null;
  canUndo: number;
  isUndone: number;
  createdAt: number;
  undoneAt: number | null;
}

export interface AppSetting {
  key: string;
  value: string;
  updatedAt: number;
}
