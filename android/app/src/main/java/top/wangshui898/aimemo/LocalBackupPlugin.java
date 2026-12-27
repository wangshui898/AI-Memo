package top.wangshui898.aimemo;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/** 将本地备份导出到系统“下载/AI-Memo”；新版 Android 使用 MediaStore，无需存储权限。 */
@CapacitorPlugin(name = "LocalBackup")
public class LocalBackupPlugin extends Plugin {
    @PluginMethod
    public void saveFile(PluginCall call) {
        String fileName = call.getString("fileName");
        String data = call.getString("dataBase64");
        String mimeType = call.getString("mimeType", "application/json");
        String directory = sanitizeDirectory(call.getString("directory", "AI-Memo"));
        if (fileName == null || fileName.trim().isEmpty() || data == null) {
            call.reject("缺少文件名或备份内容。");
            return;
        }
        byte[] bytes = Base64.decode(data, Base64.NO_WRAP);
        try {
            JSObject result;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) result = saveToDownloads(fileName, mimeType, bytes, directory);
            else result = saveToAppDocuments(fileName, mimeType, bytes, directory);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("保存本地备份失败：" + (error.getMessage() == null ? "未知错误" : error.getMessage()));
        }
    }

    private String sanitizeDirectory(String requested) {
        String value = requested == null ? "AI-Memo" : requested.replace('\\', '/').trim();
        StringBuilder clean = new StringBuilder();
        for (String part : value.split("/")) {
            String segment = part.trim();
            if (segment.isEmpty() || segment.equals(".") || segment.equals("..")) continue;
            segment = segment.replaceAll("[:*?\"<>|\\p{Cntrl}]", "_");
            if (segment.isEmpty()) continue;
            if (clean.length() > 0) clean.append('/');
            clean.append(segment);
        }
        String result = clean.toString();
        if (result.isEmpty()) result = "AI-Memo";
        return result.length() > 80 ? result.substring(0, 80) : result;
    }

    private JSObject saveToDownloads(String fileName, String mimeType, byte[] bytes, String directory) throws Exception {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + directory + "/");
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IllegalStateException("系统未返回下载文件位置");
        try (OutputStream output = resolver.openOutputStream(uri)) {
            if (output == null) throw new IllegalStateException("无法打开下载文件");
            output.write(bytes);
            output.flush();
        }
        ContentValues done = new ContentValues();
        done.put(MediaStore.MediaColumns.IS_PENDING, 0);
        resolver.update(uri, done, null, null);
        return new JSObject()
            .put("fileName", fileName)
            .put("path", "/storage/emulated/0/Download/" + directory + "/" + fileName)
            .put("uri", uri.toString());
    }

    private JSObject saveToAppDocuments(String fileName, String mimeType, byte[] bytes, String directory) throws Exception {
        File base = getContext().getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
        if (base == null) base = getContext().getFilesDir();
        File targetDirectory = new File(base, directory);
        if (!targetDirectory.exists() && !targetDirectory.mkdirs()) throw new IllegalStateException("无法创建备份目录");
        File target = new File(targetDirectory, fileName);
        try (FileOutputStream output = new FileOutputStream(target)) {
            output.write(bytes);
            output.flush();
        }
        return new JSObject().put("fileName", fileName).put("path", target.getAbsolutePath()).put("uri", Uri.fromFile(target).toString());
    }
}
