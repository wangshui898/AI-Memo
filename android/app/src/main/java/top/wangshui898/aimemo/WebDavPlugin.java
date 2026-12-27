package top.wangshui898.aimemo;

import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

import okhttp3.Credentials;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/** 原生 WebDAV 客户端：绕开 WebView CORS，支持 Basic Auth、目录创建、PROPFIND、PUT/MOVE/GET/DELETE。 */
@CapacitorPlugin(name = "WebDav")
public class WebDavPlugin extends Plugin {
    private static final String PROPFIND_DEPTH_0 = "<?xml version=\"1.0\"?><d:propfind xmlns:d=\"DAV:\"><d:prop><d:resourcetype/></d:prop></d:propfind>";
    private static final String PROPFIND_DEPTH_1 = "<?xml version=\"1.0\"?><d:propfind xmlns:d=\"DAV:\"><d:prop><d:resourcetype/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>";
    private final OkHttpClient client = new OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(45, TimeUnit.SECONDS)
        .followRedirects(true)
        .build();

    private Request.Builder requestBuilder(String url, JSObject config) {
        String username = config.getString("username", "");
        String password = config.getString("password", "");
        return new Request.Builder()
            .url(url)
            .header("Authorization", Credentials.basic(username, password, StandardCharsets.UTF_8));
    }

    private JSObject responseResult(Response response) throws IOException {
        byte[] bytes = response.body() == null ? new byte[0] : response.body().bytes();
        JSObject result = new JSObject();
        result.put("status", response.code());
        result.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
        JSObject headers = new JSObject();
        for (String name : response.headers().names()) headers.put(name, response.header(name));
        result.put("headers", headers);
        return result;
    }

    private JSObject execute(Request request) throws IOException {
        try (Response response = client.newCall(request).execute()) {
            return responseResult(response);
        }
    }

    private Request propfindRequest(String url, JSObject config, int depth) {
        String bodyXml = depth > 0 ? PROPFIND_DEPTH_1 : PROPFIND_DEPTH_0;
        RequestBody body = RequestBody.create(bodyXml.getBytes(StandardCharsets.UTF_8), MediaType.parse("application/xml; charset=utf-8"));
        return requestBuilder(url, config)
            .method("PROPFIND", body)
            .header("Depth", depth > 0 ? "1" : "0")
            .build();
    }

    @PluginMethod
    public void testConnection(PluginCall call) {
        JSObject config = call.getObject("config");
        String url = call.getString("url");
        if (config == null || url == null || url.trim().isEmpty()) {
            call.resolve(new JSObject().put("ok", false).put("message", "缺少 WebDAV 地址或配置").put("directoryCreated", false));
            return;
        }
        try {
            JSObject first = execute(propfindRequest(url, config, 0));
            int status = first.optInt("status", 0);
            if (status == 401 || status == 403) {
                call.resolve(new JSObject().put("ok", false).put("message", "认证失败，请检查用户名和密码").put("directoryCreated", false));
                return;
            }
            if (status == 404) {
                RequestBody empty = RequestBody.create(new byte[0], null);
                JSObject mkcol = execute(requestBuilder(url, config).method("MKCOL", empty).build());
                int mkStatus = mkcol.optInt("status", 0);
                if (!((mkStatus >= 200 && mkStatus < 300) || mkStatus == 405)) {
                    String hint = mkStatus == 409 ? "上级目录不存在" : "目录创建失败";
                    call.resolve(new JSObject().put("ok", false).put("message", hint + "（HTTP " + mkStatus + "）").put("directoryCreated", false));
                    return;
                }
                JSObject verify = execute(propfindRequest(url, config, 0));
                int verifyStatus = verify.optInt("status", 0);
                boolean ok = verifyStatus == 207 || (verifyStatus >= 200 && verifyStatus < 300);
                call.resolve(new JSObject().put("ok", ok).put("message", ok ? "连接成功，已创建远程备份目录" : "目录验证失败（HTTP " + verifyStatus + "）").put("directoryCreated", ok));
                return;
            }
            boolean ok = status == 207 || (status >= 200 && status < 300);
            call.resolve(new JSObject().put("ok", ok).put("message", ok ? "连接成功" : "服务器返回 HTTP " + status).put("directoryCreated", false));
        } catch (Exception error) {
            call.resolve(new JSObject().put("ok", false).put("message", error.getMessage() == null ? "连接失败" : error.getMessage()).put("directoryCreated", false));
        }
    }

    @PluginMethod
    public void listFiles(PluginCall call) {
        JSObject config = call.getObject("config");
        String url = call.getString("url");
        if (config == null || url == null) { call.reject("缺少列表参数"); return; }
        try { call.resolve(execute(propfindRequest(url, config, 1))); }
        catch (Exception error) { call.reject("读取目录失败：" + error.getMessage()); }
    }

    @PluginMethod
    public void putFile(PluginCall call) {
        JSObject config = call.getObject("config");
        String url = call.getString("url");
        String data = call.getString("data");
        if (config == null || url == null || data == null) { call.reject("缺少上传参数"); return; }
        try {
            MediaType type = MediaType.parse(call.getString("contentType", "application/json; charset=utf-8"));
            RequestBody body = RequestBody.create(Base64.decode(data, Base64.NO_WRAP), type);
            call.resolve(execute(requestBuilder(url, config).put(body).build()));
        } catch (Exception error) { call.reject("上传失败：" + error.getMessage()); }
    }

    @PluginMethod
    public void moveFile(PluginCall call) {
        JSObject config = call.getObject("config");
        String fromUrl = call.getString("fromUrl");
        String toUrl = call.getString("toUrl");
        if (config == null || fromUrl == null || toUrl == null) { call.reject("缺少 MOVE 参数"); return; }
        try {
            RequestBody empty = RequestBody.create(new byte[0], null);
            Request request = requestBuilder(fromUrl, config).method("MOVE", empty).header("Destination", toUrl).header("Overwrite", "T").build();
            call.resolve(execute(request));
        } catch (Exception error) { call.reject("MOVE 失败：" + error.getMessage()); }
    }

    @PluginMethod
    public void getFile(PluginCall call) {
        JSObject config = call.getObject("config");
        String url = call.getString("url");
        if (config == null || url == null) { call.reject("缺少下载参数"); return; }
        try { call.resolve(execute(requestBuilder(url, config).get().build())); }
        catch (Exception error) { call.reject("下载失败：" + error.getMessage()); }
    }

    @PluginMethod
    public void deleteFile(PluginCall call) {
        JSObject config = call.getObject("config");
        String url = call.getString("url");
        if (config == null || url == null) { call.reject("缺少删除参数"); return; }
        try { call.resolve(execute(requestBuilder(url, config).delete().build())); }
        catch (Exception error) { call.reject("删除失败：" + error.getMessage()); }
    }
}
