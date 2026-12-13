package com.nego.market;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Minimal Capacitor 6 text-share receiver with one-shot cold-start delivery. */
@CapacitorPlugin(name = "ShareTarget")
public class ShareTargetPlugin extends Plugin {
    private static long nextShareId;
    private static long pendingShareId;
    private static String pendingText;

    public static synchronized long queueSharedText(String text) {
        pendingShareId = ++nextShareId;
        pendingText = text;
        return pendingShareId;
    }

    private static synchronized JSObject takeSharedText() {
        JSObject result = new JSObject();
        result.put("id", pendingShareId);
        result.put("text", pendingText);
        pendingShareId = 0;
        pendingText = null;
        return result;
    }

    public void emitSharedText(String text) {
        // Queue first even when listeners exist. JS acknowledges a delivered
        // event through getSharedText(); if notify loses a removal race, the
        // next cold read can still recover the share instead of dropping it.
        long shareId = queueSharedText(text);
        if (hasListeners("sharedText")) {
            JSObject data = new JSObject();
            data.put("id", shareId);
            data.put("text", text);
            notifyListeners("sharedText", data);
        }
    }

    @PluginMethod
    public void getSharedText(PluginCall call) {
        call.resolve(takeSharedText());
    }
}
