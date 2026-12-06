package com.ulevelp.redo;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NoteFileExportPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
