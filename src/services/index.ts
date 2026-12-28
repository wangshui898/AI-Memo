import type { SqliteDriver } from '@/database';
import { DefaultAgentService } from './agentService';
import { DefaultAlarmSettingsService } from './alarmSettingsService';
import { DefaultBackupService } from './backupService';
import {
  BackupChangeDriver,
  DefaultBackupAutomationService,
  type BackupAutomationOptions,
} from './backupAutomationService';
import { DefaultCategoryService } from './categoryService';
import { DefaultClassificationService } from './classificationService';
import { DefaultConversationService } from './conversationService';
import { DefaultMemoService } from './memoService';
import { MemoVoiceExtractionService } from './memoVoiceService';
import { DefaultModelService } from './modelService';
import { DefaultOperationService } from './operationService';
import { DefaultPromptService } from './promptService';
import { DefaultPromptRemoteService } from './promptRemoteService';
import { DefaultInitializationService } from './initializationService';
import { DefaultQuickNoteService } from './quickNoteService';
import { DefaultReminderService } from './reminderService';
import { DefaultSettingsService } from './settingsService';
import { SpeechInputService } from './speechInputService';
import { DefaultStatisticsService } from './statisticsService';
import { DefaultWebdavService } from './webdavService';
import { AssistantOperationService } from './assistantOperationService';
import { DefaultUpdateService } from './updateService';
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
  backupAutomation: DefaultBackupAutomationService;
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
  initialization: DefaultInitializationService;
  updates: DefaultUpdateService;
}

export interface CreateServicesOptions extends BackupAutomationOptions {
  /** 正式运行时启用 SQLite 写入到自动备份的改动通知；测试默认关闭以免后台调度干扰。 */
  trackBackupChanges?: boolean;
}

export function createServices(driver: SqliteDriver, options: CreateServicesOptions = {}): ServiceRegistry {
  const changeDriver = options.trackBackupChanges ? new BackupChangeDriver(driver) : null;
  const serviceDriver = changeDriver ?? driver;
  const operations = new DefaultOperationService(serviceDriver);
  const memo = new DefaultMemoService(serviceDriver, operations);
  const quickNotes = new DefaultQuickNoteService(serviceDriver);
  const alarmSettings = new DefaultAlarmSettingsService(serviceDriver);
  const reminder = new DefaultReminderService(serviceDriver, alarmSettings);
  const classification = new DefaultClassificationService(serviceDriver);
  const backup = new DefaultBackupService(serviceDriver);
  const webdav = new DefaultWebdavService(serviceDriver);
  const backupAutomation = new DefaultBackupAutomationService(serviceDriver, backup, webdav, options);
  const registry: ServiceRegistry = {
    memo,
    category: new DefaultCategoryService(serviceDriver),
    reminder,
    settings: new DefaultSettingsService(serviceDriver),
    alarmSettings,
    operations,
    classification,
    backup,
    backupAutomation,
    webdav,
    statistics: new DefaultStatisticsService(serviceDriver),
    models: new DefaultModelService(serviceDriver),
    agents: new DefaultAgentService(serviceDriver),
    prompts: new DefaultPromptService(serviceDriver),
    promptRemote: new DefaultPromptRemoteService(serviceDriver),
    conversations: new DefaultConversationService(serviceDriver),
    quickNotes,
    memoVoice: new MemoVoiceExtractionService(serviceDriver),
    speechInput: new SpeechInputService(serviceDriver),
    assistantOperations: new AssistantOperationService(serviceDriver, memo, quickNotes, reminder, classification, alarmSettings),
    // 初始化是显式的破坏性操作，不触发自动备份的改动去抖。
    initialization: new DefaultInitializationService(driver),
    updates: new DefaultUpdateService(serviceDriver),
  };
  changeDriver?.onScopeChanged((scope) => backupAutomation.notifyChange(scope));
  return registry;
}

export { DefaultAgentService, type AgentInput } from './agentService';
export { DefaultAlarmSettingsService, DEFAULT_ALARM_SETTINGS, type AlarmSettings, type AlarmNotificationMode, type AlarmRingMode, type AlarmFollowUpMinutes } from './alarmSettingsService';
export {
  DefaultBackupService,
  CONFIG_SETTING_KEYS,
  DATA_TABLES,
  DEFAULT_LOCAL_BACKUP_DIRECTORY,
  normalizeLocalBackupDirectory,
  type BackupDocument,
  type ConfigBackupDocument,
  type DataBackupDocument,
  type ScopedBackupExport,
  type ScopedBackupImport,
} from './backupService';
export { DefaultInitializationService } from './initializationService';
export {
  DefaultUpdateService,
  UPDATE_ACCELERATOR_SETTING_KEY,
  UPDATE_STATE_SETTING_KEY,
  UPDATE_MAJOR_SNOOZE_SETTING_KEY,
  UPDATE_MAJOR_SNOOZE_DAYS,
  DEFAULT_UPDATE_ACCELERATOR,
  UPDATE_OFFICIAL_MANIFEST_URL,
  UPDATE_REPOSITORY,
  acceleratedUpdateUrl,
  normalizeUpdateAccelerator,
  parseUpdateManifest,
  updateAssetUrl,
  type UpdateCheckResult,
  type UpdateDownloadResult,
  type UpdateManifest,
} from './updateService';
export {
  DefaultBackupAutomationService,
  BackupChangeDriver,
  BACKUP_AUTOMATION_CONFIG_KEY,
  BACKUP_AUTOMATION_STATE_KEY,
  BACKUP_INTERVAL_DELAYS,
  normalizeBackupPlan,
  backupIntervalMs,
  backupFailureTargetLabel,
  isBackupDue,
  type BackupPlan,
  type BackupPlans,
  type BackupMode,
  type BackupInterval,
  type BackupAutoTrigger,
  type BackupRunOutcome,
  type BackupFailureTarget,
  type BackupFailureDetail,
  type BackupScopeRuntime,
  type BackupAutomationState,
  type BackupAutomationSnapshot,
  type BackupAutomationOptions,
} from './backupAutomationService';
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
export { DefaultReminderService, type ReminderFireItem, type ReminderListItem, type ReminderReconcileOptions } from './reminderService';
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
