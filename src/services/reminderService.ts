import type { SqliteDriver } from '@/database';
import type { Reminder, ReminderStatus } from '@/types/models';
import { createId } from '@/utils/id';
import { reminderBridge } from '@/native/reminderBridge';
import { DefaultAlarmSettingsService } from './alarmSettingsService';
import { reminderTriggerAt } from '@/utils/reminderTime';
import { encodeReminderRepeatRule, firstFutureReminderOccurrence, nextReminderOccurrence, normalizeReminderRepeatRule, type ReminderRepeatRule } from '@/utils/reminderRepeat';

interface ReminderRow {
  id: string;
  memo_id: string;
  remind_at: number;
  timezone: string;
  repeat_rule: string | null;
  ring_count: number | null;
  notification_id: number | null;
  status: ReminderStatus;
  created_at: number;
  updated_at: number;
}

export interface ReminderListItem extends Reminder {
  title: string;
  content: string;
}

export interface ReminderFireItem {
  id: string;
  reminderId: string;
  memoId: string;
  title: string;
  content: string;
  scheduledAt: number;
  firedAt: number;
  repeatRule: string | null;
}

export interface ReminderReconcileResult {
  total: number;
  synced: number;
  failed: number;
  message: string | null;
}

export interface ReminderReconcileOptions {
  /** 仅在备份恢复等原生日历确实丢失的场景重新注册已标记 scheduled 的任务。 */
  includeScheduled?: boolean;
}

function mapRow(row: ReminderRow & { title?: string; content?: string }): ReminderListItem {
  return {
    id: row.id,
    memoId: row.memo_id,
    remindAt: Number(row.remind_at),
    timezone: row.timezone,
    repeatRule: row.repeat_rule,
    ringCount: row.ring_count === 1 || row.ring_count === 3 ? row.ring_count : null,
    notificationId: row.notification_id !== null ? Number(row.notification_id) : null,
    status: row.status,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    title: row.title ?? '',
    content: row.content ?? '',
  };
}

function localTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
}

export class DefaultReminderService {
  private readonly alarmSettings: DefaultAlarmSettingsService;
  private nativeSyncInFlight: Promise<{ retried: number; missed: number }> | null = null;

  constructor(private readonly driver: SqliteDriver, alarmSettings?: DefaultAlarmSettingsService) {
    this.alarmSettings = alarmSettings ?? new DefaultAlarmSettingsService(driver);
  }

