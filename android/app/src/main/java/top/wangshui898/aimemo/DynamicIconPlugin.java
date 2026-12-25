package top.wangshui898.aimemo;

import android.content.ComponentName;
import android.content.pm.PackageManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DynamicIcon")
public class DynamicIconPlugin extends Plugin {
    private static final String DEFAULT_ALIAS = "top.wangshui898.aimemo.MainActivityDefault";
    private static final String ALT_ALIAS = "top.wangshui898.aimemo.MainActivityAlt";

    @PluginMethod
    public void setIcon(PluginCall call) {
        String style = call.getString("style", "default");
        boolean useAlt = "alt".equals(style);
        setAlias(DEFAULT_ALIAS, !useAlt);
        setAlias(ALT_ALIAS, useAlt);
        JSObject result = new JSObject();
        result.put("style", useAlt ? "alt" : "default");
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