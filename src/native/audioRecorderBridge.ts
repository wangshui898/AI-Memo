import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeAudioRecording {
  base64: string;
  mimeType: string;
  durationMs: number;
  autoStopped?: boolean;
}

interface AudioRecorderNative {
  start(options: { maxDurationSeconds: number }): Promise<void>;
  stop(): Promise<NativeAudioRecording>;
}

const native = registerPlugin<AudioRecorderNative>('AudioRecorder');

/** Android 原生 PCM→WAV 录音；数据只保存在内存，由 stop() 一次性交给 JS。 */
export const audioRecorderBridge = {
  isNative: Capacitor.isNativePlatform(),
  async start(options: { maxDurationSeconds: number }): Promise<void> {
    if (!this.isNative) throw new Error('语音输入仅在 Android 应用中可用。');
    await native.start({ maxDurationSeconds: options.maxDurationSeconds });
  },
  async stop(): Promise<NativeAudioRecording> {
    if (!this.isNative) throw new Error('语音输入仅在 Android 应用中可用。');
    const result = await native.stop();
    if (!result || typeof result.base64 !== 'string' || !result.base64) {
      throw new Error('没有录到声音，请重新录制。');
    }
    return {
      base64: result.base64,
      mimeType: typeof result.mimeType === 'string' ? result.mimeType : 'audio/wav',
      durationMs: typeof result.durationMs === 'number' ? result.durationMs : 0,
      autoStopped: result.autoStopped === true,
    };
  },
};
