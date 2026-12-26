import type { IconStyle } from '@/native/iconBridge';
import defaultIcon from '@/assets/app-icons/default.png';
import brainIcon from '@/assets/app-icons/brain.png';
import glowIcon from '@/assets/app-icons/glow.png';

export const APP_ICON_OPTIONS: Array<{ style: IconStyle; label: string; url: string }> = [
  { style: 'default', label: '默认图标', url: defaultIcon },
  { style: 'brain', label: '候选图标一', url: brainIcon },
  { style: 'glow', label: '候选图标二', url: glowIcon },
];

export function appIconUrl(style: IconStyle): string {
  return APP_ICON_OPTIONS.find((item) => item.style === style)?.url ?? defaultIcon;
}
