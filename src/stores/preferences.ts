import { defineStore } from 'pinia';

export type ThemeMode = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'aimemo.preferences.v1';

interface PersistedPreferences {
  theme: ThemeMode;
  accent: string;
  navOrder: string[];
  hiddenNav: string[];
  onboardingDone: boolean;
}

const DEFAULTS: PersistedPreferences = {
  theme: 'system',
  accent: '#0f766e',
  navOrder: ['memo', 'assistant', 'alarm', 'settings'],
  hiddenNav: [],
  onboardingDone: false,
};

function read(): PersistedPreferences {
  if (typeof localStorage === 'undefined') {
    return DEFAULTS;
  }
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Partial<PersistedPreferences>;
    return { ...DEFAULTS, ...parsed };
  } catch {
    return DEFAULTS;
  }
}

export const usePreferencesStore = defineStore('preferences', {
  state: () => read(),
  actions: {
    persist() {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          theme: this.theme,
          accent: this.accent,
          navOrder: this.navOrder,
          hiddenNav: this.hiddenNav,
          onboardingDone: this.onboardingDone,
        }));
      }
      this.apply();
    },
    setTheme(theme: ThemeMode) {
      this.theme = theme;
      this.persist();
    },
    setAccent(color: string) {
      this.accent = color;
      this.persist();
    },
    setNavOrder(order: string[]) {
      this.navOrder = order;
      this.persist();
    },
    toggleNav(id: string) {
      const index = this.hiddenNav.indexOf(id);
      if (index >= 0) {
        this.hiddenNav.splice(index, 1);
      } else {
        this.hiddenNav.push(id);
      }
      this.persist();
    },
    resetNavigation() {
      this.navOrder = [...DEFAULTS.navOrder];
      this.hiddenNav = [];
      this.persist();
    },
    markOnboardingDone() {
      this.onboardingDone = true;
      this.persist();
    },
    apply() {
      if (typeof document === 'undefined') {
        return;
      }
      const root = document.documentElement;
      const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const dark = this.theme === 'dark' || (this.theme === 'system' && prefersDark);
      root.dataset.theme = dark ? 'dark' : 'light';
      root.style.setProperty('--color-brand', this.accent);
    },
  },
});