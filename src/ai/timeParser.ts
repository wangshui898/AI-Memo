import { resolveTimezone } from '@/utils/format';
import type { TimeClarification, TimeParseInput, TimeParseResult } from './types';

const CHINESE_TIME = /^(上午|下午|晚上|中午)?\s*(\d{1,2})点(?:\s*(\d{1,2})分)?$/;
const CLOCK_TIME = /^(\d{1,2}):(\d{2})$/;
const DATE_TIME = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

export class TimeParser {
  constructor(private readonly defaultTimezone: string = resolveTimezone()) {}

  parse(input: TimeParseInput, now = Date.now()): TimeParseResult {
    const timezone = this.defaultTimezone;
    const repeatRule = input.repeatRule?.trim() || null;
    const base = this.resolveDateBase(input.dateExpr, now);
    if (!base && input.dateExpr?.trim()) {
      return this.clarify('ambiguous_time', timezone, repeatRule, '无法识别的日期表达。');
    }
    const time = input.timeExpr?.trim() ? this.resolveTime(input.timeExpr) : null;
    if (!input.dateExpr?.trim() && !input.timeExpr?.trim()) {
      return {
        timestamp: null,
        timezone,
        repeatRule,
        clarification: null,
        display: null,
        warning: null,
      };
    }
    if (!time) {
      return this.clarify('ambiguous_time', timezone, repeatRule, '缺少具体时间，请追问后确认。');
    }
    if (!base) {
      const local = new Date(now);
      local.setHours(time.hours, time.minutes, 0, 0);
      return this.finalize(local.getTime(), timezone, repeatRule, now);
    }
    const local = new Date(base);
    local.setHours(time.hours, time.minutes, 0, 0);
    return this.finalize(local.getTime(), timezone, repeatRule, now);
  }

  private finalize(timestamp: number, timezone: string, repeatRule: string | null, now: number): TimeParseResult {
    const display = new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone,
    }).format(new Date(timestamp));
    if (timestamp < now) {
      return {
        timestamp,
        timezone,
        repeatRule,
        clarification: 'past_time',
        display,
        warning: '解析出的时间早于当前时间，请确认顺延到次日还是仍按过去时间记录。',
      };
    }
    return { timestamp, timezone, repeatRule, clarification: null, display, warning: null };
  }

  private resolveDateBase(expr: string | null | undefined, now: number): Date | null {
    if (!expr?.trim()) {
      return null;
    }
    const value = expr.trim().toLowerCase();
    const local = new Date(now);
    local.setHours(0, 0, 0, 0);
    if (value === 'today' || value === '今天') {
      return local;
    }
    if (value === 'tomorrow' || value === '明天') {
      local.setDate(local.getDate() + 1);
      return local;
    }
    if (value === 'yesterday' || value === '昨天') {
      local.setDate(local.getDate() - 1);
      return local;
    }
    const match = value.match(DATE_TIME);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const parsed = new Date(year, month - 1, day);
      if (Number.isFinite(parsed.getTime())) {
        return parsed;
      }
    }
    return null;
  }

  private resolveTime(expr: string): { hours: number; minutes: number } | null {
    const clock = expr.trim().match(CLOCK_TIME);
    if (clock) {
      const hours = Number(clock[1]);
      const minutes = Number(clock[2]);
      if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
        return null;
      }
      return { hours, minutes };
    }
    const chinese = expr.trim().match(CHINESE_TIME);
    if (!chinese) {
      return null;
    }
    const meridiem = chinese[1];
    const rawHours = Number(chinese[2]);
    const minutes = Number(chinese[3] ?? 0);
    if (rawHours < 1 || rawHours > 12 || minutes < 0 || minutes > 59) {
      return null;
    }
    let hours = rawHours;
    if (meridiem === '下午' || meridiem === '晚上') {
      hours = rawHours === 12 ? 12 : rawHours + 12;
    } else if (meridiem === '中午') {
      hours = 12;
    } else if (meridiem === '上午') {
      hours = rawHours === 12 ? 0 : rawHours;
    } else {
      return null;
    }
    return { hours, minutes };
  }

  private clarify(clarification: TimeClarification, timezone: string, repeatRule: string | null, warning: string): TimeParseResult {
    return { timestamp: null, timezone, repeatRule, clarification, display: null, warning };
  }
}