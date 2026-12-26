import { Capacitor, registerPlugin } from '@capacitor/core';

type SystemUiMode = 'light' | 'dark';

interface SystemUiNative {
  setTheme(input: { mode: SystemUiMode }): Promise<{ mode: SystemUiMode }>;
}

const native = registerPlugin<SystemUiNative>('SystemUi');

export const systemUiBridge = {
  async setTheme(mode: SystemUiMode): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    await native.setTheme({ mode });
    // Native MainActivity already pads the WebView below the status bar. Avoid adding
    // CSS env(safe-area-inset-top) a second time once that native inset is active.
    document.documentElement.style.setProperty('--safe-top', '0px');
  },
};
