import { defineStore } from 'pinia';
import type { UpdateDownloadProgress } from '@/native/appUpdaterBridge';
import { getServiceRegistry } from '@/services/runtime';
import { UPDATE_MAJOR_SNOOZE_DAYS, UPDATE_MAJOR_SNOOZE_SETTING_KEY, UPDATE_STATE_SETTING_KEY, type UpdateCheckResult } from '@/services';

export type UpdatePhase = 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'installing' | 'permission' | 'installer' | 'error';

interface PersistedUpdateState {
  phase: UpdatePhase;
  checkResult: UpdateCheckResult | null;
  error: string;
  progress: UpdateDownloadProgress;
  downloadedPath: string;
  updatedAt: number;
}

const VALID_PHASES: UpdatePhase[] = ['idle', 'checking', 'latest', 'available', 'downloading', 'ready', 'installing', 'permission', 'installer', 'error'];
const MAJOR_UPDATE_CHECK_THROTTLE_MS = 5 * 60_000;

function validPersisted(raw: string | null): Partial<PersistedUpdateState> {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as Partial<PersistedUpdateState>;
    return value && typeof value === 'object' ? value : {};
  } catch { return {}; }
}

export const useUpdateStore = defineStore('update', {
  state: () => ({
    phase: 'idle' as UpdatePhase,
    checkResult: null as UpdateCheckResult | null,
    error: '',
    progress: { downloaded: 0, total: 0, percent: 0 } as UpdateDownloadProgress,
    downloadedPath: '',
    hydrated: false,
    dialogOpen: false,
    dialogKind: 'manual' as 'manual' | 'major',
    lastMajorCheckAt: 0,
    majorCheckInFlight: false,
  }),
  actions: {
    snapshot(): PersistedUpdateState {
      return {
        phase: this.phase,
        checkResult: this.checkResult,
        error: this.error,
        progress: { ...this.progress },
        downloadedPath: this.downloadedPath,
        updatedAt: Date.now(),
      };
    },
    async persist(): Promise<void> {
      try { await getServiceRegistry().settings.set(UPDATE_STATE_SETTING_KEY, JSON.stringify(this.snapshot())); }
      catch { /* 更新进度显示失败不阻断后台任务 */ }
    },
    async hydrate(): Promise<void> {
      if (this.hydrated) return;
      const saved = validPersisted(await getServiceRegistry().settings.get(UPDATE_STATE_SETTING_KEY).catch(() => null));
      const phase = VALID_PHASES.includes(saved.phase as UpdatePhase) ? saved.phase as UpdatePhase : 'idle';
      const restoredResult = saved.checkResult && typeof saved.checkResult === 'object' ? saved.checkResult : null;
      this.checkResult = restoredResult?.manifest
        ? { ...restoredResult, manifest: { ...restoredResult.manifest, majorUpdate: restoredResult.manifest.majorUpdate === true } }
        : null;
      this.error = typeof saved.error === 'string' ? saved.error : '';
      this.progress = saved.progress && typeof saved.progress === 'object'
        ? { downloaded: Number(saved.progress.downloaded) || 0, total: Number(saved.progress.total) || 0, percent: Math.max(0, Math.min(100, Number(saved.progress.percent) || 0)) }
        : { downloaded: 0, total: 0, percent: 0 };
      this.downloadedPath = typeof saved.downloadedPath === 'string' ? saved.downloadedPath : '';
      this.phase = phase;
      if (phase === 'checking') {
        this.phase = 'error';
        this.error = '上次检查更新未完成，请重新检查。';
        await this.persist();
      } else if (['downloading', 'ready', 'installing'].includes(phase)) {
        this.phase = this.checkResult?.available ? 'available' : 'idle';
        this.error = '上次下载或安装流程已中断，请重新开始。';
        this.progress = { downloaded: 0, total: this.checkResult?.manifest.size ?? 0, percent: 0 };
        this.downloadedPath = '';
        await this.persist();
      }
      this.hydrated = true;
    },
    /** 已成功覆盖安装后清掉旧版留下的待更新提示，避免新版本仍显示“发现新版本”。 */
    async reconcileInstalled(installed: UpdateCheckResult['current']): Promise<boolean> {
      const manifest = this.checkResult?.manifest;
      if (!manifest || !this.checkResult?.available || installed.versionCode < manifest.versionCode) return false;
      this.phase = 'idle';
      this.checkResult = null;
      this.error = '';
      this.dialogOpen = false;
      this.progress = { downloaded: 0, total: 0, percent: 0 };
      this.downloadedPath = '';
      await this.persist();
      return true;
    },
    async checkForUpdate(current: UpdateCheckResult['current']): Promise<void> {
      if (['checking', 'downloading', 'ready', 'installing'].includes(this.phase)) return;
      this.dialogOpen = false;
      this.dialogKind = 'manual';
      this.phase = 'checking';
      this.checkResult = null;
      this.error = '';
      this.progress = { downloaded: 0, total: 0, percent: 0 };
      this.downloadedPath = '';
      await this.persist();
      try {
        const result = await getServiceRegistry().updates.checkForUpdate(current);
        this.checkResult = result;
        this.phase = result.available ? 'available' : 'latest';
        if (result.available) this.openUpdateDialog('manual');
      } catch (cause) {
        this.phase = 'error';
        this.error = cause instanceof Error ? cause.message : '检查更新失败。';
      }
      await this.persist();
    },
    openUpdateDialog(kind: 'manual' | 'major' = 'manual') {
      if (!this.checkResult?.available) return;
      this.dialogKind = kind;
      this.dialogOpen = true;
    },
    closeUpdateDialog() {
      this.dialogOpen = false;
    },
    async snoozeMajorUpdate(days = UPDATE_MAJOR_SNOOZE_DAYS): Promise<void> {
      const until = Date.now() + Math.max(1, days) * 86_400_000;
      try { await getServiceRegistry().settings.set(UPDATE_MAJOR_SNOOZE_SETTING_KEY, String(until)); }
      catch { /* 忽略期写入失败时仍关闭本次卡片 */ }
      finally { this.dialogOpen = false; }
    },
    /** 启动/回前台静默检查；只有服务端标记 majorUpdate 且不在短期忽略期才弹出。 */
    async checkMajorUpdateOnLaunch(): Promise<void> {
      if (this.majorCheckInFlight) return;
      if (Date.now() - this.lastMajorCheckAt < MAJOR_UPDATE_CHECK_THROTTLE_MS) return;
      const services = getServiceRegistry();
      if (!services.updates.available) return;
      if (['checking', 'downloading', 'ready', 'installing', 'permission', 'installer'].includes(this.phase)) return;
      this.majorCheckInFlight = true;
      this.lastMajorCheckAt = Date.now();
      try {
        const current = await services.updates.getInstalledInfo();
        const result = await services.updates.checkForUpdate(current);
        if (!result.available || !result.manifest.majorUpdate) return;
        if (this.dialogOpen || ['checking', 'downloading', 'ready', 'installing', 'permission', 'installer'].includes(this.phase)) return;
        const snoozedUntil = Number(await services.settings.get(UPDATE_MAJOR_SNOOZE_SETTING_KEY)) || 0;
        if (snoozedUntil > Date.now()) return;
        this.checkResult = result;
        this.phase = 'available';
        this.error = '';
        this.progress = { downloaded: 0, total: result.manifest.size, percent: 0 };
        this.downloadedPath = '';
        this.openUpdateDialog('major');
        await this.persist();
      } catch {
        // 重大更新后台检查失败保持静默，常规更新仍由用户手动检查。
      } finally {
        this.majorCheckInFlight = false;
      }
    },
    async cancelDownload(): Promise<void> {
      if (this.phase !== 'downloading') return;
      await getServiceRegistry().updates.cancelDownload().catch(() => undefined);
    },
    async launchInstaller(): Promise<void> {
      if (!this.downloadedPath || !['permission', 'installer'].includes(this.phase)) return;
      this.phase = 'installing';
      this.error = '';
      await this.persist();
      try {
        const result = await getServiceRegistry().updates.installDownloaded(this.downloadedPath);
        this.phase = result.requiresPermission ? 'permission' : 'installer';
      } catch (cause) {
        this.phase = 'error';
        this.error = cause instanceof Error ? cause.message : '无法打开系统安装器。';
      }
      await this.persist();
    },
    async downloadAndInstall(): Promise<void> {
      const result = this.checkResult;
      if (!['available', 'error'].includes(this.phase) || !result?.available) return;
      this.phase = 'downloading';
      this.error = '';
      this.progress = { downloaded: 0, total: result.manifest.size, percent: 0 };
      this.downloadedPath = '';
      await this.persist();
      try {
        const downloaded = await getServiceRegistry().updates.downloadUpdate(
          result.manifest,
          result.acceleratorPrefix,
          (progress) => { this.progress = progress; },
        );
        this.downloadedPath = downloaded.path;
        this.phase = 'ready';
        this.progress = { downloaded: result.manifest.size, total: result.manifest.size, percent: 100 };
        await this.persist();
        this.phase = 'installing';
        const installed = await getServiceRegistry().updates.installDownloaded(downloaded.path);
        this.phase = installed.requiresPermission ? 'permission' : 'installer';
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : '下载更新失败。';
        if (message.includes('取消')) {
          this.phase = 'available';
          this.error = '已取消下载，可稍后重试。';
          this.progress = { downloaded: 0, total: result.manifest.size, percent: 0 };
        } else {
          this.phase = 'error';
          this.error = message;
        }
      }
      await this.persist();
    },
    async resetCheck(): Promise<void> {
      this.phase = 'idle';
      this.checkResult = null;
      this.error = '';
      this.downloadedPath = '';
      this.progress = { downloaded: 0, total: 0, percent: 0 };
      this.dialogOpen = false;
      this.dialogKind = 'manual';
      await this.persist();
    },
  },
});
