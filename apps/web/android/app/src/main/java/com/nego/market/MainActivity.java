package com.nego.market;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;

public class MainActivity extends BridgeActivity {
    private static final int MAX_SHARED_TEXT = 2048;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Capacitor 6 builds the bridge plugin registry inside super.onCreate().
        registerPlugin(ShareTargetPlugin.class);
        super.onCreate(savedInstanceState);
        handleShareIntent(getIntent());
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent);
    }

    private void handleShareIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        if (!"text/plain".equals(intent.getType())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null) return;
        text = text.trim();
        if (text.isEmpty()) return;
        if (text.length() > MAX_SHARED_TEXT) text = text.substring(0, MAX_SHARED_TEXT);

        PluginHandle handle = getBridge().getPlugin("ShareTarget");
        if (handle != null) {
            ShareTargetPlugin plugin = (ShareTargetPlugin) handle.getInstance();
            plugin.emitSharedText(text);
        } else {
            ShareTargetPlugin.queueSharedText(text);
        }
    }
}
