package com.ulevelp.redo;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@CapacitorPlugin(name = "NoteFileExport")
public class NoteFileExportPlugin extends Plugin {
    private final Map<String, byte[]> pendingExports = new ConcurrentHashMap<>();

    @PluginMethod
    public void save(PluginCall call) {
        String rawName = call.getString("name");
        String base64 = call.getString("base64");
        if (rawName == null || base64 == null) {
            call.reject("Missing file data");
            return;
        }
        String rawMime = call.getString("mime");
        String mime = (rawMime == null || rawMime.trim().isEmpty()) ? "application/octet-stream" : rawMime.trim();
        String name = sanitizeFileName(rawName);
        byte[] bytes;
        try {
            bytes = Base64.decode(base64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid base64 data", e);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            saveToDownloads(call, name, mime, bytes);
            return;
        }

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, name);
        String callbackId = call.getCallbackId();
        pendingExports.put(callbackId, bytes);
        try {
            startActivityForResult(call, intent, "handleCreateDocument");
        } catch (RuntimeException e) {
            pendingExports.remove(callbackId);
            call.reject("Unable to open document picker", e);
        }
    }

    private void saveToDownloads(PluginCall call, String name, String mime, byte[] bytes) {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, name);
        values.put(MediaStore.Downloads.MIME_TYPE, mime);
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.Downloads.IS_PENDING, 1);

        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) {
            call.reject("Unable to write document");
            return;
        }
        try {
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) {
                    throw new IOException("Unable to open output stream");
                }
                out.write(bytes);
                out.flush();
            }
            ContentValues ready = new ContentValues();
            ready.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(uri, ready, null, null);
            call.resolve();
        } catch (Exception e) {
            try {
                resolver.delete(uri, null, null);
            } catch (RuntimeException ignored) {
                // Best-effort cleanup of the pending MediaStore entry.
            }
            call.reject("Unable to write document", e);
        }
    }

    @ActivityCallback
    private void handleCreateDocument(PluginCall call, ActivityResult result) {
        byte[] bytes = pendingExports.remove(call.getCallbackId());
        if (bytes == null) {
            call.reject("Missing export payload");
            return;
        }
        if (result.getResultCode() != Activity.RESULT_OK
                || result.getData() == null
                || result.getData().getData() == null) {
            call.reject("Save cancelled");
            return;
        }
        Uri uri = result.getData().getData();
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri)) {
            if (out == null) {
                throw new IOException("Unable to open output stream");
            }
            out.write(bytes);
            out.flush();
            call.resolve();
        } catch (Exception e) {
            call.reject("Unable to write document", e);
        }
    }

    private static String sanitizeFileName(String rawName) {
        String cleaned = rawName.replace('\u0000', ' ').replace('/', '_').replace('\\', '_').trim();
        return cleaned.isEmpty() || ".".equals(cleaned) || "..".equals(cleaned) ? "document" : cleaned;
    }
}
