import { Capacitor, registerPlugin } from '@capacitor/core';

interface DynamicIconNative {
  setIcon(input: { style: IconStyle }): Promise<{ style: string }>;
}

export type IconStyle = 'default' | 'navy' | 'ocean' | 'mint' | 'violet' | 'sunset';
const native = registerPlugin<DynamicIconNative>('DynamicIcon');

export const iconBridge = {
  isNative: Capacitor.isNativePlatform(),
  async setIcon(style: IconStyle): Promise<void> {
    if (this.isNative) {
      await native.setIcon({ style });
    }
  },
};