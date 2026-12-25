import { Capacitor, registerPlugin } from '@capacitor/core';

interface SpeechRecognizerNative {
  listen(): Promise<{ text: string }>;
  stop(): Promise<void>;
}

const native = registerPlugin<SpeechRecognizerNative>('SpeechRecognizer');

export const speechBridge = {
  isNative: Capacitor.isNativePlatform(),
  async listen(): Promise<string> {
    if (!this.isNative) {
      throw new Error('语音输入仅在 Android 上可用。');
    }
    return (await native.listen()).text;
  },
  async stop(): Promise<void> {
    if (this.isNative) {
      await native.stop();
    }
  },
};