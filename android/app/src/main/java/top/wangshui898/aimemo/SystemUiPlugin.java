package top.wangshui898.aimemo;

import android.app.Activity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SystemUi")
public class SystemUiPlugin extends Plugin {
    @PluginMethod
    public void setTheme(PluginCall call) {
        String mode = call.getString("mode", "light");
        boolean dark = "dark".equals(mode);
        getBridge().executeOnMainThread(() -> {
            Activity activity = getActivity();
            if (activity instanceof MainActivity) {
                ((MainActivity) activity).applySystemBarStyle(dark);
            }
        });
        JSObject result = new JSObject();
        result.put("mode", dark ? "dark" : "light");
        call.resolve(result);
    }
}
