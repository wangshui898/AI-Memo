import { describe, expect, it } from 'vitest';
import {
  buildCalendarDays, closestIndexToValue, dateKey, formatChineseDate, formatLocalDateTimeValue,
  exactMinutePreset, parseLocalDateTimeValue, shouldIgnoreWheelScroll, stepClockPart, wheelIndexFromScroll, wheelScrollTarget,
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

  it('computes centered wheel scroll targets from layout offsets immune to transform scale', () => {
    expect(wheelScrollTarget(34, 34, 102)).toBe(0);
    expect(wheelScrollTarget(34 + 14 * 34, 34, 102)).toBe(476);
    expect(wheelScrollTarget(34 + 21 * 34, 34, 102)).toBe(714);
    expect(wheelScrollTarget(100, 30, 100)).toBe(65);
    expect(wheelScrollTarget(Number.NaN, 34, 102)).toBe(0);
    expect(wheelScrollTarget(34, 34, 0)).toBe(0);
  });

  it('ignores wheel scroll feedback while the picker is opening or programmatically positioning', () => {
    expect(shouldIgnoreWheelScroll(false, true)).toBe(true);
    expect(shouldIgnoreWheelScroll(true, false)).toBe(true);
    expect(shouldIgnoreWheelScroll(true, true)).toBe(true);
    expect(shouldIgnoreWheelScroll(false, false)).toBe(false);
  });

  it('highlights a minute shortcut only for an exact quarter-hour match', () => {
    expect(exactMinutePreset(0)).toBe(0);
    expect(exactMinutePreset(15)).toBe(15);
    expect(exactMinutePreset(30)).toBe(30);
    expect(exactMinutePreset(45)).toBe(45);
    expect(exactMinutePreset(13)).toBeNull();
    expect(exactMinutePreset(26)).toBeNull();
    expect(exactMinutePreset(39)).toBeNull();
    expect(exactMinutePreset(59)).toBeNull();
  });

  it('finds the selected wheel item from measured centers even when item heights are non-uniform', () => {
    expect(closestIndexToValue([100, 134, 170, 204], 169)).toBe(2);
    expect(closestIndexToValue([100, 138, 171, 205], 137)).toBe(1);
    expect(closestIndexToValue([], 100)).toBe(0);
  });
});
