package top.wangshui898.aimemo;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;

@CapacitorPlugin(
    name = "SpeechRecognizer",
    permissions = @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
)
public class SpeechRecognizerPlugin extends Plugin {
    private static final long LISTEN_TIMEOUT_MS = 30_000L;
    private static final long STOP_FALLBACK_MS = 1_800L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile PluginCall pendingCall;
    private SpeechRecognizer recognizer;
    private Runnable timeoutRunnable;
    private String latestPartial = "";
    private boolean stopRequested = false;

    @PluginMethod
    public void listen(PluginCall call) {
        if (pendingCall != null) {
            call.reject("语音识别正在运行，请稍候或先结束本次聆听。");
            return;
        }
        pendingCall = call;
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphonePermissionCallback");
            return;
        }
        startRecognition(call);
    }

    @PermissionCallback
    private void microphonePermissionCallback(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            finishWithError(call, "需要麦克风权限才能语音输入，请在系统设置中允许本应用使用麦克风。");
            return;
        }
        startRecognition(call);
    }

    private void startRecognition(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            if (pendingCall != call) return;
            try {
                if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                    finishWithError(call, "当前手机没有可用的系统语音识别服务，请先在系统设置中启用语音输入或安装语音服务。");
                    return;
                }
                destroyRecognizer();
                latestPartial = "";
                stopRequested = false;
                recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                recognizer.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) {}
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}

                    @Override
                    public void onEndOfSpeech() {
                        if (pendingCall != call) return;
                        notifyListeners("speechEnd", new JSObject());
                    }

                    @Override
                    public void onPartialResults(Bundle partialResults) {
                        if (pendingCall != call) return;
                        String text = firstResult(partialResults);
                        if (text.isEmpty()) return;
                        latestPartial = text;
                        JSObject payload = new JSObject();
                        payload.put("text", text);
                        notifyListeners("partialResult", payload);
                    }

                    @Override public void onEvent(int eventType, Bundle params) {}

                    @Override
                    public void onError(int error) {
                        if (pendingCall != call) return;
                        if (stopRequested && !latestPartial.isEmpty()) {
                            resolveWithText(call, latestPartial);
                            return;
                        }
                        finishWithError(call, speechErrorMessage(error));
                    }

                    @Override
                    public void onResults(Bundle results) {
                        if (pendingCall != call) return;
                        String text = firstResult(results);
                        if (text.isEmpty() && !latestPartial.isEmpty()) text = latestPartial;
                        if (text.isEmpty()) {
                            finishWithError(call, "没有识别到说话内容，请再试一次。");
                            return;
                        }
                        resolveWithText(call, text);
                    }
                });
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN");
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "zh-CN");
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
                recognizer.startListening(intent);
                scheduleTimeout(call, LISTEN_TIMEOUT_MS);
            } catch (Exception error) {
                String detail = error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage();
                finishWithError(call, "无法启动语音识别：" + detail);
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        final PluginCall active = pendingCall;
        if (active == null) {
            call.resolve();
            return;
        }
        getBridge().executeOnMainThread(() -> {
            if (pendingCall != active) return;
            stopRequested = true;
            scheduleTimeout(active, STOP_FALLBACK_MS);
            if (recognizer != null) {
                try {
                    recognizer.stopListening();
                } catch (Exception ignored) {
                    // 超时兜底仍会用已有转写或明确失败收尾，避免 Promise 永久挂起。
                }
            }
        });
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        PluginCall call = pendingCall;
        if (call != null) finishWithError(call, "语音识别已取消。");
        else cleanup();
        super.handleOnDestroy();
    }

    private String firstResult(Bundle bundle) {
        if (bundle == null) return "";
        ArrayList<String> matches = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (matches == null) return "";
        for (String item : matches) {
            if (item != null && !item.trim().isEmpty()) return item.trim();
        }
        return "";
    }

    private void scheduleTimeout(PluginCall call, long delayMs) {
        clearTimeout();
        timeoutRunnable = () -> {
            if (pendingCall != call) return;
            String partial = latestPartial.trim();
            if (!partial.isEmpty()) resolveWithText(call, partial);
            else finishWithError(call, stopRequested ? "没有听清，请再试一次。" : "语音识别超时，请重试。");
        };
        mainHandler.postDelayed(timeoutRunnable, delayMs);
    }

    private void clearTimeout() {
        if (timeoutRunnable != null) {
            mainHandler.removeCallbacks(timeoutRunnable);
            timeoutRunnable = null;
        }
    }

    private void resolveWithText(PluginCall call, String text) {
        if (pendingCall != call) return;
        JSObject out = new JSObject();
        out.put("text", text.trim());
        call.resolve(out);
        cleanup();
    }

    private void finishWithError(PluginCall call, String message) {
        if (pendingCall != call) return;
        call.reject(message);
        cleanup();
    }

    private void cleanup() {
        clearTimeout();
        pendingCall = null;
        latestPartial = "";
        stopRequested = false;
        destroyRecognizer();
    }

    private void destroyRecognizer() {
        if (recognizer != null) {
            try {
                recognizer.destroy();
            } catch (Exception ignored) {
                // 某些厂商识别器在服务断开后 destroy 会抛异常，清理流程继续。
            }
            recognizer = null;
        }
    }

    private String speechErrorMessage(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_AUDIO:
                return "录音出现异常，请重试。";
            case SpeechRecognizer.ERROR_CLIENT:
                return "系统语音服务连接异常，请重试。";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "麦克风权限未开启，请在系统设置中允许本应用使用麦克风。";
            case SpeechRecognizer.ERROR_NETWORK:
                return "系统语音识别网络不可用，请检查网络后重试。";
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "系统语音识别网络超时，请检查网络后重试。";
            case SpeechRecognizer.ERROR_NO_MATCH:
                return "没有听清，请靠近麦克风再说一次。";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                return "系统语音识别正忙，请稍候再试。";
            case SpeechRecognizer.ERROR_SERVER:
                return "系统语音服务暂时不可用，请稍后重试。";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return "没有听到说话内容，请再试一次。";
            case 10:
                return "语音请求过于频繁，请稍候再试。";
            case 11:
                return "系统语音服务已断开，请检查语音输入设置后重试。";
            case 12:
                return "系统语音服务暂不支持中文识别，请检查语音输入语言设置。";
            case 13:
                return "系统语音服务的中文识别当前不可用，请检查语言包或网络。";
            default:
                return "语音识别失败（错误码 " + error + "），请确认系统语音服务已启用后重试。";
        }
    }
}
