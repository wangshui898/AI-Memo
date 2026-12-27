import type { SqliteDriver, TransactionExecutor } from '@/database';
import { saveLocalBackupFile } from '@/native/localBackupBridge';
import type { BackupScope } from '@/utils/backupNaming';
import { CONFIG_SETTING_KEYS, DefaultBackupService } from './backupService';
import { DefaultSettingsService } from './settingsService';
import type { DefaultWebdavService } from './webdavService';

export type BackupMode = 'manual' | 'interval' | 'on_change';
export type BackupInterval = 'hourly' | 'daily' | 'weekly';
export type BackupAutoTrigger = 'interval' | 'change';
export type BackupRunOutcome = 'success' | 'partial' | 'failed';
export type BackupFailureTarget = 'local' | 'webdav' | 'prepare';

export interface BackupFailureDetail {
  target: BackupFailureTarget;
  reason: string;
}

export interface BackupPlan {
  mode: BackupMode;
  interval: BackupInterval;
  targets: {
    local: boolean;
    webdav: boolean;
  };
}

export interface BackupPlans {
  config: BackupPlan;
  data: BackupPlan;
}

export interface BackupScopeRuntime {
  lastAttemptAt: number | null;
  lastSuccessAt: number | null;
  lastTrigger: BackupAutoTrigger | null;
  lastLocalFile: string | null;
  lastRemoteFile: string | null;
  lastError: string | null;
  lastFailures: BackupFailureDetail[];
  lastOutcome: BackupRunOutcome | null;
  lastMode: BackupMode | null;
  lastInterval: BackupInterval | null;
  dirty: boolean;
}

export interface BackupAutomationState {
  config: BackupScopeRuntime;
  data: BackupScopeRuntime;
}

export interface BackupAutomationSnapshot {
  plans: BackupPlans;
  state: BackupAutomationState;
  running: Record<BackupScope, boolean>;
}

export const BACKUP_AUTOMATION_CONFIG_KEY = 'backup.automation.v1';
export const BACKUP_AUTOMATION_STATE_KEY = 'backup.automation.state.v1';
export const BACKUP_INTERVAL_DELAYS: Record<BackupInterval, number> = {
  hourly: 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
};

const CONFIG_CHANGE_EVENT = 'aimemo:config-changed';
const SCHEDULER_POLL_MS = 30_000;
const CHANGE_DEBOUNCE_MS = 2_500;
const DATA_TABLES = new Set(['category', 'memo', 'reminder', 'reminder_fires', 'category_suggestions', 'ai_conversations', 'ai_messages', 'operation_logs', 'quick_notes', 'usage_events', 'assistant_operations']);

function defaultPlan(): BackupPlan {
  return { mode: 'manual', interval: 'daily', targets: { local: true, webdav: false } };
}

function defaultRuntime(): BackupScopeRuntime {
  return {
    lastAttemptAt: null, lastSuccessAt: null, lastTrigger: null, lastLocalFile: null, lastRemoteFile: null,
    lastError: null, lastFailures: [], lastOutcome: null, lastMode: null, lastInterval: null, dirty: false,
  };
}

function defaultState(): BackupAutomationState {
  return { config: defaultRuntime(), data: defaultRuntime() };
}

export function normalizeBackupPlan(input: Partial<BackupPlan> | null | undefined): BackupPlan {
  return {
    mode: input?.mode === 'interval' || input?.mode === 'on_change' ? input.mode : 'manual',
    interval: input?.interval === 'hourly' || input?.interval === 'weekly' ? input.interval : 'daily',
    targets: {
      local: input?.targets?.local !== false,
      webdav: input?.targets?.webdav === true,
    },
  };
}

export function backupIntervalMs(interval: BackupInterval): number {
  return BACKUP_INTERVAL_DELAYS[interval];
}

export function backupFailureTargetLabel(target: BackupFailureTarget): string {
  if (target === 'local') return '本地备份';
  if (target === 'webdav') return 'WebDAV 备份';
  return '准备备份';
}

export function isBackupDue(plan: BackupPlan, runtime: BackupScopeRuntime, now: number): boolean {
  if (plan.mode === 'manual') return false;
  if (!plan.targets.local && !plan.targets.webdav) return false;
  if (plan.mode === 'on_change') return runtime.dirty;
  return runtime.lastAttemptAt === null || now - runtime.lastAttemptAt >= backupIntervalMs(plan.interval);
}

function parsePlans(raw: string | null): BackupPlans {
  try {
    const parsed = JSON.parse(raw || '{}') as Partial<Record<BackupScope, Partial<BackupPlan>>>;
    return { config: normalizeBackupPlan(parsed.config), data: normalizeBackupPlan(parsed.data) };
  } catch {
    return { config: defaultPlan(), data: defaultPlan() };
  }
}

