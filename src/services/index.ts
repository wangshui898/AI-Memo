import type { SqliteDriver } from '@/database';
import { DefaultAgentService } from './agentService';
import { DefaultBackupService } from './backupService';
import { DefaultCategoryService } from './categoryService';
import { DefaultClassificationService } from './classificationService';
import { DefaultConversationService } from './conversationService';
import { DefaultMemoService } from './memoService';
import { DefaultModelService } from './modelService';
import { DefaultOperationService } from './operationService';
import { DefaultPromptService } from './promptService';
import { DefaultQuickNoteService } from './quickNoteService';
import { DefaultReminderService } from './reminderService';
import { DefaultSettingsService } from './settingsService';
import { DefaultWebdavService } from './webdavService';
import type { CategoryService, MemoService } from './contracts';

export interface ServiceRegistry {
  memo: MemoService;
  category: CategoryService;
  reminder: DefaultReminderService;
  settings: DefaultSettingsService;
  operations: DefaultOperationService;
  classification: DefaultClassificationService;
  backup: DefaultBackupService;
  webdav: DefaultWebdavService;
  models: DefaultModelService;
  agents: DefaultAgentService;
  prompts: DefaultPromptService;
  conversations: DefaultConversationService;
  quickNotes: DefaultQuickNoteService;
}

export function createServices(driver: SqliteDriver): ServiceRegistry {
  const operations = new DefaultOperationService(driver);
  return {
    memo: new DefaultMemoService(driver, operations),
    category: new DefaultCategoryService(driver),
    reminder: new DefaultReminderService(driver),
    settings: new DefaultSettingsService(driver),
    operations,
    classification: new DefaultClassificationService(driver),
    backup: new DefaultBackupService(driver),
    webdav: new DefaultWebdavService(driver),
    models: new DefaultModelService(driver),
    agents: new DefaultAgentService(driver),
    prompts: new DefaultPromptService(driver),
    conversations: new DefaultConversationService(driver),
    quickNotes: new DefaultQuickNoteService(driver),
  };
}

export { DefaultAgentService, type AgentInput } from './agentService';
export { DefaultBackupService, type BackupDocument } from './backupService';
export { DefaultCategoryService } from './categoryService';
export { DefaultClassificationService, type ClassificationInput } from './classificationService';
export { DefaultConversationService, type NewConversationInput } from './conversationService';
export { DefaultMemoService } from './memoService';
export { DefaultModelService, type ConnectionTestResult, type ModelInput } from './modelService';
export { DefaultOperationService, type OperationRecordInput, type OperationSnapshot } from './operationService';
export { DefaultPromptService } from './promptService';
export { DefaultQuickNoteService, type QuickNote } from './quickNoteService';
export { DefaultReminderService, type ReminderListItem } from './reminderService';
export { DefaultSettingsService } from './settingsService';
export { DefaultWebdavService, type WebdavConfig } from './webdavService';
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