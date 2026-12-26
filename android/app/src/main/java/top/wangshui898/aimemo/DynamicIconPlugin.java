package top.wangshui898.aimemo;

import android.content.ComponentName;
import android.content.pm.PackageManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@CapacitorPlugin(name = "DynamicIcon")
public class DynamicIconPlugin extends Plugin {
    private static final String PACKAGE = "top.wangshui898.aimemo.";
    private final Map<String, String> activeAliases = new LinkedHashMap<String, String>() {{
        put("default", PACKAGE + "MainActivityDefault");
        put("brain", PACKAGE + "MainActivityAlt");
        put("glow", PACKAGE + "MainActivityIconOcean");
    }};
    // 旧版本图标入口保留在 Manifest 中用于升级兼容，但不再向界面暴露。
    private final List<String> legacyAliases = java.util.Arrays.asList(
        PACKAGE + "MainActivityIconMint",
        PACKAGE + "MainActivityIconViolet",
        PACKAGE + "MainActivityIconSunset"
    );

    @Override
    public void load() {
        super.load();
        migrateLegacySelection();
    }

    @PluginMethod
    public void setIcon(PluginCall call) {
        String style = call.getString("style", "default");
        if (!activeAliases.containsKey(style)) style = "default";
        for (Map.Entry<String, String> entry : activeAliases.entrySet()) {
            setAlias(entry.getValue(), entry.getKey().equals(style));
        }
        for (String alias : legacyAliases) setAlias(alias, false);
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

    private void migrateLegacySelection() {
        PackageManager manager = getContext().getPackageManager();
        boolean activeSelected = false;
        for (String alias : activeAliases.values()) {
            if (manager.getComponentEnabledSetting(new ComponentName(getContext(), alias)) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
                activeSelected = true;
                break;
            }
        }
        if (activeSelected) {
            for (String alias : legacyAliases) setAlias(alias, false);
            return;
        }
        boolean legacySelected = false;
        for (String alias : legacyAliases) {
            if (manager.getComponentEnabledSetting(new ComponentName(getContext(), alias)) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
                legacySelected = true;
                break;
            }
        }
        if (legacySelected) {
            for (Map.Entry<String, String> entry : activeAliases.entrySet()) {
                setAlias(entry.getValue(), entry.getKey().equals("default"));
            }
            for (String alias : legacyAliases) setAlias(alias, false);
        }
    }
}
