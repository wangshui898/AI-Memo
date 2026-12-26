import { SPEECH_PROVIDER_PRESETS, providerForModelRecord } from '@/constants/modelPresets';
import type { SqliteDriver } from '@/database';
import { getSecret } from '@/security';
import { DefaultModelService } from './modelService';
import { DefaultSettingsService } from './settingsService';

export const SPEECH_SETTINGS_KEY = 'speech.input.settings.v1';
export type SpeechLanguage = 'zh' | 'en' | 'auto';
export type SpeechMaxDuration = 30 | 60 | 120;

export interface SpeechSettings {
  language: SpeechLanguage;
  maxDurationSeconds: SpeechMaxDuration;
}

export interface AudioRecordingInput {
  base64: string;
  mimeType: string;
  durationMs: number;
}

export interface SpeechAvailability {
  available: boolean;
  reason: string | null;
  modelId: string | null;
  modelName: string | null;
  configuredMaxDurationSeconds: SpeechMaxDuration;
  /** 当前语音模型真正允许的单次录音上限，可能小于用户配置值。 */
  maxDurationSeconds: number;
  supportsLanguage: boolean;
}

export const DEFAULT_SPEECH_SETTINGS: SpeechSettings = { language: 'zh', maxDurationSeconds: 60 };
const DURATIONS: SpeechMaxDuration[] = [30, 60, 120];
const LANGUAGES: SpeechLanguage[] = ['zh', 'en', 'auto'];
const MAX_AUDIO_BASE64_CHARS = 16 * 1024 * 1024;

export function parseSpeechSettings(raw: string | null | undefined): SpeechSettings {
  if (!raw) return { ...DEFAULT_SPEECH_SETTINGS };
  try {
    const value = JSON.parse(raw) as Partial<SpeechSettings>;
    return {
      language: LANGUAGES.includes(value.language as SpeechLanguage) ? value.language as SpeechLanguage : DEFAULT_SPEECH_SETTINGS.language,
      maxDurationSeconds: DURATIONS.includes(Number(value.maxDurationSeconds) as SpeechMaxDuration)
        ? Number(value.maxDurationSeconds) as SpeechMaxDuration
        : DEFAULT_SPEECH_SETTINGS.maxDurationSeconds,
    };
  } catch {
    return { ...DEFAULT_SPEECH_SETTINGS };
  }
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function audioFilename(mimeType: string): string {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes('wav')) return 'recording.wav';
  if (normalized.includes('mpeg') || normalized.includes('mp3')) return 'recording.mp3';
  if (normalized.includes('webm')) return 'recording.webm';
  if (normalized.includes('ogg')) return 'recording.ogg';
  return 'recording.audio';
}

function responseErrorDetail(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: unknown } | string; message?: unknown };
    const detail = typeof parsed.error === 'string'
      ? parsed.error
      : typeof parsed.error?.message === 'string'
        ? parsed.error.message
        : typeof parsed.message === 'string'
          ? parsed.message
          : '';
    return detail.replace(/\s+/g, ' ').trim().slice(0, 180);
  } catch {
    return '';
  }
}

/**
 * 语音输入服务：只负责把一次性内存录音转成文字，不属于智能体。
 * 音频不会写入 SQLite、设置、备份或日志；识别文本由调用方按普通消息处理。
 */
export class SpeechInputService {
  private readonly models: DefaultModelService;
  private readonly settings: DefaultSettingsService;

  constructor(driver: SqliteDriver) {
    this.models = new DefaultModelService(driver);
    this.settings = new DefaultSettingsService(driver);
  }

  async getSettings(): Promise<SpeechSettings> {
    return parseSpeechSettings(await this.settings.get(SPEECH_SETTINGS_KEY));
  }

  async saveSettings(input: Partial<SpeechSettings>): Promise<SpeechSettings> {
    const current = await this.getSettings();
    const language = input.language ?? current.language;
    const maxDurationSeconds = Number(input.maxDurationSeconds ?? current.maxDurationSeconds) as SpeechMaxDuration;
    if (!LANGUAGES.includes(language)) throw new Error('不支持的语音识别语言。');
    if (!DURATIONS.includes(maxDurationSeconds)) throw new Error('单次录音时长只能是 30、60 或 120 秒。');
    const next: SpeechSettings = { language, maxDurationSeconds };
    await this.settings.set(SPEECH_SETTINGS_KEY, JSON.stringify(next));
    return next;
  }

