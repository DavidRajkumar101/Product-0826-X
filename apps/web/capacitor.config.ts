import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The web build (apps/web/dist) is packaged into a native Android shell.
 * The web app talks to the backend over HTTP; the native app resolves the API
 * origin at runtime (see src/lib/config.ts) so a physical device can point at
 * the dev machine's LAN address.
 */
const config: CapacitorConfig = {
  appId: "com.nego.market",
  appName: "nego",
  webDir: "dist",
  android: {
    allowMixedContent: true,
  },
};

export default config;
