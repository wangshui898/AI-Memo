export const PRESET_CATEGORY_ICONS = [
  // 默认与工作
  '📁', '💼', '💻', '📚', '📝', '✅',
  '📅', '⏰', '🎯', '💡', '📞', '✉️',
  '🖥️', '⌨️', '🖨️', '📊', '📈', '📋',
  '📌', '📎', '🗂️', '🏢', '🕘', '🗓️',
  // 学习与科研
  '📖', '✏️', '🖊️', '🖍️', '🧠', '🧪',
  '🧬', '🧮', '📐', '📏', '🗺️', '🌐',
  '🏫', '🔭',
  // 生活与出行
  '🏠', '🛒', '💰', '🧾', '📦', '🛍️',
  '🏡', '🛋️', '🛏️', '🚿', '🧹', '🧺',
  '🧳', '🚌', '🚇', '🚲',
  '🍽️', '☕', '🚗', '✈️', '🏃', '💪',
  '🏥', '💊', '🎓', '🔬', '🎨', '🎮',
  '🎵', '🎬', '🎉', '❤️', '🌱', '⭐',
] as const;

export const DEFAULT_CATEGORY_ICON = '📁';
export const CATEGORY_CUSTOM_ICONS_SETTING_KEY = 'category.custom_icons.v1';
export const MAX_CUSTOM_CATEGORY_ICONS = 36;

const PRESET_ICON_SET = new Set<string>(PRESET_CATEGORY_ICONS);
const EMOJI_PATTERN = /\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\u{1F1E6}-\u{1F1FF}]|\u20E3/u;
const graphemeSegmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })
  : null;

/** 只接受一个完整 emoji 字素，支持变体选择符、国旗、肤色和 ZWJ 组合。 */
export function normalizeCustomCategoryIcon(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const segments: string[] = graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(trimmed), (item) => item.segment)
    : Array.from(trimmed);
  if (segments.length !== 1) return null;
  const icon = segments[0] as string;
  return EMOJI_PATTERN.test(icon) ? icon : null;
}

export function parseCustomCategoryIcons(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const icons: string[] = [];
    for (const value of parsed) {
      if (typeof value !== 'string') continue;
      const icon = normalizeCustomCategoryIcon(value);
      if (!icon || PRESET_ICON_SET.has(icon) || icons.includes(icon)) continue;
      icons.push(icon);
      if (icons.length >= MAX_CUSTOM_CATEGORY_ICONS) break;
    }
    return icons;
  } catch {
    return [];
  }
}

export type AddCustomCategoryIconResult =
  | { ok: true; icon: string; icons: string[] }
  | { ok: false; error: string };

export function addCustomCategoryIcon(existing: string[], value: string): AddCustomCategoryIconResult {
  const icon = normalizeCustomCategoryIcon(value);
  if (!icon) return { ok: false, error: '请输入一个有效的 emoji 图标，一次只能添加一个。' };
  if (PRESET_ICON_SET.has(icon) || existing.includes(icon)) {
    return { ok: false, error: '这个图标已经在列表中了。' };
  }
  if (existing.length >= MAX_CUSTOM_CATEGORY_ICONS) {
    return { ok: false, error: `最多可以收藏 ${MAX_CUSTOM_CATEGORY_ICONS} 个自定义图标。` };
  }
  // 新添加的收藏默认放在最前面，方便立即找到。
  return { ok: true, icon, icons: [icon, ...existing] };
}

export function removeCustomCategoryIcon(existing: string[], icon: string): string[] {
  return existing.filter((item) => item !== icon);
}
