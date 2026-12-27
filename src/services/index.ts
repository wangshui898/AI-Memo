import type { SqliteDriver } from '@/database';
import { DefaultAgentService } from './agentService';
import { DefaultAlarmSettingsService } from './alarmSettingsService';
import { DefaultBackupService } from './backupService';
import { DefaultCategoryService } from './categoryService';
import { DefaultClassificationService } from './classificationService';
import { DefaultConversationService } from './conversationService';
import { DefaultMemoService } from './memoService';
import { MemoVoiceExtractionService } from './memoVoiceService';
import { DefaultModelService } from './modelService';
import { DefaultOperationService } from './operationService';
import { DefaultPromptService } from './promptService';
import { DefaultPromptRemoteService } from './promptRemoteService';
import { DefaultQuickNoteService } from './quickNoteService';
import { DefaultReminderService } from './reminderService';
import { DefaultSettingsService } from './settingsService';
import { SpeechInputService } from './speechInputService';
import { DefaultStatisticsService } from './statisticsService';
import { DefaultWebdavService } from './webdavService';
import { AssistantOperationService } from './assistantOperationService';
import type { CategoryService, MemoService } from './contracts';

export interface ServiceRegistry {
  memo: MemoService;
  category: CategoryService;
  reminder: DefaultReminderService;
  settings: DefaultSettingsService;
  alarmSettings: DefaultAlarmSettingsService;
  operations: DefaultOperationService;
  classification: DefaultClassificationService;
  backup: DefaultBackupService;
  webdav: DefaultWebdavService;
  statistics: DefaultStatisticsService;
  models: DefaultModelService;
  agents: DefaultAgentService;
  prompts: DefaultPromptService;
  promptRemote: DefaultPromptRemoteService;
  conversations: DefaultConversationService;
  quickNotes: DefaultQuickNoteService;
  memoVoice: MemoVoiceExtractionService;
  speechInput: SpeechInputService;
  assistantOperations: AssistantOperationService;
}

export function createServices(driver: SqliteDriver): ServiceRegistry {
  const operations = new DefaultOperationService(driver);
  const memo = new DefaultMemoService(driver, operations);
  const quickNotes = new DefaultQuickNoteService(driver);
  const alarmSettings = new DefaultAlarmSettingsService(driver);
  const reminder = new DefaultReminderService(driver, alarmSettings);
  const classification = new DefaultClassificationService(driver);
  return {
    memo,
    category: new DefaultCategoryService(driver),
    reminder,
    settings: new DefaultSettingsService(driver),
    alarmSettings,
    operations,
    classification,
    backup: new DefaultBackupService(driver),
    webdav: new DefaultWebdavService(driver),
    statistics: new DefaultStatisticsService(driver),
    models: new DefaultModelService(driver),
    agents: new DefaultAgentService(driver),
    prompts: new DefaultPromptService(driver),
    promptRemote: new DefaultPromptRemoteService(driver),
    conversations: new DefaultConversationService(driver),
    quickNotes,
    memoVoice: new MemoVoiceExtractionService(driver),
    speechInput: new SpeechInputService(driver),
    assistantOperations: new AssistantOperationService(driver, memo, quickNotes, reminder, classification, alarmSettings),
  };
}

export { DefaultAgentService, type AgentInput } from './agentService';
export { DefaultAlarmSettingsService, DEFAULT_ALARM_SETTINGS, type AlarmSettings, type AlarmNotificationMode, type AlarmRingMode, type AlarmFollowUpMinutes } from './alarmSettingsService';
export {
  DefaultBackupService,
  CONFIG_SETTING_KEYS,
  DEFAULT_LOCAL_BACKUP_DIRECTORY,
  normalizeLocalBackupDirectory,
  type BackupDocument,
  type ConfigBackupDocument,
  type DataBackupDocument,
  type ScopedBackupExport,
  type ScopedBackupImport,
} from './backupService';
export { DefaultCategoryService } from './categoryService';
export { DefaultClassificationService, type ClassificationInput } from './classificationService';
export { DefaultConversationService, type NewConversationInput } from './conversationService';
export { DefaultMemoService } from './memoService';
export { MemoVoiceExtractionService, type VoiceMemoDraft } from './memoVoiceService';
export { DefaultModelService, type ConnectionTestResult, type ModelInput } from './modelService';
export { DefaultOperationService, type OperationRecordInput, type OperationSnapshot } from './operationService';
export { DefaultPromptService, type EffectivePrompt } from './promptService';
export {
  DefaultPromptRemoteService,
  MAX_REMOTE_PROMPT_LENGTH,
  parseRemotePromptPayload,
  resolveRemotePromptRequestUrl,
  validateRemotePromptConfig,
  type RemotePromptCache,
  type RemotePromptConfig,
  type RemotePromptStatus,
  type RemotePromptSyncResult,
} from './promptRemoteService';
export { DefaultQuickNoteService, type QuickNote } from './quickNoteService';
export { DefaultReminderService, type ReminderFireItem, type ReminderListItem } from './reminderService';
export { DefaultSettingsService } from './settingsService';
export {
  SpeechInputService,
  DEFAULT_SPEECH_SETTINGS,
  SPEECH_SETTINGS_KEY,
  parseSpeechSettings,
  type AudioRecordingInput,
  type SpeechAvailability,
  type SpeechLanguage,
  type SpeechMaxDuration,
  type SpeechSettings,
} from './speechInputService';
export { DefaultStatisticsService, type StatisticsReport, type UsageCount } from './statisticsService';
export { DefaultWebdavService, parseWebDavFileNames, type WebdavBackupFile, type WebdavConfig } from './webdavService';
export { ChatService, type ChatReply, type SendMessageInput } from './chatService';
export { AssistantOperationService, type AssistantOperation, type AssistantOperationResult, type OperationCandidate } from './assistantOperationService';
export type {
  CategoryDeleteOptions,
  CategoryService,
  CreateCategoryInput,
  CreateMemoInput,
  MemoListOptions,
  MemoSmartView,
  MemoListItem,
  MemoService,
  MemoStats,
  ReminderService,
  UpdateCategoryInput,
  UpdateMemoInput,
} from './contracts';
