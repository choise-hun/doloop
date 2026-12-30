package com.ulevelp.redo;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // LocalNotificationManager.NOTIFICATION_INTENT_KEY (@capacitor/local-notifications 8.3.2)
    private static final String NOTIFICATION_ID = "LocalNotificationId";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        dropReplayedNotification(savedInstanceState);
        registerPlugin(NoteFileExportPlugin.class);
        registerPlugin(PracticeSchedulePlugin.class);
        super.onCreate(savedInstanceState);
    }

    // The task keeps the intent of an old notification tap. Reopening it from Recents, or restoring
    // the activity after the process was killed, must not navigate again. Other intents are untouched.
    private void dropReplayedNotification(Bundle savedInstanceState) {
        Intent intent = getIntent();
        if (intent == null || !intent.hasExtra(NOTIFICATION_ID)) return;
        boolean fromHistory = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (!fromHistory && savedInstanceState == null) return;
        setIntent(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setClass(this, MainActivity.class));
    }
}