  async schedule(memoId: string, remindAt: number, repeatRule?: string | null, ringCountOverride?: 1 | 3 | null, promptExactAlarm = false): Promise<ReminderListItem> {
    const memo = await this.driver.query<{ id: string; title: string; content: string }>('SELECT id, title, content FROM memo WHERE id = ? AND deleted_at IS NULL LIMIT 1', [memoId]);
    if (!memo[0]) throw new Error('备忘录不存在或已删除，无法设置提醒。');
    if (!Number.isFinite(remindAt) || remindAt <= Date.now()) throw new Error('提醒时间已经过去，请选择未来的时间。');
    const existing = await this.driver.query<ReminderRow>('SELECT * FROM reminder WHERE memo_id = ? LIMIT 1', [memoId]);
    const id = existing[0]?.id ?? createId();
    const timezone = localTimezone();
    const now = Date.now();
    const persistedRepeatRule = encodeReminderRepeatRule(repeatRule, remindAt);
    const alarmSettings = await this.alarmSettings.get();
    const existingRingCount = existing[0]?.ring_count === 1 || existing[0]?.ring_count === 3 ? existing[0].ring_count : null;
    const explicitRingCount = ringCountOverride === 1 || ringCountOverride === 3 ? ringCountOverride : existingRingCount;
    const ringCount = explicitRingCount ?? (alarmSettings.ringMode === 'three' ? 3 : 1);
    const intervalMs = alarmSettings.followUpMinutes * 60_000;
    const soundEnabled = alarmSettings.notificationMode === 'sound_vibrate' || alarmSettings.notificationMode === 'sound';
    const vibrateEnabled = alarmSettings.notificationMode === 'sound_vibrate' || alarmSettings.notificationMode === 'vibrate';
    // 首次注册闹钟时自动请求通知权限；即使用户拒绝也继续用系统闹钟调度，之后可在权限页补开。
    try {
      if (!(await reminderBridge.hasNotificationPermission())) await reminderBridge.requestNotificationPermission();
    } catch { /* 权限弹窗失败不阻断原生闹钟注册 */ }
    let notificationId: number | null = null;
    let exact = true;
    try {
      const result = await reminderBridge.schedule({
        id, title: memo[0].title, body: memo[0].content || '', triggerAt: remindAt, repeatRule: persistedRepeatRule,
        ringCount, intervalMs, soundEnabled, vibrateEnabled,
      });
      if (!result.scheduled) throw new Error('系统未接受提醒注册。');
      notificationId = result.notificationId;
      exact = result.exact;
    } catch (error) {
      const reason = error instanceof Error ? error.message : '系统未接受提醒注册。';
      await this.driver.execute(
        `INSERT INTO reminder (id, memo_id, remind_at, timezone, repeat_rule, ring_count, notification_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, 'failed', ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = 'failed', remind_at = excluded.remind_at, timezone = excluded.timezone,
           repeat_rule = excluded.repeat_rule, ring_count = excluded.ring_count, notification_id = NULL, updated_at = excluded.updated_at`,
        [id, memoId, remindAt, timezone, persistedRepeatRule, explicitRingCount, now, now],
      );
      throw new Error(`提醒未成功注册：${reason}`);
    }
    await this.driver.execute(
      `INSERT INTO reminder (id, memo_id, remind_at, timezone, repeat_rule, ring_count, notification_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = 'scheduled', remind_at = excluded.remind_at, timezone = excluded.timezone,
         repeat_rule = excluded.repeat_rule, ring_count = excluded.ring_count, notification_id = excluded.notification_id, updated_at = excluded.updated_at`,
      [id, memoId, remindAt, timezone, persistedRepeatRule, explicitRingCount, notificationId, now, now],
    );
    // 用户主动创建/修改提醒且系统退化为非精确调度时，立即引导打开精确闹钟授权页；
    // 返回应用后主进程权威同步会用精确模式重建已有任务。
    if (promptExactAlarm && !exact) {
      try { await reminderBridge.requestExactAlarmPermission(); } catch { /* 授权页打不开时不阻断已保存的提醒 */ }
    }
    return (await this.findByMemoId(memoId)) as ReminderListItem;
  }

  async cancelByMemoId(memoId: string): Promise<boolean> {
    const rows = await this.driver.query<ReminderRow>('SELECT * FROM reminder WHERE memo_id = ? LIMIT 1', [memoId]);
    if (!rows[0]) return false;
    // 先提交关闭意图，再撤销系统任务；即使原生桥异常，冷启动清单也不会把旧任务复活成 scheduled。
    await this.driver.execute("UPDATE reminder SET status = 'cancelled', updated_at = ? WHERE id = ?", [Date.now(), rows[0].id]);
    await reminderBridge.cancel(rows[0].id);
    return true;
  }

  async list(status?: ReminderStatus): Promise<ReminderListItem[]> {
    const where = status ? 'WHERE m.deleted_at IS NULL AND r.status = ?' : "WHERE m.deleted_at IS NULL AND r.status IN ('scheduled', 'failed')";
    const params = status ? [status] : [];
    const rows = await this.driver.query<ReminderRow & { title: string; content: string }>(
      `SELECT r.*, m.title, m.content FROM reminder r JOIN memo m ON m.id = r.memo_id ${where} ORDER BY r.remind_at ASC`,
      params,
    );
    return rows.map(mapRow);
  }

