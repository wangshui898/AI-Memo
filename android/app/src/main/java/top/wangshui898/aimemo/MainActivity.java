package top.wangshui898.aimemo;

import android.os.Bundle;

import androidx.activity.EdgeToEdge;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // 自定义插件必须在 BridgeActivity.onCreate 创建 Bridge 之前注册。
        registerPlugin(SecureStoragePlugin.class);
        registerPlugin(NativeReminderPlugin.class);
        registerPlugin(SpeechRecognizerPlugin.class);
        registerPlugin(DynamicIconPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
