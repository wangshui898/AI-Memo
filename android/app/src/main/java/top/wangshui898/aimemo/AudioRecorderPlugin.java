package top.wangshui898.aimemo;

import android.Manifest;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.SystemClock;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * 应用内临时录音插件：AudioRecord(PCM 16bit/16kHz/mono) 在内存中采集，
 * stop() 时一次性封装为 WAV 并返回 base64。全程不创建音频文件。
 */
@CapacitorPlugin(
    name = "AudioRecorder",
    permissions = @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
)
public class AudioRecorderPlugin extends Plugin {
    private static final int SAMPLE_RATE = 16000;
    private static final int CHANNEL_MASK = AudioFormat.CHANNEL_IN_MONO;
    private static final int ENCODING = AudioFormat.ENCODING_PCM_16BIT;
    private static final int BYTES_PER_SECOND = SAMPLE_RATE * 2;
    private static final int MIN_CAPTURE_BUFFER_BYTES = 3200;

    private final Object stateLock = new Object();
    private AudioRecord activeRecorder;
    private Thread captureThread;
    private ByteArrayOutputStream pcmData;
    private boolean sessionActive;
    private volatile boolean stopRequested;
    private volatile boolean autoStopped;
    private volatile String captureError;
    private long captureStartedAt;
    private int maxDurationSeconds;

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphonePermissionCallback");
            return;
        }
        startRecording(call);
    }

    @PermissionCallback
    private void microphonePermissionCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            startRecording(call);
        } else {
            call.reject("未授予麦克风权限，无法录音。请在系统设置中允许本应用使用麦克风。");
        }
    }

    private void startRecording(PluginCall call) {
        AudioRecord recorder = null;
        try {
            synchronized (stateLock) {
                if (sessionActive && activeRecorder != null) {
                    call.reject("正在录音，请先结束当前录音。");
                    return;
                }
                // 上一次达到原生时长上限后留下的缓冲，只在下一次开始时清理。
                if (sessionActive) discardSessionLocked();
            }

            Integer requested = call.getInt("maxDurationSeconds", 60);
            int maxSeconds = Math.max(1, Math.min(300, requested == null ? 60 : requested));
            int minBuffer = AudioRecord.getMinBufferSize(SAMPLE_RATE, CHANNEL_MASK, ENCODING);
            if (minBuffer <= 0) {
                call.reject("当前设备的录音组件不支持所需音频格式。");
                return;
            }
            int bufferSize = Math.max(minBuffer, MIN_CAPTURE_BUFFER_BYTES);
            recorder = new AudioRecord(MediaRecorder.AudioSource.MIC, SAMPLE_RATE, CHANNEL_MASK, ENCODING, bufferSize);
            if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
                recorder.release();
                call.reject("无法初始化麦克风，请检查是否被其他应用占用。");
                return;
            }
            recorder.startRecording();
            if (recorder.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                recorder.release();
                call.reject("麦克风没有开始录音，请重试。");
                return;
            }

            final AudioRecord captureRecorder = recorder;
            synchronized (stateLock) {
                activeRecorder = captureRecorder;
                pcmData = new ByteArrayOutputStream(65536);
                stopRequested = false;
                autoStopped = false;
                captureError = null;
                captureStartedAt = SystemClock.elapsedRealtime();
                maxDurationSeconds = maxSeconds;
                sessionActive = true;
                Thread thread = new Thread(() -> captureLoop(captureRecorder), "aimemo-audio-recorder");
                thread.setDaemon(true);
                captureThread = thread;
                thread.start();
            }
            recorder = null;
            call.resolve();
        } catch (SecurityException error) {
            call.reject("没有麦克风权限，无法录音。");
        } catch (Exception error) {
            if (recorder != null) {
                try {
                    recorder.release();
                } catch (Exception ignored) {
                    // 初始化失败后的清理不覆盖原始错误。
                }
            }
            synchronized (stateLock) {
                discardSessionLocked();
            }
            call.reject("无法开始录音：" + safeMessage(error));
        }
    }

    private void captureLoop(AudioRecord recorder) {
        String error = null;
        byte[] buffer = new byte[MIN_CAPTURE_BUFFER_BYTES];
        try {
            while (!stopRequested) {
                int read = recorder.read(buffer, 0, buffer.length);
                if (read > 0) {
                    synchronized (stateLock) {
                        if (pcmData != null) pcmData.write(buffer, 0, read);
                    }
                } else if (read < 0 && !stopRequested) {
                    error = "录音设备读取失败（" + read + "）。";
                    break;
                }
                long elapsed = SystemClock.elapsedRealtime() - captureStartedAt;
                if (elapsed >= maxDurationSeconds * 1000L) {
                    autoStopped = true;
                    break;
                }
            }
        } catch (Exception exception) {
            if (!stopRequested) error = safeMessage(exception);
        } finally {
            try {
                if (recorder.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) recorder.stop();
            } catch (Exception ignored) {
                // stop() 可能已从调用线程停止录音，这里只负责兜底释放。
            }
            try {
                recorder.release();
            } catch (Exception ignored) {
                // 已释放时再次释放不应影响 stop() 返回。
            }
            synchronized (stateLock) {
                if (activeRecorder == recorder) activeRecorder = null;
                if (error != null) captureError = error;
                stateLock.notifyAll();
            }
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        AudioRecord recorder;
        Thread thread;
        ByteArrayOutputStream pcm;
        long startedAt;
        int maxSeconds;
        synchronized (stateLock) {
            if (!sessionActive) {
                call.reject("当前没有正在进行的录音。");
                return;
            }
            stopRequested = true;
            recorder = activeRecorder;
            thread = captureThread;
            pcm = pcmData;
            startedAt = captureStartedAt;
            maxSeconds = maxDurationSeconds;
        }

        if (recorder != null) {
            try {
                recorder.stop();
            } catch (Exception ignored) {
                // captureLoop 会继续完成 stop/release。
            }
        }
        if (thread != null && thread != Thread.currentThread()) {
            try {
                thread.join(3000L);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                call.reject("结束录音被中断，请重试。");
                return;
            }
        }

        byte[] rawPcm;
        synchronized (stateLock) {
            if (thread != null && thread.isAlive()) {
                call.reject("录音设备仍在结束，请稍后重试。");
                return;
            }
            if (captureError != null) {
                String error = captureError;
                discardSessionLocked();
                call.reject("录音失败：" + error);
                return;
            }
            rawPcm = pcm == null ? new byte[0] : pcm.toByteArray();
            discardSessionLocked();
        }
        if (rawPcm.length == 0) {
            call.reject("没有录到声音，请重新录制。");
            return;
        }

        byte[] wav = null;
        try {
            wav = buildWav(rawPcm);
            String base64 = Base64.encodeToString(wav, Base64.NO_WRAP);
            long elapsed = Math.max(0L, SystemClock.elapsedRealtime() - startedAt);
            long actualDuration = rawPcm.length * 1000L / BYTES_PER_SECOND;
            long duration = Math.min(Math.min(elapsed, actualDuration > 0 ? actualDuration : elapsed), maxSeconds * 1000L);
            JSObject result = new JSObject();
            result.put("base64", base64);
            result.put("mimeType", "audio/wav");
            result.put("durationMs", duration);
            result.put("autoStopped", autoStopped);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("无法封装录音：" + safeMessage(error));
        } finally {
            Arrays.fill(rawPcm, (byte) 0);
            if (wav != null) Arrays.fill(wav, (byte) 0);
        }
    }

    private byte[] buildWav(byte[] pcm) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream(44 + pcm.length);
        output.write("RIFF".getBytes(StandardCharsets.US_ASCII));
        writeLittleEndianInt(output, 36 + pcm.length);
        output.write("WAVE".getBytes(StandardCharsets.US_ASCII));
        output.write("fmt ".getBytes(StandardCharsets.US_ASCII));
        writeLittleEndianInt(output, 16);
        writeLittleEndianShort(output, 1);
        writeLittleEndianShort(output, 1);
        writeLittleEndianInt(output, SAMPLE_RATE);
        writeLittleEndianInt(output, BYTES_PER_SECOND);
        writeLittleEndianShort(output, 2);
        writeLittleEndianShort(output, 16);
        output.write("data".getBytes(StandardCharsets.US_ASCII));
        writeLittleEndianInt(output, pcm.length);
        output.write(pcm, 0, pcm.length);
        return output.toByteArray();
    }

    private void writeLittleEndianInt(ByteArrayOutputStream output, int value) {
        output.write(value & 0xff);
        output.write((value >> 8) & 0xff);
        output.write((value >> 16) & 0xff);
        output.write((value >> 24) & 0xff);
    }

    private void writeLittleEndianShort(ByteArrayOutputStream output, int value) {
        output.write(value & 0xff);
        output.write((value >> 8) & 0xff);
    }

    private void discardSessionLocked() {
        sessionActive = false;
        stopRequested = false;
        activeRecorder = null;
        captureThread = null;
        if (pcmData != null) {
            pcmData.reset();
            pcmData = null;
        }
    }

    private String safeMessage(Exception error) {
        String message = error.getMessage();
        return message == null || message.trim().isEmpty() ? error.getClass().getSimpleName() : message;
    }

    @Override
    protected void handleOnDestroy() {
        AudioRecord recorder;
        synchronized (stateLock) {
            stopRequested = true;
            recorder = activeRecorder;
        }
        if (recorder != null) {
            try {
                recorder.stop();
            } catch (Exception ignored) {
                // captureLoop 的 finally 会释放 AudioRecord。
            }
        }
        synchronized (stateLock) {
            discardSessionLocked();
        }
        super.handleOnDestroy();
    }
}