function parseState(raw: string | null): BackupAutomationState {
  const normalized = defaultState();
  try {
    const parsed = JSON.parse(raw || '{}') as Partial<Record<BackupScope, Partial<BackupScopeRuntime>>>;
    for (const scope of ['config', 'data'] as const) {
      const source = parsed[scope];
      if (!source || typeof source !== 'object') continue;
      const failures = Array.isArray(source.lastFailures)
        ? source.lastFailures.filter((item): item is BackupFailureDetail => Boolean(item)
          && (item.target === 'local' || item.target === 'webdav' || item.target === 'prepare')
          && typeof item.reason === 'string' && item.reason.trim().length > 0)
          .map((item) => ({ target: item.target, reason: item.reason.trim() }))
        : [];
      normalized[scope] = {
        lastAttemptAt: typeof source.lastAttemptAt === 'number' ? source.lastAttemptAt : null,
        lastSuccessAt: typeof source.lastSuccessAt === 'number' ? source.lastSuccessAt : null,
        lastTrigger: source.lastTrigger === 'interval' || source.lastTrigger === 'change' ? source.lastTrigger : null,
        lastLocalFile: typeof source.lastLocalFile === 'string' ? source.lastLocalFile : null,
        lastRemoteFile: typeof source.lastRemoteFile === 'string' ? source.lastRemoteFile : null,
        lastError: typeof source.lastError === 'string' ? source.lastError : null,
        lastFailures: failures,
        lastOutcome: source.lastOutcome === 'success' || source.lastOutcome === 'partial' || source.lastOutcome === 'failed' ? source.lastOutcome : null,
        lastMode: source.lastMode === 'manual' || source.lastMode === 'interval' || source.lastMode === 'on_change' ? source.lastMode : null,
        lastInterval: source.lastInterval === 'hourly' || source.lastInterval === 'daily' || source.lastInterval === 'weekly' ? source.lastInterval : null,
        dirty: source.dirty === true,
      };
    }
  } catch { /* damaged state falls back to idle */ }
  return normalized;
}

function isConfigSettingKey(key: string): boolean {
  return key !== BACKUP_AUTOMATION_CONFIG_KEY && CONFIG_SETTING_KEYS.includes(key);
}

/** 给所有 Service 共用同一 SQLite 驱动，按实际写入产生 config/data 改动信号，备份自身状态写入不计入。 */
export class BackupChangeDriver implements SqliteDriver {
  private readonly listeners = new Set<(scope: BackupScope) => void>();

  constructor(private readonly inner: SqliteDriver) {}

  get kind() { return this.inner.kind; }

