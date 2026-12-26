import type { IconStyle } from '@/native/iconBridge';
import defaultIcon from '@/assets/app-icons/default.png';
import brainIcon from '@/assets/app-icons/brain.png';
import glowIcon from '@/assets/app-icons/glow.png';

export const DEFAULT_APP_ICON_STYLE: IconStyle = 'brain';

export const APP_ICON_OPTIONS: Array<{ style: IconStyle; label: string; url: string }> = [
  { style: 'brain', label: '思维清单', url: brainIcon },
  { style: 'default', label: '蓝色备忘', url: defaultIcon },
  { style: 'glow', label: '霓虹日程', url: glowIcon },
];

export function appIconUrl(style: IconStyle): string {
  return APP_ICON_OPTIONS.find((item) => item.style === style)?.url ?? brainIcon;
}
