import { defineStore } from 'pinia';
import { systemUiBridge } from '@/native/systemUiBridge';

export type ThemeMode = 'light' | 'dark' | 'system';
export type CardHeightMode = 'compact' | 'standard' | 'comfortable';
export type GlassRadiusMode = 'small' | 'medium' | 'large';
export type GlassBlurMode = 'light' | 'standard' | 'strong';
export type GlassOpacityMode = 'clear' | 'standard' | 'solid';
export const FONT_SIZE_CATEGORIES = ['title', 'heading', 'body', 'control', 'caption'] as const;
export type FontSizeCategory = typeof FONT_SIZE_CATEGORIES[number];
export type FontSizeSettings = Record<FontSizeCategory, number>;
export const FONT_SIZE_MIN = 85;
export const FONT_SIZE_MAX = 125;
export const FONT_SIZE_DEFAULT = 100;
export const FONT_SIZE_STEP = 5;

export function normalizeFontScale(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return FONT_SIZE_DEFAULT;
  const clamped = Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, numeric));
  return Math.round(clamped / FONT_SIZE_STEP) * FONT_SIZE_STEP;
}

export function normalizeFontSizes(value: unknown): FontSizeSettings {
  const source = value && typeof value === 'object' ? value as Partial<Record<FontSizeCategory, unknown>> : {};
  return {
    title: normalizeFontScale(source.title),
    heading: normalizeFontScale(source.heading),
    body: normalizeFontScale(source.body),
    control: normalizeFontScale(source.control),
    caption: normalizeFontScale(source.caption),
  };
}

export const PREFERENCES_STORAGE_KEY = 'aimemo.preferences.v2';

interface PersistedPreferences {
  theme: ThemeMode;
  accent: string;
  navOrder: string[];
  hiddenNav: string[];
  onboardingDone: boolean;
  avatar: string;
  categoryOrder: string[];
  hiddenCategories: string[];
  cardHeight: CardHeightMode;
  glassRadius: GlassRadiusMode;
  glassBlur: GlassBlurMode;
  glassOpacity: GlassOpacityMode;
  fontSizes: FontSizeSettings;
}

const DEFAULTS: PersistedPreferences = {
  theme: 'system', accent: '#4f8cff', navOrder: ['memo', 'assistant', 'alarm', 'notes'], hiddenNav: [], onboardingDone: false,
  avatar: 'preset:default', categoryOrder: [], hiddenCategories: [],
  cardHeight: 'standard', glassRadius: 'medium', glassBlur: 'standard', glassOpacity: 'standard',
  fontSizes: { title: 100, heading: 100, body: 100, control: 100, caption: 100 },
};

function defaultPreferences(): PersistedPreferences {
  return {
    ...DEFAULTS,
    navOrder: [...DEFAULTS.navOrder],
    hiddenNav: [...DEFAULTS.hiddenNav],
    categoryOrder: [...DEFAULTS.categoryOrder],
    hiddenCategories: [...DEFAULTS.hiddenCategories],
    fontSizes: { ...DEFAULTS.fontSizes },
  };
}

function read(): PersistedPreferences {
  if (typeof localStorage === 'undefined') return defaultPreferences();
  try {
    const stored = JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) || '{}') as Partial<PersistedPreferences>;
    return { ...defaultPreferences(), ...stored, fontSizes: normalizeFontSizes(stored.fontSizes) };
  }
  catch { return defaultPreferences(); }
}

/** 配置初始化时写回默认偏好；首次启动引导不属于用户配置，默认保留当前完成状态。 */
export function resetStoredPreferences(preserveOnboarding = true): void {
  if (typeof localStorage === 'undefined') return;
  let onboardingDone = false;
  if (preserveOnboarding) {
    try { onboardingDone = Boolean((JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) || '{}') as Partial<PersistedPreferences>).onboardingDone); }
    catch { onboardingDone = false; }
  }
  try {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ ...defaultPreferences(), onboardingDone }));
  } catch {
    try { localStorage.removeItem(PREFERENCES_STORAGE_KEY); } catch { /* 当前会话 reload 时会直接使用默认值 */ }
  }
}

const CARD_PADDING: Record<CardHeightMode, number> = { compact: 10, standard: 15, comfortable: 19 };
const CONTROL_HEIGHT: Record<CardHeightMode, number> = { compact: 62, standard: 74, comfortable: 86 };
const RADIUS: Record<GlassRadiusMode, number> = { small: 15, medium: 22, large: 29 };
const BLUR: Record<GlassBlurMode, number> = { light: 12, standard: 22, strong: 34 };
const OPACITY: Record<GlassOpacityMode, [number, number]> = { clear: [0.28, 0.46], standard: [0.42, 0.62], solid: [0.58, 0.78] };