  onScopeChanged(listener: (scope: BackupScope) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async init() { await this.inner.init(); }
  async query<T>(statement: string, params?: (string | number | null)[]): Promise<T[]> { return this.inner.query<T>(statement, params); }
  async close() { await this.inner.close(); }

  async execute(statement: string, params?: (string | number | null)[]) {
    const result = await this.inner.execute(statement, params);
    if ((result.changes ?? 0) > 0) this.notify(statement, params);
    return result;
  }

  async executeMany(statements: string[]) {
    await this.inner.executeMany(statements);
    for (const statement of statements) this.notify(statement);
  }

  async transaction<T>(operation: (executor: TransactionExecutor) => Promise<T>): Promise<T> {
    return this.inner.transaction((executor) => operation({
      query: <R>(statement: string, params?: (string | number | null)[]) => executor.query<R>(statement, params),
      execute: async (statement: string, params?: (string | number | null)[]) => {
        const result = await executor.execute(statement, params);
        if ((result.changes ?? 0) > 0) this.notify(statement, params);
        return result;
      },
    }));
  }

  private notify(statement: string, params?: (string | number | null)[]) {
    const match = /^\s*(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|UPDATE|DELETE\s+FROM)\s+["`\[]?([a-z_][a-z0-9_]*)/i.exec(statement);
    if (!match?.[1]) return;
    const table = match[1].toLowerCase();
    let scope: BackupScope | null = null;
    if (table === 'app_settings') {
      const key = typeof params?.[0] === 'string' ? params[0] : '';
      if (isConfigSettingKey(key)) scope = 'config';
    } else if (DATA_TABLES.has(table)) scope = 'data';
    if (scope) for (const listener of this.listeners) listener(scope);
  }
}

export interface BackupAutomationOptions {
  saveLocalBackupFile?: typeof saveLocalBackupFile;
  now?: () => number;
}

export class DefaultBackupAutomationService {
  private readonly settings: DefaultSettingsService;
  private readonly saveLocal: typeof saveLocalBackupFile;
  private readonly now: () => number;
  private plans: BackupPlans = { config: defaultPlan(), data: defaultPlan() };
  private state: BackupAutomationState = defaultState();
  private readonly runningScopes = new Set<BackupScope>();
  private readonly listeners = new Set<(snapshot: BackupAutomationSnapshot) => void>();
  private readonly debounceTimers: Partial<Record<BackupScope, ReturnType<typeof setTimeout>>> = {};
  private loaded = false;
  private loading: Promise<void> | null = null;
  private started = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private readonly configEventHandler = () => this.notifyChange('config');
  private readonly visibilityHandler = () => { if (typeof document !== 'undefined' && document.visibilityState === 'visible') void this.tick(); };

  constructor(
    driver: SqliteDriver,
    private readonly backup: DefaultBackupService,
    private readonly webdav: DefaultWebdavService,
    options: BackupAutomationOptions = {},
  ) {
    this.settings = new DefaultSettingsService(driver);
    this.saveLocal = options.saveLocalBackupFile ?? saveLocalBackupFile;
    this.now = options.now ?? (() => Date.now());
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    if (!this.loading) {
      this.loading = Promise.all([
        this.settings.get(BACKUP_AUTOMATION_CONFIG_KEY),
        this.settings.get(BACKUP_AUTOMATION_STATE_KEY),
      ]).then(([plansRaw, stateRaw]) => {
        this.plans = parsePlans(plansRaw);
        this.state = parseState(stateRaw);
        this.loaded = true;
      }).finally(() => { this.loading = null; });
    }
    await this.loading;
  }

  getSnapshot(): BackupAutomationSnapshot {
    return {
      plans: {
        config: { ...this.plans.config, targets: { ...this.plans.config.targets } },
        data: { ...this.plans.data, targets: { ...this.plans.data.targets } },
      },
      state: { config: { ...this.state.config }, data: { ...this.state.data } },
      running: { config: this.runningScopes.has('config'), data: this.runningScopes.has('data') },
    };
  }

  subscribe(listener: (snapshot: BackupAutomationSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) listener(snapshot);
  }

  private persistConfig(): Promise<void> {
    return this.settings.set(BACKUP_AUTOMATION_CONFIG_KEY, JSON.stringify(this.plans));
  }

  private persistState(): Promise<void> {
    return this.settings.set(BACKUP_AUTOMATION_STATE_KEY, JSON.stringify(this.state));
  }

  async setPlan(scope: BackupScope, input: Partial<BackupPlan>): Promise<BackupAutomationSnapshot> {
    await this.ensureLoaded();
    const previous = this.plans[scope];
    const next = normalizeBackupPlan({ ...previous, ...input });
    const modeChanged = previous.mode !== next.mode;
    const tuningChanged = modeChanged || previous.interval !== next.interval;
    this.plans = { ...this.plans, [scope]: next };
    const runtime = { ...this.state[scope] };
    if (next.mode === 'interval' && tuningChanged) runtime.lastAttemptAt = this.now();
    if (next.mode !== 'on_change' || modeChanged) runtime.dirty = false;
    this.state = { ...this.state, [scope]: runtime };
    await Promise.all([this.persistConfig(), this.persistState()]);
    this.emit();
    if (this.started && isBackupDue(next, runtime, this.now())) void this.tick();
    return this.getSnapshot();
  }

  notifyChange(scope: BackupScope): void {
    if (!this.loaded || this.plans[scope].mode !== 'on_change') return;
    if (!this.state[scope].dirty) {
      this.state = { ...this.state, [scope]: { ...this.state[scope], dirty: true } };
      this.emit();
      void this.persistState();
    }
    if (!this.started) return;
    const existing = this.debounceTimers[scope];
    if (existing) clearTimeout(existing);
    this.debounceTimers[scope] = setTimeout(() => {
      delete this.debounceTimers[scope];
      void this.tick();
    }, CHANGE_DEBOUNCE_MS);
  }

  async start(): Promise<void> {
    await this.ensureLoaded();
    if (this.started) return;
    this.started = true;
    if (typeof window !== 'undefined') window.addEventListener(CONFIG_CHANGE_EVENT, this.configEventHandler);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.visibilityHandler);
    this.pollTimer = setInterval(() => { void this.tick(); }, SCHEDULER_POLL_MS);
    await this.tick();
  }

  stop(): void {
    this.started = false;
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    for (const scope of ['config', 'data'] as const) {
      const timer = this.debounceTimers[scope];
      if (timer) clearTimeout(timer);
      delete this.debounceTimers[scope];
    }
    if (typeof window !== 'undefined') window.removeEventListener(CONFIG_CHANGE_EVENT, this.configEventHandler);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.visibilityHandler);
  }

