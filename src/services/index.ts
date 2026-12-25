import type { SqliteDriver } from '@/database';
import { DefaultAgentService } from './agentService';
import { DefaultCategoryService } from './categoryService';
import { DefaultConversationService } from './conversationService';
import { DefaultMemoService } from './memoService';
import { DefaultModelService } from './modelService';
import { DefaultPromptService } from './promptService';
import type { CategoryService, MemoService, ReminderService } from './contracts';

export interface ServiceRegistry {
  memo: MemoService;
  category: CategoryService;
  reminder: ReminderService;
  models: DefaultModelService;
  agents: DefaultAgentService;
  prompts: DefaultPromptService;
  conversations: DefaultConversationService;
}

export function createServices(driver: SqliteDriver): ServiceRegistry {
  return {
    memo: new DefaultMemoService(driver),
    category: new DefaultCategoryService(driver),
    reminder: {
      schedule: async () => null,
      cancelByMemoId: async () => false,
    },
    models: new DefaultModelService(driver),
    agents: new DefaultAgentService(driver),
    prompts: new DefaultPromptService(driver),
    conversations: new DefaultConversationService(driver),
  };
}

export { DefaultAgentService, type AgentInput } from './agentService';
export { DefaultCategoryService } from './categoryService';
export { DefaultConversationService, type NewConversationInput } from './conversationService';
export { DefaultMemoService } from './memoService';
export { DefaultModelService, type ConnectionTestResult, type ModelInput } from './modelService';
export { DefaultPromptService } from './promptService';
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