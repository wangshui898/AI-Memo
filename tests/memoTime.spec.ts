import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseManager } from '@/database';
import { createServices, type ServiceRegistry } from '@/services';
import {
  crossedMemoTimeBoundary,
  memoTimeState,
  memoTimeUrgency,
  MEMO_DUE_GRACE_MS,
  MEMO_FAST_PULSE_WINDOW_MS,
  MEMO_STEADY_RED_WINDOW_MS,
} from '@/utils/memoTimeState';
import { createTestDatabase, type SqlJsDriver } from './helpers/sqlJsTestDb';

describe('reactive memo time state', () => {
  const scheduledAt = new Date(2026, 11, 26, 15, 0, 0, 0).getTime();

  it('grades countdown urgency from 2s pulse to 1s pulse to solid red, then stays solid for the due minute and becomes overdue', () => {
    expect(memoTimeUrgency('active', scheduledAt, scheduledAt - 3 * 60 * 60 * 1000)).toBe('normal');
    expect(memoTimeUrgency('active', scheduledAt, scheduledAt - 2 * 60 * 60 * 1000)).toBe('two-hour');
    expect(memoTimeUrgency('active', scheduledAt, scheduledAt - MEMO_FAST_PULSE_WINDOW_MS - 1)).toBe('two-hour');
    expect(memoTimeUrgency('active', scheduledAt, scheduledAt - MEMO_FAST_PULSE_WINDOW_MS)).toBe('one-hour');
    expect(memoTimeUrgency('active', scheduledAt, scheduledAt - MEMO_STEADY_RED_WINDOW_MS - 1)).toBe('one-hour');
    expect(memoTimeUrgency('active', scheduledAt, scheduledAt - MEMO_STEADY_RED_WINDOW_MS)).toBe('imminent');
    expect(memoTimeUrgency('active', scheduledAt, scheduledAt - 1)).toBe('imminent');
    expect(memoTimeUrgency('active', scheduledAt, scheduledAt)).toBe('due');
    expect(memoTimeUrgency('active', scheduledAt, scheduledAt + MEMO_DUE_GRACE_MS)).toBe('overdue');
    expect(memoTimeUrgency('completed', scheduledAt, scheduledAt - 60_000)).toBe('normal');

    expect(memoTimeState('active', scheduledAt, scheduledAt - 3 * 60 * 60 * 1000)).toBe('normal');
    expect(memoTimeState('active', scheduledAt, scheduledAt - 2 * 60 * 60 * 1000)).toBe('upcoming');
    expect(memoTimeState('active', scheduledAt, scheduledAt)).toBe('due');
    expect(memoTimeState('active', scheduledAt, scheduledAt + MEMO_DUE_GRACE_MS - 1)).toBe('due');
    expect(memoTimeState('active', scheduledAt, scheduledAt + MEMO_DUE_GRACE_MS)).toBe('overdue');
    expect(memoTimeState('completed', scheduledAt, scheduledAt + MEMO_DUE_GRACE_MS)).toBe('normal');
    expect(crossedMemoTimeBoundary(scheduledAt + MEMO_DUE_GRACE_MS - 1_000, scheduledAt + MEMO_DUE_GRACE_MS, [scheduledAt])).toBe(true);
    expect(crossedMemoTimeBoundary(scheduledAt + 10_000, scheduledAt + 11_000, [scheduledAt])).toBe(false);
  });
});

describe('memo list and stats minute transition', () => {
  let manager: DatabaseManager;
  let driver: SqlJsDriver;
  let services: ServiceRegistry;

  beforeEach(async () => {
    const setup = await createTestDatabase();
    manager = setup.manager;
    driver = setup.driver;
    services = createServices(driver);
  });

  afterEach(async () => { await manager.close(); });

  it('keeps the due memo in upcoming during its solid minute and moves it to overdue at the boundary', async () => {
    const scheduledAt = new Date(2026, 11, 26, 15, 0, 0, 0).getTime();
    const memo = await services.memo.create({ title: '准点事项', scheduledAt });
    const during = scheduledAt + MEMO_DUE_GRACE_MS - 1;
    expect(await services.memo.getStats(during)).toMatchObject({ upcomingReminders: 1, overdue: 0 });
    expect((await services.memo.list({ smartView: 'upcoming', referenceTime: during })).map((item) => item.id)).toContain(memo.id);
    expect((await services.memo.list({ smartView: 'overdue', referenceTime: during })).map((item) => item.id)).not.toContain(memo.id);

    const after = scheduledAt + MEMO_DUE_GRACE_MS;
    expect(await services.memo.getStats(after)).toMatchObject({ upcomingReminders: 0, overdue: 1 });
    expect((await services.memo.list({ smartView: 'upcoming', referenceTime: after })).map((item) => item.id)).not.toContain(memo.id);
    expect((await services.memo.list({ smartView: 'overdue', referenceTime: after })).map((item) => item.id)).toContain(memo.id);
  });
});
