import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import App from "./App";
import { ThemeProvider } from "./lib/theme";
import { Theme } from "@astryxdesign/core/theme";
import { themes, defaultThemeSlug } from "../../../astryx-themes";
import { initHaptics } from "./components/motion";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "./styles.css";

void initHaptics();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <Theme theme={themes[defaultThemeSlug]}>
        <App />
      </Theme>
    </ThemeProvider>
  </StrictMode>,
);

if ("serviceWorker" in navigator && !Capacitor.isNativePlatform()) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
