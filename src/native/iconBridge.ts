import { Capacitor, registerPlugin } from '@capacitor/core';

interface DynamicIconNative {
  setIcon(input: { style: IconStyle }): Promise<{ style: string }>;
}

export type IconStyle = 'default' | 'brain' | 'glow';
const native = registerPlugin<DynamicIconNative>('DynamicIcon');
const STYLE_STORAGE_KEY = 'aimemo.appIcon.style';

function readStyle(): IconStyle {
  if (typeof localStorage === 'undefined') return 'default';
  try {
    const saved = localStorage.getItem(STYLE_STORAGE_KEY);
    return saved === 'brain' || saved === 'glow' ? saved : 'default';
  } catch {
    return 'default';
  }
}

function writeStyle(style: IconStyle) {
  if (typeof localStorage === 'undefined') return;
  try { localStorage.setItem(STYLE_STORAGE_KEY, style); } catch { /* 仅影响预览，不影响系统图标切换 */ }
}

export const iconBridge = {
  isNative: Capacitor.isNativePlatform(),
  getStyle(): IconStyle {
    return readStyle();
  },
  async setIcon(style: IconStyle): Promise<void> {
    if (this.isNative) {
      await native.setIcon({ style });
    }
    writeStyle(style);
  },
};