export const usePreferencesStore = defineStore('preferences', {
  state: () => read(),
  actions: {
    persist() {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({
          theme: this.theme, accent: this.accent, navOrder: this.navOrder, hiddenNav: this.hiddenNav, onboardingDone: this.onboardingDone,
          avatar: this.avatar, categoryOrder: this.categoryOrder, hiddenCategories: this.hiddenCategories,
          cardHeight: this.cardHeight, glassRadius: this.glassRadius, glassBlur: this.glassBlur, glassOpacity: this.glassOpacity,
          fontSizes: { ...this.fontSizes },
        }));
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('aimemo:config-changed'));
      }
      this.apply();
    },
    setTheme(theme: ThemeMode) { this.theme = theme; this.persist(); },
    setAccent(color: string) { this.accent = color; this.persist(); },
    setAvatar(avatar: string) { this.avatar = avatar; this.persist(); },
    setNavOrder(order: string[]) { this.navOrder = order; this.persist(); },
    toggleNav(id: string) { const index = this.hiddenNav.indexOf(id); if (index >= 0) this.hiddenNav.splice(index, 1); else this.hiddenNav.push(id); this.persist(); },
    setCategoryOrder(order: string[]) { this.categoryOrder = order; this.persist(); },
    toggleCategory(id: string) { const index = this.hiddenCategories.indexOf(id); if (index >= 0) this.hiddenCategories.splice(index, 1); else this.hiddenCategories.push(id); this.persist(); },
    resetCategories() { this.categoryOrder = []; this.hiddenCategories = []; this.persist(); },
    resetNavigation() { this.navOrder = [...DEFAULTS.navOrder]; this.hiddenNav = []; this.persist(); },
    setCardHeight(value: CardHeightMode) { this.cardHeight = value; this.persist(); },
    setGlassRadius(value: GlassRadiusMode) { this.glassRadius = value; this.persist(); },
    setGlassBlur(value: GlassBlurMode) { this.glassBlur = value; this.persist(); },
    setGlassOpacity(value: GlassOpacityMode) { this.glassOpacity = value; this.persist(); },
    setFontSize(category: FontSizeCategory, value: number) { this.fontSizes = { ...this.fontSizes, [category]: normalizeFontScale(value) }; this.persist(); },
    resetFontSizes() { this.fontSizes = { ...DEFAULTS.fontSizes }; this.persist(); },
    resetAppearance() { this.theme = DEFAULTS.theme; this.accent = DEFAULTS.accent; this.cardHeight = DEFAULTS.cardHeight; this.glassRadius = DEFAULTS.glassRadius; this.glassBlur = DEFAULTS.glassBlur; this.glassOpacity = DEFAULTS.glassOpacity; this.fontSizes = { ...DEFAULTS.fontSizes }; this.persist(); },
    markOnboardingDone() { this.onboardingDone = true; this.persist(); },
    reloadFromStorage() { Object.assign(this, read()); this.apply(); },
    apply() {
      if (typeof document === 'undefined') return;
      const root = document.documentElement;
      const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const resolvedTheme = this.theme === 'dark' || (this.theme === 'system' && prefersDark) ? 'dark' : 'light';
      root.dataset.theme = resolvedTheme;
      void systemUiBridge.setTheme(resolvedTheme).catch(() => undefined);
      root.style.setProperty('--accent', this.accent);
      root.style.setProperty('--color-brand', this.accent);
      root.style.setProperty('--card-padding-y', `${CARD_PADDING[this.cardHeight]}px`);
      root.style.setProperty('--card-control-height', `${CONTROL_HEIGHT[this.cardHeight]}px`);
      root.style.setProperty('--glass-radius', `${RADIUS[this.glassRadius]}px`);
      root.style.setProperty('--glass-blur', `${BLUR[this.glassBlur]}px`);
      const [normal, strong] = OPACITY[this.glassOpacity];
      root.style.setProperty('--glass-opacity', String(normal));
      root.style.setProperty('--glass-opacity-strong', String(strong));
      for (const category of FONT_SIZE_CATEGORIES) {
        root.style.setProperty(`--font-scale-${category}`, String(this.fontSizes[category] / 100));
      }
    },
  },
});
