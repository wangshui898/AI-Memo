import { Capacitor, registerPlugin } from '@capacitor/core';

interface DynamicIconNative {
  setIcon(input: { style: 'default' | 'alt' }): Promise<{ style: string }>;
}

const native = registerPlugin<DynamicIconNative>('DynamicIcon');

export const iconBridge = {
  isNative: Capacitor.isNativePlatform(),
  async setIcon(style: 'default' | 'alt'): Promise<void> {
    if (this.isNative) {
      await native.setIcon({ style });
    }
  },
};