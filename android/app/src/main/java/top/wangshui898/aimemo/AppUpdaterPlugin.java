package top.wangshui898.aimemo;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.TimeUnit;

import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

/** 原生更新传输与安装：绕开 WebView CORS，并以流式下载、SHA-256 和系统安装器完成升级。 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private static final int MAX_MANIFEST_BYTES = 1024 * 1024;
    private static final String UPDATE_DIR = "updates";
    private final OkHttpClient client = new OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .followRedirects(true)
        .followSslRedirects(true)
        .build();
    /** 更新清单只有几 KB，使用独立短超时；避免慢加速源拖住整次检查。 */
    private final OkHttpClient manifestClient = new OkHttpClient.Builder()
        .connectTimeout(4, TimeUnit.SECONDS)
        .readTimeout(7, TimeUnit.SECONDS)
        .writeTimeout(4, TimeUnit.SECONDS)
        .followRedirects(true)
        .followSslRedirects(true)
        .build();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean downloadInFlight = new AtomicBoolean(false);
    private volatile Call activeDownload;
    private volatile boolean downloadCancelled;

    private static boolean isHttpsUrl(String value) {
        return value != null && value.startsWith("https://");
    }

    private static long versionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
    }

    private static String bytesToHex(byte[] bytes) {
        StringBuilder builder = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) builder.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        return builder.toString();
    }

    private File updatesDirectory() throws IOException {
        File directory = new File(getContext().getCacheDir(), UPDATE_DIR);
        if (!directory.exists() && !directory.mkdirs()) throw new IOException("无法创建更新缓存目录。");
        return directory;
    }

    /** Capacitor 的原生桥线程由所有插件共享，网络回调与结果投递必须离开该线程。 */
    private void resolveOnMain(PluginCall call, JSObject result) {
        mainHandler.post(() -> call.resolve(result));
    }

    private void rejectOnMain(PluginCall call, String message) {
        mainHandler.post(() -> call.reject(message));
    }

    private void notifyProgress(JSObject progress) {
        mainHandler.post(() -> notifyListeners("downloadProgress", progress));
    }

    @PluginMethod
    public void getInstalledInfo(PluginCall call) {
        try {
            Context context = getContext();
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            JSObject result = new JSObject();
            result.put("versionName", info.versionName == null ? "1.0.0" : info.versionName);
            result.put("versionCode", versionCode(info));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("读取当前应用版本失败：" + (error.getMessage() == null ? "未知错误" : error.getMessage()));
        }
    }

    @PluginMethod
    public void fetchText(PluginCall call) {
        String url = call.getString("url");
        if (!isHttpsUrl(url)) {
            call.reject("更新地址无效。");
            return;
        }
        Request request = new Request.Builder()
            .url(url)
            .header("Accept", "application/json, text/plain, */*")
            .header("Cache-Control", "no-cache")
            .build();
        manifestClient.newCall(request).enqueue(new Callback() {
            @Override
            public void onFailure(Call networkCall, IOException error) {
                rejectOnMain(call, "读取更新清单失败：" + (error.getMessage() == null ? "网络错误" : error.getMessage()));
            }

            @Override
            public void onResponse(Call networkCall, Response response) {
                try (Response closed = response) {
                    if (!closed.isSuccessful()) {
                        rejectOnMain(call, "更新服务器返回 HTTP " + closed.code());
                        return;
                    }
                    ResponseBody body = closed.body();
                    if (body == null) {
                        rejectOnMain(call, "更新服务器返回空内容。");
                        return;
                    }
                    if (body.contentLength() > MAX_MANIFEST_BYTES) {
                        rejectOnMain(call, "更新清单文件过大。");
                        return;
                    }
                    String text = body.string();
                    if (text.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > MAX_MANIFEST_BYTES) {
                        rejectOnMain(call, "更新清单文件过大。");
                        return;
                    }
                    JSObject result = new JSObject();
                    result.put("body", text);
                    result.put("finalUrl", closed.request().url().toString());
                    resolveOnMain(call, result);
                } catch (Exception error) {
                    rejectOnMain(call, "读取更新清单失败：" + (error.getMessage() == null ? "网络错误" : error.getMessage()));
                }
            }
        });
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        String fileName = call.getString("fileName");
        String expectedSha256 = call.getString("expectedSha256");
        // JS 小于 2^31 的整数可能被桥接为 Integer；getLong 此时可能返回 null，optLong 可统一读取 Integer/Long/Double。
        long expectedSize = call.getData() == null ? 0L : call.getData().optLong("expectedSize", 0L);
        if (!isHttpsUrl(url) || fileName == null || !fileName.matches("[A-Za-z0-9._-]+\\.apk") || expectedSha256 == null || !expectedSha256.matches("[a-fA-F0-9]{64}") || expectedSize <= 0) {
            call.reject("下载参数无效。");
            return;
        }
        if (!downloadInFlight.compareAndSet(false, true)) {
            call.reject("已有更新正在下载，请稍候。");
            return;
        }
        final File part;
        final File target;
        try {
            File directory = updatesDirectory();
            File[] existing = directory.listFiles();
            if (existing != null) for (File file : existing) {
                if (file.isFile()) {
                    //noinspection ResultOfMethodCallIgnored
                    file.delete();
                }
            }
            target = new File(directory, fileName);
            part = new File(directory, fileName + ".part");
            Request request = new Request.Builder().url(url).header("Accept", "application/octet-stream").build();
            downloadCancelled = false;
            Call networkCall = client.newCall(request);
            activeDownload = networkCall;
            networkCall.enqueue(new Callback() {
                @Override
                public void onFailure(Call failedCall, IOException error) {
                    String message = downloadCancelled ? "下载已取消。" : "下载失败：" + (error.getMessage() == null ? "网络错误" : error.getMessage());
                    if (part.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        part.delete();
                    }
                    rejectOnMain(call, message);
                    if (activeDownload == failedCall) activeDownload = null;
                    downloadInFlight.set(false);
                    downloadCancelled = false;
                }

                @Override
                public void onResponse(Call completedCall, Response response) {
                    try (Response closed = response) {
                        if (!closed.isSuccessful()) throw new IOException("HTTP " + closed.code());
                        ResponseBody body = closed.body();
                        if (body == null) throw new IOException("响应没有文件内容");
                        long total = body.contentLength() > 0 ? body.contentLength() : expectedSize;
                        if (body.contentLength() > 0 && body.contentLength() != expectedSize) throw new IOException("安装包大小与更新清单不一致");
                        MessageDigest digest = MessageDigest.getInstance("SHA-256");
                        long downloaded = 0L;
                        long lastReportedBytes = 0L;
                        long lastReportedAt = 0L;
                        byte[] buffer = new byte[64 * 1024];
                        try (InputStream input = body.byteStream(); FileOutputStream output = new FileOutputStream(part)) {
                            int read;
                            while ((read = input.read(buffer)) != -1) {
                                if (downloadCancelled) throw new IOException("下载已取消");
                                output.write(buffer, 0, read);
                                digest.update(buffer, 0, read);
                                downloaded += read;
                                long now = System.currentTimeMillis();
                                if (downloaded - lastReportedBytes >= 256 * 1024 || now - lastReportedAt >= 300) {
                                    JSObject progress = new JSObject();
                                    progress.put("downloaded", downloaded);
                                    progress.put("total", total);
                                    progress.put("percent", total > 0 ? Math.min(100, Math.round(downloaded * 100d / total)) : 0);
                                    notifyProgress(progress);
                                    lastReportedBytes = downloaded;
                                    lastReportedAt = now;
                                }
                            }
                            output.flush();
                        }
                        if (downloaded != expectedSize) throw new IOException("下载文件大小不正确");
                        String actualSha256 = bytesToHex(digest.digest());
                        if (!actualSha256.equalsIgnoreCase(expectedSha256)) throw new IOException("安装包 SHA-256 校验失败");
                        if (target.exists() && !target.delete()) throw new IOException("无法替换旧安装包");
                        if (!part.renameTo(target)) throw new IOException("无法保存安装包");
                        JSObject progress = new JSObject();
                        progress.put("downloaded", downloaded);
                        progress.put("total", total);
                        progress.put("percent", 100);
                        notifyProgress(progress);
                        JSObject result = new JSObject();
                        result.put("path", target.getAbsolutePath());
                        result.put("fileName", fileName);
                        result.put("size", downloaded);
                        result.put("sha256", actualSha256);
                        resolveOnMain(call, result);
                    } catch (Exception error) {
                        if (part.exists()) {
                            //noinspection ResultOfMethodCallIgnored
                            part.delete();
                        }
                        String message = error.getMessage() == null ? "网络错误" : error.getMessage();
                        rejectOnMain(call, downloadCancelled ? "下载已取消。" : "下载失败：" + message);
                    } finally {
                        if (activeDownload == completedCall) activeDownload = null;
                        downloadInFlight.set(false);
                        downloadCancelled = false;
                    }
                }
            });
        } catch (Exception error) {
            activeDownload = null;
            downloadInFlight.set(false);
            downloadCancelled = false;
            call.reject("准备下载失败：" + (error.getMessage() == null ? "未知错误" : error.getMessage()));
        }
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        downloadCancelled = true;
        Call current = activeDownload;
        if (current != null) current.cancel();
        call.resolve();
    }

    @PluginMethod
    public void install(PluginCall call) {
        String path = call.getString("path");
        try {
            Context context = getContext();
            File directory = updatesDirectory().getCanonicalFile();
            File apk = new File(path == null ? "" : path).getCanonicalFile();
            if (!apk.getPath().startsWith(directory.getPath() + File.separator) || !apk.getName().endsWith(".apk") || !apk.isFile()) {
                call.reject("更新安装包不存在或路径无效。");
                return;
            }
            PackageManager manager = context.getPackageManager();
            PackageInfo archive = manager.getPackageArchiveInfo(apk.getAbsolutePath(), 0);
            if (archive == null || !context.getPackageName().equals(archive.packageName)) {
                call.reject("安装包与当前应用不匹配。");
                return;
            }
            PackageInfo installed = manager.getPackageInfo(context.getPackageName(), 0);
            if (versionCode(archive) <= versionCode(installed)) {
                call.reject("安装包版本不高于当前版本。");
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !manager.canRequestPackageInstalls()) {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.getPackageName()));
                settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                mainHandler.post(() -> {
                    try {
                        context.startActivity(settings);
                        JSObject result = new JSObject();
                        result.put("launched", false);
                        result.put("requiresPermission", true);
                        call.resolve(result);
                    } catch (Exception permissionError) {
                        call.reject("无法打开安装权限设置：" + (permissionError.getMessage() == null ? "未知错误" : permissionError.getMessage()));
                    }
                });
                return;
            }
            Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", apk);
            Intent installer = new Intent(Intent.ACTION_VIEW);
            installer.setDataAndType(uri, "application/vnd.android.package-archive");
            installer.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            Activity activity = getActivity();
            mainHandler.post(() -> {
                try {
                    context.startActivity(installer);
                    JSObject result = new JSObject();
                    result.put("launched", true);
                    result.put("requiresPermission", false);
                    call.resolve(result);
                    // 系统安装器会替换运行中的旧版本。主动清掉当前任务，避免返回后继续显示旧页面和旧版本状态。
                    if (activity != null && !activity.isFinishing()) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) activity.finishAndRemoveTask();
                        else activity.finishAffinity();
                    }
                } catch (Exception launchError) {
                    call.reject("无法打开系统安装器：" + (launchError.getMessage() == null ? "未知错误" : launchError.getMessage()));
                }
            });
        } catch (Exception error) {
            call.reject("无法打开系统安装器：" + (error.getMessage() == null ? "未知错误" : error.getMessage()));
        }
    }
}
