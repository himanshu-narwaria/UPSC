import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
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

/**
 * After the build:
 * - drop the .json twins of the question banks from dist. The app loads the .js files; the .json copies in
 *   public/ are for tests and scripts, and shipping both doubled the download size of the data.
 * - stamp the service worker with this build's version and the list of files to keep for offline use.
 */
function leanAndOffline(): Plugin {
  return {
    name: 'lean-and-offline',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve(__dirname, 'dist')
      for (const f of ['data/bank.json', 'data/options-bank.json']) fs.rmSync(path.join(dist, f), { force: true })
      const list = (dir: string) => (fs.existsSync(path.join(dist, dir)) ? fs.readdirSync(path.join(dist, dir)).map((f) => `${dir}/${f}`) : [])
      const files = ['index.html', 'manifest.webmanifest', ...list('assets'), ...list('data'), ...list('icons')].filter((f) =>
        fs.existsSync(path.join(dist, f)),
      )
      const hash = createHash('sha1')
      for (const f of files) hash.update(f).update(fs.readFileSync(path.join(dist, f)))
      const sw = path.join(dist, 'sw.js')
      if (!fs.existsSync(sw)) return
      const precache = ['./', ...files.map((f) => './' + f)]
      fs.writeFileSync(
        sw,
        fs
          .readFileSync(sw, 'utf8')
          .replace("'__BUILD__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
          .replace('self.__PRECACHE__ || []', JSON.stringify(precache)),
      )
    },
  }
}

// base './' so the built site works from any folder or static host
export default defineConfig({
  base: './',
  plugins: [react(), openFromFolder(), leanAndOffline()],
  server: { port: 5173 },
  // one classic script so the app opens by double-click (file://): it cannot be split into chunks,
  // so the default 500 kB size warning does not apply
  build: { rollupOptions: { output: { format: 'iife' } }, chunkSizeWarningLimit: 900 },
  test: { include: ['src/**/*.test.ts'] },
})
