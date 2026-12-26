const MAX_REMIND_MINUTES = 10080;

export interface ExplicitAdvanceReminder {
  minutes: number;
  /** 输入中从“提前/提早”开始的完整提醒从句，用于清理模型误放进标题或正文的同一句话。 */
  offsetPhrase: string;
}

const CHINESE_DIGITS: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

function chineseNumber(value: string): number | null {
  if (/^\d+$/.test(value)) return Number(value);
  if (!value) return null;
  if (value.includes('百')) {
    const [hundreds, rest = ''] = value.split('百');
    const high = hundreds ? CHINESE_DIGITS[hundreds] : 1;
    if (high === undefined) return null;
    const low = rest ? chineseNumber(rest.replace(/^零/, '')) : 0;
    return low === null ? null : high * 100 + low;
  }
  if (value.includes('十')) {
    const [tens, ones = ''] = value.split('十');
    const high = tens ? CHINESE_DIGITS[tens] : 1;
    const low = ones ? CHINESE_DIGITS[ones] : 0;
    return high === undefined || low === undefined ? null : high * 10 + low;
  }
  if ([...value].every((char) => CHINESE_DIGITS[char] !== undefined)) {
    return [...value].reduce((result, char) => result * 10 + CHINESE_DIGITS[char]!, 0);
  }
  return null;
}

function unitMinutes(unit: string): number {
  if (unit === '天' || unit === '日') return 1440;
  if (unit === '周' || unit === '星期') return 10080;
  if (unit === '小时' || unit === '钟头') return 60;
  if (unit === '刻' || unit === '刻钟') return 15;
  return 1;
}

function readDurationMinutes(value: string): { minutes: number; length: number } | null {
  let index = 0;
  let total = 0;
  let read = 0;
  const numberPattern = '[0-9零〇一二两三四五六七八九十百]+';
  while (index < value.length) {
    const rest = value.slice(index);
    if (/^[\s,，、]/.test(rest)) {
      index += rest.match(/^[\s,，、]+/)![0].length;
      continue;
    }
    const half = rest.match(/^半(?:个)?(小时|钟头|天|日|星期|周)/);
    if (half) {
      total += 0.5 * unitMinutes(half[1]!);
      index += half[0].length;
      read += 1;
      continue;
    }
    const amount = rest.match(new RegExp(`^(${numberPattern})(?:个)?(半)?(刻钟|小时|钟头|分钟|分|天|日|星期|周|刻)`));
    if (!amount) break;
    const numeric = chineseNumber(amount[1]!);
    if (numeric === null) return null;
    const multiplier = amount[2] ? numeric + 0.5 : numeric;
    total += multiplier * unitMinutes(amount[3]!);
    index += amount[0].length;
    read += 1;
  }
  if (!read || !Number.isFinite(total)) return null;
  const minutes = Math.round(total);
  return Number.isInteger(total) && minutes > 0 && minutes <= MAX_REMIND_MINUTES ? { minutes, length: index } : null;
}

/**
 * 只识别语义明确的“提前/提早 + 时长 + 提醒”从句，作为模型漏填提前量时的确定性兜底。
 * 普通“提前20分钟出发”没有提醒语义，不会被误当成提醒偏移。
 */
export function extractExplicitAdvanceReminder(text: string): ExplicitAdvanceReminder | null {
  const trigger = /提前|提早|早点|早一点|早(?=\s*(?:个)?\s*(?:\d|[零〇一二两三四五六七八九十百半]))/g;
  const clausePattern = /[^，,。.!！?？;；\n]+/g;
  const clauses = [...text.matchAll(clausePattern)];
  for (const clause of clauses) {
    const clauseText = clause[0];
    trigger.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = trigger.exec(clauseText))) {
      const afterTrigger = clauseText.slice(match.index + match[0].length).replace(/^\s*个\s*/, '');
      const duration = readDurationMinutes(afterTrigger);
      if (!duration) continue;
      const offsetPhrase = clauseText.slice(match.index);
      const hasReminderCue = /(提醒|叫我|叫一下|通知|提示|响铃|响一下|告诉我)/.test(clauseText);
      const onlyOffset = /^(?:请|麻烦)?\s*(?:提前|提早|早点|早一点).*(?:吧|就行|就可以)?\s*$/.test(text.trim()) && clauses.length === 1;
      if (!hasReminderCue && !onlyOffset) continue;
      return { minutes: duration.minutes, offsetPhrase };
    }
  }
  return null;
}

function stripLeakedOffset(value: string | null, offsetPhrase: string): string | null {
  if (value === null) return null;
  if (!value.includes(offsetPhrase)) return value;
  const cleaned = value
    .replace(offsetPhrase, '')
    .replace(/^[\s，,。.!！?？;；:：、-]+|[\s，,。.!！?？;；:：、-]+$/g, '')
    .replace(/([，,；;])\s*([，,；;])+/g, '$1')
    .trim();
  return cleaned || null;
}

/** 模型漏填或填错明确的提前量时，以用户原话中的确定时长纠正结构化字段。 */
export function applyExplicitAdvanceReminder<T extends {
  action: string;
  title: string | null;
  content: string | null;
  remindBeforeMinutes: number | null;
  remindAfterMinutes: number | null;
  remindInMinutes: number | null;
}>(text: string, plan: T): T {
  if (plan.action !== 'create' && plan.action !== 'update') return plan;
  const explicit = extractExplicitAdvanceReminder(text);
  if (!explicit) return plan;
  return {
    ...plan,
    title: stripLeakedOffset(plan.title, explicit.offsetPhrase),
    content: stripLeakedOffset(plan.content, explicit.offsetPhrase),
    remindBeforeMinutes: explicit.minutes,
    // 用 0 明确覆盖多轮上下文中模型上一轮误填的延后/相对提醒，而非沿用旧值。
    remindAfterMinutes: 0,
    remindInMinutes: 0,
  };
}