  /** 闹钟主页：返回未删除、未完成备忘录的提醒，由界面按原生回传区分待提醒、待确认、已提醒、已关闭与未注册。 */
  async listCards(): Promise<ReminderListItem[]> {
    const rows = await this.driver.query<ReminderRow & { title: string; content: string }>(
      `SELECT r.*, m.title, m.content FROM reminder r JOIN memo m ON m.id = r.memo_id
       WHERE m.deleted_at IS NULL AND m.status = 'active'
         AND r.status IN ('scheduled', 'failed', 'triggered', 'cancelled')
       ORDER BY CASE r.status WHEN 'scheduled' THEN 0 WHEN 'failed' THEN 1 WHEN 'triggered' THEN 2 WHEN 'cancelled' THEN 3 ELSE 4 END,
         CASE WHEN r.status IN ('triggered', 'cancelled') THEN -r.remind_at ELSE r.remind_at END`,
      [],
    );
    return rows.map(mapRow);
  }

  async setRingCount(reminderId: string, ringCount: 1 | 3): Promise<ReminderListItem | null> {
    const rows = await this.driver.query<ReminderRow>('SELECT * FROM reminder WHERE id = ? LIMIT 1', [reminderId]);
    const current = rows[0];
    if (!current) return null;
    if (current.status === 'scheduled' && Number(current.remind_at) > Date.now()) {
      return this.schedule(current.memo_id, Number(current.remind_at), current.repeat_rule, ringCount);
    }
    await this.driver.execute('UPDATE reminder SET ring_count = ?, updated_at = ? WHERE id = ?', [ringCount, Date.now(), reminderId]);
    return this.findByMemoId(current.memo_id);
  }

