import { defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'

/**
 * Browsers refuse module scripts and `crossorigin` assets on pages opened straight from a folder
 * (file://). The build therefore emits one classic script, and this rewrites the tags to match,
 * so double-clicking dist/index.html works as well as serving it.
 */
function openFromFolder(): Plugin {
  return {
    name: 'open-from-folder',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      return html
        .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, '<script defer src="$1"></script>')
        .replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g, '<link rel="stylesheet" href="$1">')
    },
  }
}

// base './' so the built site works from any folder or static host
export default defineConfig({
  base: './',
  plugins: [react(), openFromFolder()],
  server: { port: 5173 },
  // one classic script so the app opens by double-click (file://): it cannot be split into chunks,
  // so the default 500 kB size warning does not apply
  build: { rollupOptions: { output: { format: 'iife' } }, chunkSizeWarningLimit: 900 },
  test: { include: ['src/**/*.test.ts'] },
})
