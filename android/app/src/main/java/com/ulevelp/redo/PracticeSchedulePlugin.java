package com.ulevelp.redo;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** M3-1a: opens the OS notification settings of this app. */
@CapacitorPlugin(name = "PracticeSchedule")
public class PracticeSchedulePlugin extends Plugin {
    @PluginMethod
    public void openSettings(PluginCall call) {
        String app = getContext().getPackageName();
        String channelId = call.getString("channelId");
        Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", app, null));
        Intent target = details;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            target = new Intent(channelId == null ? Settings.ACTION_APP_NOTIFICATION_SETTINGS : Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, app);
            if (channelId != null) target.putExtra(Settings.EXTRA_CHANNEL_ID, channelId);
        }
        try {
            getActivity().startActivity(target);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            try {
                getActivity().startActivity(details);
                call.resolve();
            } catch (ActivityNotFoundException fallback) {
                call.reject("Unable to open settings", fallback);
            }
        }
    }
}
