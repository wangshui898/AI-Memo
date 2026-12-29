export interface CalendarPickerDay {
  date: Date;
  key: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
}

export function padDateTimePart(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatLocalDateTimeValue(date: Date): string {
  return `${date.getFullYear()}-${padDateTimePart(date.getMonth() + 1)}-${padDateTimePart(date.getDate())}T${padDateTimePart(date.getHours())}:${padDateTimePart(date.getMinutes())}`;
}

export function parseLocalDateTimeValue(value: string, fallback = new Date()): Date {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return new Date(fallback.getTime());
  const [, year, month, day, hour, minute] = match;
  const parsed = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), 0, 0);
  return Number.isFinite(parsed.getTime()) ? parsed : new Date(fallback.getTime());
}

export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${padDateTimePart(date.getMonth() + 1)}-${padDateTimePart(date.getDate())}`;
}

/** 固定 6×7 月历，周一为第一列；相邻月份的日期也返回并可点击切换。 */
export function buildCalendarDays(year: number, month: number, today = new Date()): CalendarPickerDay[] {
  const first = new Date(year, month, 1);
  const mondayOffset = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - mondayOffset);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    return {
      date,
      key: dateKey(date),
      day: date.getDate(),
      inMonth: date.getMonth() === month,
      isToday: dateKey(date) === dateKey(today),
    };
  });
}

export function stepClockPart(value: number, delta: number, modulo: number): number {
  return ((value + delta) % modulo + modulo) % modulo;
}

/** 将滚动列表的像素偏移吸附到最近条目，供小时/分钟滚轮共享。 */
export function wheelIndexFromScroll(scrollTop: number, maxIndex: number, itemHeight = 34): number {
  if (!Number.isFinite(scrollTop) || !Number.isFinite(itemHeight) || itemHeight <= 0 || maxIndex < 0) return 0;
  return Math.max(0, Math.min(maxIndex, Math.round(scrollTop / itemHeight)));
}

/** 按选项在滚动内容中的布局位置计算居中滚动目标，不使用会受父级 scale 变换影响的矩形测量。 */
export function wheelScrollTarget(optionTop: number, optionHeight: number, viewportHeight: number): number {
  if (![optionTop, optionHeight, viewportHeight].every(Number.isFinite) || viewportHeight <= 0) return 0;
  return Math.max(0, optionTop + optionHeight / 2 - viewportHeight / 2);
}

/** 弹窗打开和程序定位期间忽略滚动回写，避免初始 scrollTop=0 把有效小时覆盖为零。 */
export function shouldIgnoreWheelScroll(programmatic: boolean, opening: boolean): boolean {
  return programmatic || opening;
}

/** 只有当前分钟与快捷档完全相等时才高亮，不做四舍五入或就近匹配。 */
export function exactMinutePreset(minute: number, presets: readonly number[] = [0, 15, 30, 45]): number | null {
  return Number.isInteger(minute) && presets.includes(minute) ? minute : null;
}

/** 返回实际几何中心最接近目标位置的条目索引，避免假设每项像素高度恒定。 */
export function closestIndexToValue(values: readonly number[], target: number): number {
  if (!values.length) return 0;
  let closest = 0;
  let distance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < values.length; index += 1) {
    const nextDistance = Math.abs((values[index] ?? 0) - target);
    if (nextDistance < distance) {
      closest = index;
      distance = nextDistance;
    }
  }
  return closest;
}

export function formatChineseDate(date: Date): string {
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${date.getMonth() + 1}月${date.getDate()}日 ${weekdays[date.getDay()]} ${padDateTimePart(date.getHours())}:${padDateTimePart(date.getMinutes())}`;
}
