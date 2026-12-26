import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface SpeechRecognizerNative {
  listen(): Promise<{ text: string }>;
  stop(): Promise<void>;
  addListener(eventName: 'partialResult', listener: (event: { text: string }) => void): Promise<PluginListenerHandle>;
}

const native = registerPlugin<SpeechRecognizerNative>('SpeechRecognizer');

interface ActiveSpeechSession {
  stopRequested: boolean;
  text: string;
}

let activeSession: ActiveSpeechSession | null = null;

export const speechBridge = {
  isNative: Capacitor.isNativePlatform(),
  async listen(onPartial?: (text: string) => void): Promise<string> {
    if (!this.isNative) {
      throw new Error('语音输入仅在 Android 上可用。');
    }
    const session: ActiveSpeechSession = { stopRequested: false, text: '' };
    activeSession = session;
    let listener: PluginListenerHandle | null = null;
    try {
      listener = await native.addListener('partialResult', (event) => {
        if (typeof event.text === 'string' && event.text.trim()) {
          session.text = event.text;
          onPartial?.(event.text);
        }
      });
      // 用户可能在原生监听注册前就点按结束；此时不再启动一次新的录音。
      if (session.stopRequested) return session.text;
      const pending = native.listen();
      if (session.stopRequested) void native.stop();
      return (await pending).text;
    } finally {
      if (activeSession === session) activeSession = null;
      await listener?.remove();
    }
  },
  async stop(): Promise<void> {
    if (this.isNative) {
      if (activeSession) activeSession.stopRequested = true;
      await native.stop();
    }
  },
};
