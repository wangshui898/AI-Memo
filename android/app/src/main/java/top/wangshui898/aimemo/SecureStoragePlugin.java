package top.wangshui898.aimemo;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

import org.json.JSONObject;

@CapacitorPlugin(name = "SecureStorage")
public class SecureStoragePlugin extends Plugin {
    private static final String KEY_ALIAS = "ai_memo_secret_key";
    private static final String PREFS_NAME = "ai_memo_secure_storage";

    @PluginMethod
    public void get(PluginCall call) {
        try {
            String key = call.getString("key");
            if (key == null || key.isEmpty()) {
                call.reject("缺少 key 参数。");
                return;
            }
            String encrypted = prefs().getString(key, null);
            JSObject result = new JSObject();
            if (encrypted == null) {
                result.put("value", JSONObject.NULL);
            } else {
                result.put("value", decrypt(encrypted));
            }
            call.resolve(result);
        } catch (Exception error) {
            call.reject("读取安全存储失败。", error);
        }
    }

    @PluginMethod
    public void set(PluginCall call) {
        try {
            String key = call.getString("key");
            String value = call.getString("value");
            if (key == null || key.isEmpty() || value == null) {
                call.reject("缺少 key 或 value 参数。");
                return;
            }
            prefs().edit().putString(key, encrypt(value)).apply();
            call.resolve();
        } catch (Exception error) {
            call.reject("写入安全存储失败。", error);
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        try {
            String key = call.getString("key");
            if (key == null || key.isEmpty()) {
                call.reject("缺少 key 参数。");
                return;
            }
            prefs().edit().remove(key).apply();
            call.resolve();
        } catch (Exception error) {
            call.reject("删除安全存储失败。", error);
        }
    }

    private String encrypt(String plain) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, secretKey());
        byte[] iv = cipher.getIV();
        byte[] ciphertext = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(ciphertext, Base64.NO_WRAP);
    }

    private String decrypt(String payload) throws Exception {
        int separator = payload.indexOf(':');
        if (separator <= 0) {
            throw new IllegalStateException("安全存储数据格式损坏。");
        }
        byte[] iv = Base64.decode(payload.substring(0, separator), Base64.NO_WRAP);
        byte[] ciphertext = Base64.decode(payload.substring(separator + 1), Base64.NO_WRAP);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, secretKey(), new GCMParameterSpec(128, iv));
        return new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
    }

    private SecretKey secretKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (!keyStore.containsAlias(KEY_ALIAS)) {
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
             .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
             .setRandomizedEncryptionRequired(true)
             .build());
            generator.generateKey();
        }
        return (SecretKey) keyStore.getKey(KEY_ALIAS, null);
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }
}