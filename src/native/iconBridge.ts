import { Capacitor, registerPlugin } from '@capacitor/core';
import { DEFAULT_APP_ICON_STYLE } from '@/constants/appIcons';

interface DynamicIconNative {
  setIcon(input: { style: IconStyle }): Promise<{ style: string }>;
}

export type IconStyle = 'default' | 'brain' | 'glow';
const native = registerPlugin<DynamicIconNative>('DynamicIcon');
export const APP_ICON_STORAGE_KEY = 'aimemo.appIcon.style';

function readStyle(): IconStyle {
  if (typeof localStorage === 'undefined') return DEFAULT_APP_ICON_STYLE;
  try {
    const saved = localStorage.getItem(APP_ICON_STORAGE_KEY);
    return saved === 'default' || saved === 'brain' || saved === 'glow' ? saved : DEFAULT_APP_ICON_STYLE;
  } catch {
    return DEFAULT_APP_ICON_STYLE;
  }
}

function writeStyle(style: IconStyle) {
  if (typeof localStorage === 'undefined') return;
  try {
    const previous = localStorage.getItem(APP_ICON_STORAGE_KEY);
    localStorage.setItem(APP_ICON_STORAGE_KEY, style);
    if (previous !== style && typeof window !== 'undefined') window.dispatchEvent(new Event('aimemo:config-changed'));
  } catch { /* 仅影响预览，不影响系统图标切换 */ }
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
  /** 启动时让原生桌面别名与当前选择一致；旧用户无选择时迁移到新默认“思维清单”。 */
  async syncNative(): Promise<void> {
    if (!this.isNative) return;
    const style = this.getStyle();
    await native.setIcon({ style });
    writeStyle(style);
  },
};
