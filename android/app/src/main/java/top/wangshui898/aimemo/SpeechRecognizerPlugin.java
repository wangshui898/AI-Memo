package top.wangshui898.aimemo;

import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;

@CapacitorPlugin(name = "SpeechRecognizer")
public class SpeechRecognizerPlugin extends Plugin {
    private PluginCall pendingCall;
    private SpeechRecognizer recognizer;

    @PluginMethod
    public void listen(PluginCall call) {
        if (pendingCall != null) {
            call.reject("语音识别已在运行。");
            return;
        }
        pendingCall = call;
        try {
            recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle params) {}
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rmsdB) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onPartialResults(Bundle partialResults) {}
                @Override public void onEvent(int eventType, Bundle params) {}
                @Override public void onError(int error) {
                    finishWithError(call, "语音识别失败，错误码 " + error + "，请检查麦克风权限。");
                }
                @Override public void onResults(Bundle results) {
                    ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    JSObject out = new JSObject();
                    out.put("text", matches != null && !matches.isEmpty() ? matches.get(0) : "");
                    call.resolve(out);
                    cleanup();
                }
            });
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN");
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            recognizer.startListening(intent);
        } catch (Exception error) {
            finishWithError(call, "无法启动语音识别：" + error.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (recognizer != null) {
            recognizer.stopListening();
        }
        call.resolve();
    }

    private void finishWithError(PluginCall call, String message) {
        call.reject(message);
        cleanup();
    }

    private void cleanup() {
        pendingCall = null;
        if (recognizer != null) {
            recognizer.destroy();
            recognizer = null;
        }
    }
}