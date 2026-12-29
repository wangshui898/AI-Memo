import { describe, expect, it } from 'vitest';
import { applyExplicitAdvanceReminder, extractExplicitAdvanceReminder } from '@/utils/reminderOffset';
import { shiftReminderOffset } from '@/utils/reminderTime';

describe('explicit advance reminder normalization', () => {
  it('understands common Chinese advance durations without fixed whole-sentence commands', () => {
    expect(extractExplicitAdvanceReminder('明天10点半送孩子补英语，提前20分钟提醒我')?.minutes).toBe(20);
    expect(extractExplicitAdvanceReminder('开会提前半小时叫我')?.minutes).toBe(30);
    expect(extractExplicitAdvanceReminder('明天考试，提早1个小时响铃提醒')?.minutes).toBe(60);
    expect(extractExplicitAdvanceReminder('提前一刻钟通知我')?.minutes).toBe(15);
    expect(extractExplicitAdvanceReminder('提前一个半小时提醒我')?.minutes).toBe(90);
    expect(extractExplicitAdvanceReminder('提前一天提醒我')?.minutes).toBe(1440);
    expect(extractExplicitAdvanceReminder('麻烦提前二十五分钟叫我')?.minutes).toBe(25);
    expect(extractExplicitAdvanceReminder('记得早10分钟提醒我')?.minutes).toBe(10);
    expect(extractExplicitAdvanceReminder('提前个十分钟提醒我')?.minutes).toBe(10);
    expect(extractExplicitAdvanceReminder('提前20分钟吧')?.minutes).toBe(20);
  });

  it('does not turn a non-reminder action such as leaving earlier into a reminder offset', () => {
    expect(extractExplicitAdvanceReminder('明天10点开会，提前20分钟出发')).toBeNull();
    expect(extractExplicitAdvanceReminder('今天提前完成工作，20分钟后提醒我')).toBeNull();
  });

  it('overrides missing or wrong model offsets and removes the leaked phrase from title and content', () => {
    const repaired = applyExplicitAdvanceReminder('明天10点半送孩子补英语，提前20分钟提醒我', {
      action: 'update', title: '送孩子补英语，提前20分钟提醒我', content: '带上水杯，提前20分钟提醒我',
      remindBeforeMinutes: null, remindAfterMinutes: 50, remindInMinutes: 10,
    });
    expect(repaired).toMatchObject({
      title: '送孩子补英语', content: '带上水杯',
      remindBeforeMinutes: 20, remindAfterMinutes: 0, remindInMinutes: 0,
    });
  });
});

describe('detail reminder time arrows', () => {
  it('moves the actual reminder in 15 minute steps across on-time into delayed offsets', () => {
    expect(shiftReminderOffset(30, 0, 15)).toEqual({ remindBeforeMinutes: 15, remindAfterMinutes: 0 });
    expect(shiftReminderOffset(15, 0, 15)).toEqual({ remindBeforeMinutes: 0, remindAfterMinutes: 0 });
    expect(shiftReminderOffset(0, 0, 15)).toEqual({ remindBeforeMinutes: 0, remindAfterMinutes: 15 });
    expect(shiftReminderOffset(0, 15, -30)).toEqual({ remindBeforeMinutes: 15, remindAfterMinutes: 0 });
    expect(shiftReminderOffset(0, 15, 15)).toEqual({ remindBeforeMinutes: 0, remindAfterMinutes: 30 });
  });
});
