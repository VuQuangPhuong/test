package vn.vtp.nativebridge;

import android.Manifest;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.LinkedHashSet;

@CapacitorPlugin(
    name = "VtpNative",
    permissions = { @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE }) }
)
public class VtpNativePlugin extends Plugin {

    private static final String FOLDER = "VTPScanner";

    @PluginMethod
    public void composeEmail(PluginCall call) {
        try {
            ArrayList<Uri> uris = new ArrayList<>();
            JSArray files = call.getArray("files", new JSArray());
            for (int i = 0; i < files.length(); i++) {
                uris.add(
                    FileProvider.getUriForFile(
                        getContext(),
                        getContext().getPackageName() + ".fileprovider",
                        new File(Uri.parse(files.getString(i)).getPath())
                    )
                );
            }

            // Ứng dụng mail = ứng dụng nhận được liên kết mailto: và cũng nhận được file đính kèm
            PackageManager pm = getContext().getPackageManager();
            LinkedHashSet<String> packages = new LinkedHashSet<>();
            for (ResolveInfo info : pm.queryIntentActivities(new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:a@example.com")), 0)) {
                packages.add(info.activityInfo.packageName);
            }
            ArrayList<Intent> targets = new ArrayList<>();
            for (String name : packages) {
                Intent target = mailIntent(call, uris).setPackage(name);
                if (target.resolveActivity(pm) != null) targets.add(target);
            }

            JSObject result = new JSObject();
            result.put("opened", !targets.isEmpty());
            if (targets.size() == 1) {
                getActivity().startActivity(targets.get(0));
            } else if (targets.size() > 1) {
                Intent chooser = Intent.createChooser(targets.remove(0), "Gửi email bằng");
                chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, targets.toArray(new Intent[0]));
                getActivity().startActivity(chooser);
            }
            call.resolve(result);
        } catch (Exception e) {
            call.reject(e.getLocalizedMessage(), e);
        }
    }

    private Intent mailIntent(PluginCall call, ArrayList<Uri> uris) {
        Intent intent = new Intent(uris.size() > 1 ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND);
        String mime = uris.size() == 1 ? getContext().getContentResolver().getType(uris.get(0)) : null;
        intent.setType(mime != null ? mime : "*/*");
        intent.putExtra(Intent.EXTRA_SUBJECT, call.getString("subject", ""));
        intent.putExtra(Intent.EXTRA_TEXT, call.getString("body", ""));
        if (uris.size() > 1) {
            intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
        } else if (uris.size() == 1) {
            intent.putExtra(Intent.EXTRA_STREAM, uris.get(0));
        }
        if (!uris.isEmpty()) {
            ClipData clip = ClipData.newRawUri("", uris.get(0));
            for (int i = 1; i < uris.size(); i++) clip.addItem(new ClipData.Item(uris.get(i)));
            intent.setClipData(clip);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        }
        return intent;
    }

    @PluginMethod
    public void saveToDownloads(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "storageCallback");
            return;
        }
        save(call);
    }

    @PermissionCallback
    private void storageCallback(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) {
            save(call);
        } else {
            call.reject("Chưa được cấp quyền lưu file");
        }
    }

    private void save(PluginCall call) {
        String path = call.getString("file");
        String name = call.getString("name");
        String mime = call.getString("mime", "application/octet-stream");
        if (path == null || name == null) {
            call.reject("Thiếu file hoặc tên file");
            return;
        }
        File source = new File(Uri.parse(path).getPath());
        execute(() -> {
            try {
                String saved = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? saveWithMediaStore(source, name, mime)
                    : saveLegacy(source, name, mime);
                JSObject result = new JSObject();
                result.put("location", "Download/" + FOLDER + "/" + saved);
                call.resolve(result);
            } catch (Exception e) {
                call.reject(e.getLocalizedMessage(), e);
            }
        });
    }

    private String saveWithMediaStore(File source, String name, String mime) throws IOException {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw new IOException("MediaStore cần Android 10");
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("Không tạo được file trong Download");
        try {
            try (InputStream in = new FileInputStream(source); OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IOException("Không ghi được file trong Download");
                copy(in, out);
            }
        } catch (IOException e) {
            resolver.delete(uri, null, null);
            throw e;
        }
        values.clear();
        values.put(MediaStore.MediaColumns.IS_PENDING, 0);
        resolver.update(uri, values, null, null);
        // Trùng tên thì Android tự thêm " (1)"; đọc lại tên thật để báo đúng cho người dùng
        try (
            android.database.Cursor c = resolver.query(
                uri,
                new String[] { MediaStore.MediaColumns.DISPLAY_NAME },
                null,
                null,
                null
            )
        ) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        }
        return name;
    }

    private String saveLegacy(File source, String name, String mime) throws IOException {
        File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Không tạo được thư mục " + dir);
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String ext = dot > 0 ? name.substring(dot) : "";
        File target = new File(dir, name);
        for (int i = 1; target.exists(); i++) target = new File(dir, base + " (" + i + ")" + ext);
        try (InputStream in = new FileInputStream(source); OutputStream out = new FileOutputStream(target)) {
            copy(in, out);
        }
        MediaScannerConnection.scanFile(getContext(), new String[] { target.getPath() }, new String[] { mime }, null);
        return target.getName();
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[65536];
        int n;
        while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
    }
}