  async findByMemoId(memoId: string): Promise<ReminderListItem | null> {
    const rows = await this.driver.query<ReminderRow & { title: string; content: string }>(
      'SELECT r.*, m.title, m.content FROM reminder r JOIN memo m ON m.id = r.memo_id WHERE r.memo_id = ? LIMIT 1',
      [memoId],
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async setRepeatRule(memoId: string, repeatRule: ReminderRepeatRule): Promise<ReminderListItem> {
    const current = await this.findByMemoId(memoId);
    if (!current || current.status !== 'scheduled') throw new Error('只有正在开启的闹钟可以修改提醒频率。');
    const normalized = normalizeReminderRepeatRule(repeatRule);
    return this.schedule(memoId, current.remindAt, normalized, current.ringCount);
  }

  /** 常规补偿只补缺失或 failed；已有 scheduled 由原生 AlarmManager 与开机/改时区广播维护。 */
  async reconcile(now = Date.now(), options: ReminderReconcileOptions = {}): Promise<ReminderReconcileResult> {
    const reminderCondition = options.includeScheduled
      ? "r.status IN ('scheduled', 'failed')"
      : "r.status = 'failed'";
    const rows = await this.driver.query<{ memo_id: string; scheduled_at: number; remind_before_minutes: number; remind_after_minutes: number; repeat_rule: string | null; ring_count: number | null }>(
      `SELECT m.id AS memo_id, m.scheduled_at, m.remind_before_minutes, m.remind_after_minutes, r.repeat_rule, r.ring_count
       FROM memo m LEFT JOIN reminder r ON r.memo_id = m.id
       WHERE m.deleted_at IS NULL AND m.status = 'active' AND m.scheduled_at IS NOT NULL
         AND (r.id IS NULL OR ${reminderCondition})`,
      [],
    );
    const candidates = rows
      .map((row) => ({
        ...row,
        triggerAt: reminderTriggerAt(Number(row.scheduled_at), Number(row.remind_before_minutes ?? 0), Number(row.remind_after_minutes ?? 0)),
      }))
      .filter((row) => row.triggerAt > now);
    let synced = 0;
    let failed = 0;
    let message: string | null = null;
    for (const row of candidates) {
      try {
        await this.schedule(row.memo_id, row.triggerAt, row.repeat_rule, row.ring_count === 1 || row.ring_count === 3 ? row.ring_count : null);
        synced += 1;
      } catch (error) {
        failed += 1;
        message = error instanceof Error ? error.message : '部分提醒未能注册。';
      }
    }
    return { total: candidates.length, synced, failed, message };
  }

  /** 保存全局闹钟设置后，把响铃次数/声音/震动重新写入现有未来闹钟。 */
  async reconfigureScheduled(now = Date.now()): Promise<{ total: number; synced: number; failed: number }> {
    const rows = await this.driver.query<{ memo_id: string; remind_at: number; repeat_rule: string | null; ring_count: number | null }>(
      `SELECT r.memo_id, r.remind_at, r.repeat_rule, r.ring_count FROM reminder r JOIN memo m ON m.id = r.memo_id
       WHERE m.deleted_at IS NULL AND m.status = 'active' AND r.status = 'scheduled' AND r.remind_at > ?`,
      [now],
    );
    let synced = 0;
    let failed = 0;
    for (const row of rows) {
      try {
        await this.schedule(row.memo_id, Number(row.remind_at), row.repeat_rule, row.ring_count === 1 || row.ring_count === 3 ? row.ring_count : null);
        synced += 1;
      } catch {
        failed += 1;
      }
    }
    return { total: rows.length, synced, failed };
  }

  async syncTriggered(): Promise<void> {
    const ids = await reminderBridge.getTriggered();
    if (!ids.length) return;
    const placeholders = ids.map(() => '?').join(', ');
    const rows = await this.driver.query<ReminderRow & { title: string; content: string }>(
      `SELECT r.*, m.title, m.content FROM reminder r JOIN memo m ON m.id = r.memo_id WHERE r.id IN (${placeholders})`,
      ids,
    );
    const now = Date.now();
    for (const row of rows) {
      // 用户已关闭或事项已完成时，迟到的原生触发回传不能再把旧闹钟写成已提醒或重新激活。
      if (row.status === 'cancelled' || row.status === 'completed') continue;
      // 消费回传后即使进程在 clearTriggered 落盘前被杀，已推进到未来的重复项/已记历史的一次性项也不能重复记账。
      if (row.status === 'triggered' || (row.repeat_rule && Number(row.remind_at) > now)) continue;
      await this.driver.execute(
        `INSERT OR IGNORE INTO reminder_fires (id, reminder_id, memo_id, title, content, scheduled_at, fired_at, repeat_rule)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [createId(), row.id, row.memo_id, row.title, row.content, Number(row.remind_at), now, row.repeat_rule],
      );
      if (row.repeat_rule) {
        let next = Number(row.remind_at);
        for (let guard = 0; next <= now && guard < 10_000; guard += 1) next = nextReminderOccurrence(next, row.repeat_rule) ?? -1;
        await this.driver.execute("UPDATE reminder SET status = 'scheduled', remind_at = ?, updated_at = ? WHERE id = ?", [next, now, row.id]);
      } else {
        await this.driver.execute("UPDATE reminder SET status = 'triggered', updated_at = ? WHERE id = ?", [now, row.id]);
      }
    }
    await reminderBridge.clearTriggered();
  }

  /**
   * 冷启动/回前台时以 SQLite 为权威：先吸收真实触发回传，再清理原生层已关闭/已删除的残留任务，
   * 最后把已过点但未真实响过的一次性任务失效，重复任务推进到下一次未来时间，绝不补响旧闹钟。
   */
  synchronizeNativeSchedules(now = Date.now()): Promise<{ retried: number; missed: number }> {
    if (this.nativeSyncInFlight) return this.nativeSyncInFlight;
    const running = this.performNativeSynchronization(now).finally(() => {
      if (this.nativeSyncInFlight === running) this.nativeSyncInFlight = null;
    });
    this.nativeSyncInFlight = running;
    return running;
  }

  private async performNativeSynchronization(now: number): Promise<{ retried: number; missed: number }> {
    await this.syncTriggered();
    // 先归一化历史取消失败留下的不一致：非活动/已删除事项绝不再以 scheduled 身份回到原生层。
    await this.driver.execute(
      `UPDATE reminder SET status = 'cancelled', updated_at = ?
       WHERE status = 'scheduled'
         AND memo_id IN (SELECT id FROM memo WHERE deleted_at IS NOT NULL OR status != 'active')`,
      [now],
    );
    // 仅活动、未删除的备忘录是闹钟权威清单；取消原生任务失败留下的 cancelled/completed 残留也必须清理。
    const activeScheduled = () => this.driver.query<ReminderRow & { title: string; content: string }>(
      `SELECT r.*, m.title, m.content FROM reminder r JOIN memo m ON m.id = r.memo_id
       WHERE m.deleted_at IS NULL AND m.status = 'active' AND r.status = 'scheduled' ORDER BY r.remind_at ASC`,
      [],
    );
    const scheduled = (await activeScheduled()).map(mapRow);
    const nativeState = await reminderBridge.pruneStored(scheduled.map((item) => item.id));
    await reminderBridge.rescheduleStored();
    // 原生调用期间可能恰好到点；再次吸收真实回传并重读，避免把已经响过的一次性任务误判成离线错过。
    await this.syncTriggered();
    const currentScheduled = (await activeScheduled()).map(mapRow);
    let missed = 0;
    let retried = 0;
    const nativeIds = new Set(nativeState.present);
    const missingFuture = currentScheduled.filter((item) => item.remindAt > now && !nativeIds.has(item.id));
    for (const item of missingFuture) {
      await this.schedule(item.memoId, item.remindAt, item.repeatRule, item.ringCount);
      retried += 1;
    }
    const overdue = currentScheduled.filter((item) => item.remindAt <= now);
    for (const item of overdue) {
      const repeatRule = normalizeReminderRepeatRule(item.repeatRule);
      if (repeatRule) {
        const next = firstFutureReminderOccurrence(item.remindAt, repeatRule, now);
        if (next !== null && next > now) {
          await this.schedule(item.memoId, next, item.repeatRule, item.ringCount);
          retried += 1;
          continue;
        }
      }
      await this.cancelByMemoId(item.memoId);
      missed += 1;
    }
    return { retried, missed };
  }

  async triggeredHistory(): Promise<ReminderFireItem[]> {
    const rows = await this.driver.query<{
      id: string; reminder_id: string; memo_id: string; title: string; content: string;
      scheduled_at: number; fired_at: number; repeat_rule: string | null;
    }>('SELECT * FROM reminder_fires ORDER BY scheduled_at DESC, fired_at DESC LIMIT 200');
    return rows.map((row) => ({
      id: row.id,
      reminderId: row.reminder_id,
      memoId: row.memo_id,
      title: row.title,
      content: row.content,
      scheduledAt: Number(row.scheduled_at),
      firedAt: Number(row.fired_at),
      repeatRule: row.repeat_rule,
    }));
  }

  /** 仅删除一条真实触发历史，不触碰备忘录、当前提醒或后续重复计划。 */
  async removeTriggeredHistory(id: string): Promise<boolean> {
    const result = await this.driver.execute('DELETE FROM reminder_fires WHERE id = ?', [id]);
    return (result.changes ?? 0) > 0;
  }

  /** 清空真实触发历史，只影响“已提醒”列表。 */
  async clearTriggeredHistory(): Promise<number> {
    const result = await this.driver.execute('DELETE FROM reminder_fires');
    return result.changes ?? 0;
  }

  async permissionState() {
    const [notification, exactAlarm, fullScreenIntent, batteryOptimization, microphone, reminderGuard] = await Promise.all([
      reminderBridge.hasNotificationPermission(),
      reminderBridge.hasExactAlarmPermission(),
      reminderBridge.hasFullScreenIntentPermission(),
      reminderBridge.isIgnoringBatteryOptimizations(),
      reminderBridge.hasMicrophonePermission(),
      reminderBridge.isReminderGuardRunning(),
    ]);
    return {
      notification,
      exactAlarm,
      fullScreenIntent,
      batteryOptimization,
      microphone,
      reminderGuard,
    };
  }
}
