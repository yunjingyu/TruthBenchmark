import { defineConfig } from 'vite'
import {fileURLToPath} from 'node:url'

// Web build: swap the Tauri IPC bindings for browser shims (web/shim/).
export default defineConfig({
  resolve: {
    alias: {
      '@tauri-apps/api/core': fileURLToPath(new URL('./web/shim/core.js', import.meta.url)),
      '@tauri-apps/api/event': fileURLToPath(new URL('./web/shim/event.js', import.meta.url)),
      '@tauri-apps/api/window': fileURLToPath(new URL('./web/shim/window.js', import.meta.url))
    }
  },
  build: {
    outDir: 'dist-linux',
    target: 'es2022'
  }
})