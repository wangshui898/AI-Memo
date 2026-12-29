import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FONT_SIZE_CATEGORIES,
  PREFERENCES_STORAGE_KEY,
  normalizeFontScale,
  normalizeFontSizes,
  usePreferencesStore,
} from '@/stores/preferences';

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

function styleFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) return styleFiles(full);
    return entry.name.endsWith('.vue') || entry.name.endsWith('.css') ? [full] : [];
  });
}

describe('typography preferences', () => {
  let storage: MemoryStorage;
  let cssVariables: Map<string, string>;

  beforeEach(() => {
    storage = new MemoryStorage();
    cssVariables = new Map();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('document', {
      documentElement: {
        dataset: {},
        style: { setProperty: (name: string, value: string) => cssVariables.set(name, value) },
      },
    });
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
      dispatchEvent: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('normalizes each category independently to safe 5-percent steps and fills legacy defaults', () => {
    expect(normalizeFontScale(undefined)).toBe(100);
    expect(normalizeFontScale(60)).toBe(85);
    expect(normalizeFontScale(112)).toBe(110);
    expect(normalizeFontScale(124)).toBe(125);
    expect(normalizeFontScale(160)).toBe(125);
    expect(normalizeFontSizes({ title: 120, body: '95', caption: 999 })).toEqual({
      title: 120,
      heading: 100,
      body: 95,
      control: 100,
      caption: 125,
    });
  });

  it('persists and applies all five category scales to the root CSS variables', () => {
    setActivePinia(createPinia());
    const preferences = usePreferencesStore();
    preferences.setFontSize('title', 115);
    preferences.setFontSize('body', 90);
    preferences.setFontSize('caption', 130);

    expect(cssVariables.get('--font-scale-title')).toBe('1.15');
    expect(cssVariables.get('--font-scale-body')).toBe('0.9');
    expect(cssVariables.get('--font-scale-caption')).toBe('1.25');
    expect(JSON.parse(storage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}')).toMatchObject({
      fontSizes: { title: 115, heading: 100, body: 90, control: 100, caption: 125 },
    });

    preferences.resetFontSizes();
    expect(FONT_SIZE_CATEGORIES.every((category) => preferences.fontSizes[category] === 100)).toBe(true);
    expect(FONT_SIZE_CATEGORIES.every((category) => cssVariables.get(`--font-scale-${category}`) === '1')).toBe(true);
  });

  it('routes every declared font size through one of the five categories and keeps text containers content-sized', () => {
    const files = styleFiles(resolve(process.cwd(), 'src'));
    const fonts = files.flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/font-size:\s*([^;}]+)/g)].map((match) => ({ file, value: match[1] ?? '' })));

    expect(fonts.length).toBeGreaterThan(300);
    expect(fonts.filter((item) => !/^calc\([^;]+var\(--font-scale-(title|heading|body|control|caption)\)\)/.test(item.value))).toEqual([]);
    expect(files.flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/\bfont:\s*\d+(?:\.\d+)?px/g)].map(() => file))).toEqual([]);

    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/\{([^{}]*)\}/g)) {
        const body = match[1] ?? '';
        if (!body.includes('font-size:')) continue;
        expect(body, `${file} 中带文字的字号容器不应写死 height`).not.toMatch(/(?<![-a-z])height:\s*\d+(?:\.\d+)?px/);
      }
    }

    const memoHome = readFileSync(resolve(process.cwd(), 'src/views/MemoHomeView.vue'), 'utf8');
    const topBar = readFileSync(resolve(process.cwd(), 'src/components/TopBar.vue'), 'utf8');
    const bottomNav = readFileSync(resolve(process.cwd(), 'src/components/BottomNav.vue'), 'utf8');
    expect(memoHome).toContain('min-width: 100px; min-height: 36px; height: auto;');
    expect(topBar).toContain('min-height: 44px;');
    expect(bottomNav).toContain('min-height: var(--bottom-nav-height);');
  });

  it('keeps the four appearance sections collapsed by default and includes settings typography in the font categories', () => {
    const panel = readFileSync(resolve(process.cwd(), 'src/components/AppearancePanel.vue'), 'utf8');
    const titles = [...panel.matchAll(/<span class="fold-copy"><strong>([^<]+)<\/strong>/g)].map((match) => match[1]);

    expect(titles).toEqual(['主题配置', '字体大小', '分类排序', '底部导航']);
    expect(panel.match(/<details class="appearance-fold glass-surface">/g)).toHaveLength(4);
    expect(panel).not.toMatch(/<details[^>]*\bopen\b/);
    expect(panel.indexOf('class="fold-chevron"')).toBeLessThan(panel.indexOf('class="fold-icon"'));
    expect(panel).toContain('页面大标题、详情标题和设置页标题');
    expect(panel).toContain('设置分组、弹窗标题和卡片主题');
    expect(panel).toContain('正文、段落和设置项名称');
    expect(panel).toContain('设置选项、按钮、输入和下拉菜单');
    expect(panel).toContain('设置说明、时间、状态和导航小字');
  });

  it('uses a smaller, coordinated default hierarchy for global pages and memo/note details', () => {
    const globalCss = readFileSync(resolve(process.cwd(), 'src/styles/main.css'), 'utf8');
    const memoDetail = readFileSync(resolve(process.cwd(), 'src/views/MemoDetailView.vue'), 'utf8');
    const noteDetail = readFileSync(resolve(process.cwd(), 'src/views/NoteDetailView.vue'), 'utf8');

    expect(globalCss).toContain('font-size: calc(14px * var(--font-scale-body));');
    expect(globalCss).toContain('.page-title { margin: 0 0 4px; font-size: calc(22px * var(--font-scale-title));');
    expect(memoDetail).toContain('.detail-header .page-title { margin: 0; font-size: calc(20px * var(--font-scale-title)); }');
    expect(memoDetail).toContain('font-size: calc(18px * var(--font-scale-title)); font-weight: 750;');
    expect(memoDetail).toContain('.content { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.68; font-size: calc(13px * var(--font-scale-body)); }');
    expect(noteDetail).toContain('.detail-header .page-title { margin: 0; font-size: calc(20px * var(--font-scale-title)); }');
    expect(noteDetail).toContain('font-size: calc(18px * var(--font-scale-title)); font-weight: 750;');
    expect(noteDetail).toContain('font-size: calc(13.5px * var(--font-scale-body)); line-height: 1.72;');
    expect(noteDetail).toContain('min-height: 136px;');
  });
});
