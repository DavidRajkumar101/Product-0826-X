import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The API runs on :3000. Proxying keeps the browser same-origin in dev and
// gives Socket.IO a single websocket route to talk to.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://127.0.0.1:3000", changeOrigin: true },
      "/socket.io": { target: "http://127.0.0.1:3000", ws: true, changeOrigin: true },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react-router/") || id.includes("node_modules/react-router-dom/")) return "router";
          if (id.includes("node_modules/react/") || id.includes("node_modules/react-dom/") || id.includes("node_modules/scheduler/")) return "react-vendor";
        },
      },
    },
  },
});
