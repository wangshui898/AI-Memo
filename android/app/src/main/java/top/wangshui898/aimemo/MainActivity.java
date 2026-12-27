package top.wangshui898.aimemo;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;

import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String LIGHT_STATUS_BAR_SURFACE = "#EEF4FF";
    private static final String DARK_STATUS_BAR_SURFACE = "#0F172A";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // 自定义插件必须在 BridgeActivity.onCreate 创建 Bridge 之前注册。
        registerPlugin(SecureStoragePlugin.class);
        registerPlugin(NativeReminderPlugin.class);
        registerPlugin(SpeechRecognizerPlugin.class);
        registerPlugin(AudioRecorderPlugin.class);
        registerPlugin(DynamicIconPlugin.class);
        registerPlugin(SystemUiPlugin.class);
        registerPlugin(WebDavPlugin.class);
        registerPlugin(LocalBackupPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        reserveStatusBarArea();
        applySystemBarStyle(false);
    }

    /**
     * Edge-to-edge keeps drawing behind the cutout, but scrolling content must start below
     * the status bar. Pad the native content root rather than relying on CSS env() alone,
     * which is inconsistent across Android WebView/OEM combinations.
     */
    private void reserveStatusBarArea() {
        View content = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
            Insets statusBars = windowInsets.getInsets(WindowInsetsCompat.Type.statusBars());
            Insets cutout = windowInsets.getInsets(WindowInsetsCompat.Type.displayCutout());
            int top = Math.max(statusBars.top, cutout.top);
            view.setPadding(view.getPaddingLeft(), top, view.getPaddingRight(), view.getPaddingBottom());
            return windowInsets;
        });
        ViewCompat.requestApplyInsets(content);
    }

    /** Called from JS whenever the resolved light/dark theme changes. */
    public void applySystemBarStyle(boolean dark) {
        Window window = getWindow();
        View decor = window.getDecorView();
        View content = findViewById(android.R.id.content);
        int surface = Color.parseColor(dark ? DARK_STATUS_BAR_SURFACE : LIGHT_STATUS_BAR_SURFACE);
        decor.setBackgroundColor(surface);
        content.setBackgroundColor(surface);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        controller.setAppearanceLightStatusBars(!dark);
        controller.setAppearanceLightNavigationBars(!dark);
    }
}
