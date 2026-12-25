import type { SqliteDriver } from '@/database';
import type { Reminder, ReminderStatus } from '@/types/models';
import { createId } from '@/utils/id';
import { reminderBridge } from '@/native/reminderBridge';

interface ReminderRow {
  id: string;
  memo_id: string;
  remind_at: number;
  timezone: string;
  repeat_rule: string | null;
  notification_id: number | null;
  status: ReminderStatus;
  created_at: number;
  updated_at: number;
}

export interface ReminderListItem extends Reminder {
  title: string;
  content: string;
}

function mapRow(row: ReminderRow & { title?: string; content?: string }): ReminderListItem {
  return {
    id: row.id,
    memoId: row.memo_id,
    remindAt: Number(row.remind_at),
    timezone: row.timezone,
    repeatRule: row.repeat_rule,
    notificationId: row.notification_id ? Number(row.notification_id) : null,
    status: row.status,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    title: row.title ?? '',
    content: row.content ?? '',
  };
}

export class DefaultReminderService {
  constructor(private readonly driver: SqliteDriver) {}

  async schedule(memoId: string, remindAt: number, repeatRule?: string | null): Promise<ReminderListItem> {
    const memo = await this.driver.query<{ id: string; title: string; content: string }>('SELECT id, title, content FROM memo WHERE id = ? LIMIT 1', [memoId]);
    if (!memo[0]) {
      throw new Error('备忘录不存在，无法设置提醒。');
    }
    const existing = await this.driver.query<ReminderRow>('SELECT * FROM reminder WHERE memo_id = ? LIMIT 1', [memoId]);
    const id = existing[0]?.id ?? createId();
    const now = Date.now();
    try {
      const scheduled = await reminderBridge.schedule({ id, title: memo[0].title, body: memo[0].content || '', triggerAt: remindAt, repeatRule });
      if (!scheduled) {
        throw new Error('系统未接受提醒注册。');
      }
    } catch (error) {
      await this.driver.execute(
        `INSERT INTO reminder (id, memo_id, remind_at, timezone, repeat_rule, notification_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, 'failed', ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = 'failed', remind_at = excluded.remind_at, updated_at = excluded.updated_at`,
        [id, memoId, remindAt, Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai', repeatRule ?? null, now, now],
      );
      throw new Error('提醒未成功注册，请检查系统通知和精确闹钟权限。');
    }
    await this.driver.execute(
      `INSERT INTO reminder (id, memo_id, remind_at, timezone, repeat_rule, notification_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, 'scheduled', ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = 'scheduled', remind_at = excluded.remind_at, repeat_rule = excluded.repeat_rule, updated_at = excluded.updated_at`,
      [id, memoId, remindAt, Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai', repeatRule ?? null, now, now],
    );
    return (await this.findByMemoId(memoId)) as ReminderListItem;
  }

  async cancelByMemoId(memoId: string): Promise<boolean> {
    const rows = await this.driver.query<ReminderRow>('SELECT * FROM reminder WHERE memo_id = ? LIMIT 1', [memoId]);
    if (!rows[0]) {
      return false;
    }
    await reminderBridge.cancel(rows[0].id);
    await this.driver.execute("UPDATE reminder SET status = 'cancelled', updated_at = ? WHERE id = ?", [Date.now(), rows[0].id]);
    return true;
  }

  async list(status?: ReminderStatus): Promise<ReminderListItem[]> {
    const where = status ? 'WHERE r.status = ?' : '';
    const params = status ? [status] : [];
    const rows = await this.driver.query<ReminderRow & { title: string; content: string }>(
      `SELECT r.*, m.title, m.content FROM reminder r JOIN memo m ON m.id = r.memo_id ${where} ORDER BY r.remind_at ASC`,
      params,
    );
    return rows.map(mapRow);
  }

  async findByMemoId(memoId: string): Promise<ReminderListItem | null> {
    const rows = await this.driver.query<ReminderRow & { title: string; content: string }>(
      'SELECT r.*, m.title, m.content FROM reminder r JOIN memo m ON m.id = r.memo_id WHERE r.memo_id = ? LIMIT 1',
      [memoId],
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async syncTriggered(): Promise<void> {
    const ids = await reminderBridge.getTriggered();
    if (!ids.length) {
      return;
    }
    const placeholders = ids.map(() => '?').join(', ');
    await this.driver.execute(`UPDATE reminder SET status = 'triggered', updated_at = ? WHERE id IN (${placeholders})`, [Date.now(), ...ids]);
    await reminderBridge.clearTriggered();
  }

  async permissionState() {
    return {
      notification: await reminderBridge.hasNotificationPermission(),
      exactAlarm: await reminderBridge.hasExactAlarmPermission(),
      batteryOptimization: await reminderBridge.isIgnoringBatteryOptimizations(),
      microphone: await reminderBridge.hasMicrophonePermission(),
    };
  }
}