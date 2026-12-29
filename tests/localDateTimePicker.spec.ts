import { describe, expect, it } from 'vitest';
import {
  buildCalendarDays, dateKey, formatChineseDate, formatLocalDateTimeValue,
  parseLocalDateTimeValue, stepClockPart, wheelIndexFromScroll,
} from '@/utils/localDateTimePicker';

describe('custom glass date-time picker utilities', () => {
  it('round-trips local datetime strings without UTC conversion', () => {
    const date = new Date(2026, 11, 27, 9, 5, 0, 0);
    const value = formatLocalDateTimeValue(date);
    expect(value).toBe('2026-12-27T09:05');
    const parsed = parseLocalDateTimeValue(value);
    expect([parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), parsed.getHours(), parsed.getMinutes()]).toEqual([2026, 11, 27, 9, 5]);
    expect(dateKey(parsed)).toBe('2026-12-27');
  });

  it('falls back safely for an empty value and formats human-readable Chinese dates', () => {
    const fallback = new Date(2026, 11, 26, 20, 45);
    expect(parseLocalDateTimeValue('', fallback).getTime()).toBe(fallback.getTime());
    expect(formatChineseDate(fallback)).toBe('12月26日 周六 20:45');
  });

  it('builds a Monday-first six-week calendar and marks adjacent-month and today cells', () => {
    const days = buildCalendarDays(2026, 11, new Date(2026, 11, 26));
    expect(days).toHaveLength(42);
    expect(days[0]?.date.getDay()).toBe(1);
    expect(days[0]?.key).toBe('2026-11-30');
    expect(days[0]?.inMonth).toBe(false);
    expect(days.find((day) => day.key === '2026-12-26')).toMatchObject({ inMonth: true, isToday: true });
  });

  it('steps clock parts with wrap-around math', () => {
    expect(stepClockPart(23, 1, 24)).toBe(0);
    expect(stepClockPart(0, -1, 60)).toBe(59);
  });

  it('snaps hour and minute wheel scrolling to the nearest valid option', () => {
    expect(wheelIndexFromScroll(0, 23)).toBe(0);
    expect(wheelIndexFromScroll(16, 23)).toBe(0);
    expect(wheelIndexFromScroll(17, 23)).toBe(1);
    expect(wheelIndexFromScroll(7 * 34 + 10, 59)).toBe(7);
    expect(wheelIndexFromScroll(99999, 23)).toBe(23);
    expect(wheelIndexFromScroll(-20, 23)).toBe(0);
  });
});
