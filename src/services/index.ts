import type { SqliteDriver } from '@/database';
import { DefaultAgentService } from './agentService';
import { DefaultCategoryService } from './categoryService';
import { DefaultClassificationService } from './classificationService';
import { DefaultConversationService } from './conversationService';
import { DefaultMemoService } from './memoService';
import { DefaultModelService } from './modelService';
import { DefaultOperationService } from './operationService';
import { DefaultPromptService } from './promptService';
import { DefaultSettingsService } from './settingsService';
import type { CategoryService, MemoService, ReminderService } from './contracts';

export interface ServiceRegistry {
  memo: MemoService;
  category: CategoryService;
  reminder: ReminderService;
  settings: DefaultSettingsService;
  operations: DefaultOperationService;
  classification: DefaultClassificationService;
  models: DefaultModelService;
  agents: DefaultAgentService;
  prompts: DefaultPromptService;
  conversations: DefaultConversationService;
}

export function createServices(driver: SqliteDriver): ServiceRegistry {
  const operations = new DefaultOperationService(driver);
  return {
    memo: new DefaultMemoService(driver, operations),
    category: new DefaultCategoryService(driver),
    reminder: {
      schedule: async () => null,
      cancelByMemoId: async () => false,
    },
    settings: new DefaultSettingsService(driver),
    operations,
    classification: new DefaultClassificationService(driver),
    models: new DefaultModelService(driver),
    agents: new DefaultAgentService(driver),
    prompts: new DefaultPromptService(driver),
    conversations: new DefaultConversationService(driver),
  };
}

export { DefaultAgentService, type AgentInput } from './agentService';
export { DefaultCategoryService } from './categoryService';
export { DefaultClassificationService, type ClassificationInput } from './classificationService';
export { DefaultConversationService, type NewConversationInput } from './conversationService';
export { DefaultMemoService } from './memoService';
export { DefaultModelService, type ConnectionTestResult, type ModelInput } from './modelService';
export { DefaultOperationService, type OperationRecordInput, type OperationSnapshot } from './operationService';
export { DefaultPromptService } from './promptService';
export { DefaultSettingsService } from './settingsService';
export { ChatService, type ChatReply, type SendMessageInput } from './chatService';
export type {
  CategoryDeleteOptions,
  CategoryService,
  CreateCategoryInput,
  CreateMemoInput,
  MemoListOptions,
  MemoListItem,
  MemoService,
  MemoStats,
  ReminderService,
  UpdateCategoryInput,
  UpdateMemoInput,
} from './contracts';