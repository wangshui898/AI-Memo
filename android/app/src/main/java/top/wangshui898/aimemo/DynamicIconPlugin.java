package top.wangshui898.aimemo;

import android.content.ComponentName;
import android.content.pm.PackageManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.LinkedHashMap;
import java.util.Map;

@CapacitorPlugin(name = "DynamicIcon")
public class DynamicIconPlugin extends Plugin {
    private final Map<String, String> aliases = new LinkedHashMap<String, String>() {{
        put("default", "top.wangshui898.aimemo.MainActivityDefault");
        put("navy", "top.wangshui898.aimemo.MainActivityAlt");
        put("ocean", "top.wangshui898.aimemo.MainActivityIconOcean");
        put("mint", "top.wangshui898.aimemo.MainActivityIconMint");
        put("violet", "top.wangshui898.aimemo.MainActivityIconViolet");
        put("sunset", "top.wangshui898.aimemo.MainActivityIconSunset");
    }};

    @PluginMethod
    public void setIcon(PluginCall call) {
        String style = call.getString("style", "default");
        if (!aliases.containsKey(style)) style = "default";
        for (Map.Entry<String, String> entry : aliases.entrySet()) {
            setAlias(entry.getValue(), entry.getKey().equals(style));
        }
        JSObject result = new JSObject();
        result.put("style", style);
        call.resolve(result);
    }

    private void setAlias(String alias, boolean enabled) {
        ComponentName component = new ComponentName(getContext(), alias);
        getContext().getPackageManager().setComponentEnabledSetting(
            component,
            enabled ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP
        );
    }
}