  async handleResume(): Promise<BackupAutomationSnapshot> {
    await this.ensureLoaded();
    await this.tick();
    return this.getSnapshot();
  }

  /** 关闭结果提示但保留定时调度所需的上次尝试时间。 */
  async dismissResult(scope: BackupScope): Promise<BackupAutomationSnapshot> {
    await this.ensureLoaded();
    const lastAttemptAt = this.state[scope].lastAttemptAt;
    this.state = { ...this.state, [scope]: { ...defaultRuntime(), lastAttemptAt } };
    await this.persistState();
    this.emit();
    return this.getSnapshot();
  }

  /** 配置备份恢复后重新读取计划，避免界面或调度继续使用内存里的旧模式。 */
  async reloadFromStorage(): Promise<BackupAutomationSnapshot> {
    this.loaded = false;
    await this.ensureLoaded();
    this.emit();
    return this.getSnapshot();
  }

  async tick(now = this.now()): Promise<BackupAutomationSnapshot> {
    await this.ensureLoaded();
    for (const scope of ['config', 'data'] as const) {
      const plan = this.plans[scope];
      if (this.runningScopes.has(scope) || !isBackupDue(plan, this.state[scope], now)) continue;
      const trigger: BackupAutoTrigger = plan.mode === 'on_change' ? 'change' : 'interval';
      await this.runAutomatic(scope, trigger, now);
    }
    return this.getSnapshot();
  }

  private async runAutomatic(scope: BackupScope, trigger: BackupAutoTrigger, now: number): Promise<void> {
    this.runningScopes.add(scope);
    const plan = { ...this.plans[scope], targets: { ...this.plans[scope].targets } };
    if (trigger === 'change') {
      this.state = { ...this.state, [scope]: { ...this.state[scope], dirty: false } };
      await this.persistState();
    }
    this.emit();
    try {
      const exported = await this.backup.exportScopedBackup(scope);
      const targets = plan.targets;
      let localFile: string | null = null;
      let remoteFile: string | null = null;
      const failures: BackupFailureDetail[] = [];
      if (targets.local) {
        try {
          const directory = await this.backup.getLocalBackupDirectory();
          localFile = (await this.saveLocal(exported.fileName, exported.json, directory)).fileName;
        } catch (cause) {
          failures.push({ target: 'local', reason: cause instanceof Error ? cause.message : '无法写入本地目录，请检查存储权限与剩余空间。' });
        }
      }
      if (targets.webdav) {
        try {
          const config = await this.webdav.getConfig();
          if (!config.baseUrl.trim() || !config.username.trim() || !config.password) throw new Error('WebDAV 尚未配置完整或未连通，请先在备份设置中完成配置并重新检测连接。');
          remoteFile = (await this.webdav.uploadBackup(exported.fileName, exported.json)).fileName;
        } catch (cause) {
          failures.push({ target: 'webdav', reason: cause instanceof Error ? cause.message : '上传失败，请检查 WebDAV 连接、认证与远程目录权限。' });
        }
      }
      const succeeded = Boolean(localFile || remoteFile);
      const outcome: BackupRunOutcome = succeeded ? (failures.length ? 'partial' : 'success') : 'failed';
      this.state = {
        ...this.state,
        [scope]: {
          lastAttemptAt: now, lastSuccessAt: succeeded ? now : this.state[scope].lastSuccessAt, lastTrigger: trigger,
          lastLocalFile: localFile, lastRemoteFile: remoteFile,
          lastError: failures.length ? failures.map((item) => `${backupFailureTargetLabel(item.target)}失败：${item.reason}`).join('；') : null,
          lastFailures: failures, lastOutcome: outcome, lastMode: plan.mode, lastInterval: plan.mode === 'interval' ? plan.interval : null,
          dirty: succeeded ? this.state[scope].dirty : trigger === 'change' ? true : this.state[scope].dirty,
        },
      };
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : '生成备份内容失败。';
      this.state = {
        ...this.state,
        [scope]: {
          ...this.state[scope], lastAttemptAt: now, lastTrigger: trigger,
          lastLocalFile: null, lastRemoteFile: null,
          lastError: `准备备份失败：${reason}`,
          lastFailures: [{ target: 'prepare', reason }], lastOutcome: 'failed',
          lastMode: plan.mode, lastInterval: plan.mode === 'interval' ? plan.interval : null,
          dirty: trigger === 'change' ? true : this.state[scope].dirty,
        },
      };
    } finally {
      this.runningScopes.delete(scope);
      await this.persistState();
      this.emit();
    }
  }
}