  async availability(): Promise<SpeechAvailability> {
    const settings = await this.getSettings();
    const speechModels = await this.models.list('speech');
    const enabled = speechModels.filter((model) => model.isEnabled === 1);
    const model = enabled.find((item) => item.isDefault === 1) ?? enabled[0] ?? null;
    const base = {
      modelId: model?.id ?? null,
      modelName: model?.modelName ?? null,
      configuredMaxDurationSeconds: settings.maxDurationSeconds,
      supportsLanguage: true,
    };
    if (!model) {
      return {
        ...base,
        available: false,
        reason: '尚未配置语音识别模型，语音识别已在全局禁用，当前仅可使用键盘输入。请在 设置 → 模型配置 → 语音识别模型 中添加并启用。',
        maxDurationSeconds: settings.maxDurationSeconds,
      };
    }
    const preset = providerForModelRecord(model, SPEECH_PROVIDER_PRESETS);
    const capabilities = preset?.speech;
    const maxDurationSeconds = Math.min(settings.maxDurationSeconds, capabilities?.maxAudioSeconds ?? settings.maxDurationSeconds);
    const supportsLanguage = capabilities?.supportsLanguage ?? true;
    if (!(await this.models.hasApiKey(model.id))) {
      return {
        ...base,
        available: false,
        supportsLanguage,
        reason: `语音识别模型「${model.name}」尚未配置 API Key，语音识别已在全局禁用，当前仅可使用键盘输入。请在模型配置中补全密钥。`,
        maxDurationSeconds,
      };
    }
    return { ...base, available: true, supportsLanguage, reason: null, maxDurationSeconds };
  }

  async transcribe(recording: AudioRecordingInput): Promise<string> {
    const availability = await this.availability();
    if (!availability.available || !availability.modelId) {
      throw new Error(availability.reason || '语音识别服务暂不可用。');
    }
    const model = await this.models.findById(availability.modelId);
    if (!model || model.purpose !== 'speech' || model.isEnabled !== 1) {
      throw new Error('语音识别模型已不可用，请重新选择。');
    }
    const base64 = recording.base64?.trim() ?? '';
    if (!base64) throw new Error('录音内容为空，请重新录制。');
    if (base64.length > MAX_AUDIO_BASE64_CHARS) throw new Error('录音文件过大，请缩短录音时长。');
    if (Number.isFinite(recording.durationMs) && recording.durationMs > availability.maxDurationSeconds * 1000 + 1500) {
      throw new Error(`当前语音模型单次最长支持 ${availability.maxDurationSeconds} 秒，请缩短录音。`);
    }
    const apiKey = await getSecret(`model_api_key:${model.id}`);
    if (!apiKey) throw new Error('语音识别模型尚未配置 API Key。');

    const mimeType = recording.mimeType?.trim() || 'audio/wav';
    let bytes: Uint8Array<ArrayBuffer> | null = null;
    let form: FormData | null = null;
    try {
      try {
        bytes = decodeBase64(base64);
      } catch {
        throw new Error('录音数据损坏，请重新录制。');
      }
      if (!bytes.length) throw new Error('录音内容为空，请重新录制。');
      form = new FormData();
      form.append('file', new Blob([bytes], { type: mimeType }), audioFilename(mimeType));
      form.append('model', model.modelName);
      const preset = providerForModelRecord(model, SPEECH_PROVIDER_PRESETS);
      const supportsLanguage = preset?.speech?.supportsLanguage ?? true;
      const supportsResponseFormat = preset?.speech?.supportsResponseFormat ?? true;
      const settings = await this.getSettings();
      if (supportsLanguage && settings.language !== 'auto') form.append('language', settings.language);
      if (supportsResponseFormat) form.append('response_format', 'json');

      const controller = new AbortController();
      const timeoutMs = Math.min(180_000, Math.max(15_000, model.timeout ?? 60_000));
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        let response: Response;
        let raw: string;
        try {
          response = await fetch(`${model.baseUrl.trim().replace(/\/+$/, '')}/audio/transcriptions`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}` },
            body: form,
            cache: 'no-store',
            signal: controller.signal,
          });
          raw = await response.text();
        } catch (error) {
          if (controller.signal.aborted) throw new Error(`语音识别请求超时（${Math.round(timeoutMs / 1000)} 秒），请检查网络后重试。`);
          throw new Error(`无法连接语音识别服务：${error instanceof Error ? error.message : '网络错误'}`);
        }
        if (!response.ok) {
          const prefix = response.status === 401 || response.status === 403
            ? 'API Key 无效或没有语音模型权限'
            : response.status === 404
              ? '接口或模型不存在，请检查 Base URL 与具体模型'
              : response.status === 413
                ? '录音超过服务大小限制'
                : response.status === 429
                  ? '请求过于频繁或额度不足'
                  : '服务返回错误';
          const detail = responseErrorDetail(raw);
          throw new Error(`语音识别失败（HTTP ${response.status}，${prefix}）${detail ? `：${detail}` : '。'}`);
        }
        let payload: { text?: unknown; output_text?: unknown };
        try {
          payload = JSON.parse(raw) as { text?: unknown; output_text?: unknown };
        } catch {
          throw new Error('语音识别服务返回了无法解析的内容。');
        }
        const text = typeof payload.text === 'string'
          ? payload.text
          : typeof payload.output_text === 'string' ? payload.output_text : '';
        const clean = text.trim();
        if (!clean) throw new Error('没有识别到说话内容，请靠近麦克风再试一次。');
        return clean;
      } finally {
        clearTimeout(timer);
      }
    } finally {
      // 临时音频只在本次调用栈中存在；及时断开引用，不进入任何持久化路径。
      form = null;
      if (bytes) bytes.fill(0);
      bytes = null;
    }
  }
}
