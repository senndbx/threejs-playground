import { defineConfig } from "vite";

// Settings recommended by Tauri: fixed port, don't clear Rust errors, ignore src-tauri.
export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 6000, // Rapier compat inlines its WASM (~4 MB)
  },
});
