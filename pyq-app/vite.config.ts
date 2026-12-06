import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'

const root = import.meta.dirname
const dist = path.join(root, 'dist')

/**
 * Browsers refuse module scripts and `crossorigin` assets on pages opened straight from a folder
 * (file://). The build therefore emits one classic script, and this rewrites the tags to match,
 * so double-clicking dist/index.html works as well as serving it.
 *
 * It also moves the app's stylesheet from <head> to just after the loading screen in <body>. A stylesheet in
 * <head> holds back all drawing until it has downloaded; placed after the loading screen, that screen (which
 * carries its own few rules) is drawn at once, and the scripts, being `defer`, still wait for the stylesheet,
 * so the app itself never shows unstyled.
 */
function openFromFolder(): Plugin {
  return {
    name: 'open-from-folder',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      let sheet = ''
      html = html
        // the same bytes on Windows and Linux, so the hashes in the Content-Security-Policy match on both
        .replace(/\r\n/g, '\n')
        .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, '<script defer src="$1"></script>')
        .replace(/[ \t]*<link rel="stylesheet" crossorigin href="([^"]+)">\n?/g, (_, href: string) => {
          sheet += `<link rel="stylesheet" href="${href}">`
          return ''
        })
      if (!sheet) throw new Error('open-from-folder: the build did not link a stylesheet from index.html')
      if (!html.includes('<div id="root">')) throw new Error('open-from-folder: index.html has no <div id="root">')
      // Vite rewrites the loading screen's <style> with its CSS tools, so its exact text (and with it the hash
      // the Content-Security-Policy allows) would change with their version. Put back the text as written.
      const inline = /<style>[\s\S]*?<\/style>/
      const written = withoutComments(fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n')).match(inline)
      if (!written || (html.match(/<style>/g) ?? []).length !== 1) throw new Error('open-from-folder: index.html must have exactly one inline <style>, the loading screen’s (and no comment that spells the tag)')
      return html.replace(inline, () => written[0]).replace('<div id="root">', sheet + '\n    <div id="root">')
    },
    // Vite puts back part of the source page after the step above, so on a checkout with Windows line
    // endings one "\r" survived. Strip them from the page as it is written.
    generateBundle(_, bundle) {
      const page = bundle['index.html']
      if (page && page.type === 'asset' && typeof page.source === 'string') page.source = page.source.replace(/\r\n/g, '\n')
    },
  }
}

/** a comment may mention a tag by name; only real tags count */
const withoutComments = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '')

const sha1 = (files: string[]) => {
  const hash = createHash('sha1')
  for (const f of files) hash.update(f).update(fs.readFileSync(path.join(dist, f)))
  return hash.digest('hex').slice(0, 12)
}
/** every file under dist/<dir>, as paths from dist with forward slashes, in a fixed order */
const list = (dir: string): string[] => {
  if (!fs.existsSync(path.join(dist, dir))) return []
  return fs
    .readdirSync(path.join(dist, dir), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? list(dir + '/' + e.name) : [dir + '/' + e.name]))
    .sort()
}

/**
 * After the build:
 * - drop the .json twins of the question banks from dist. The app loads the .js files; the .json copies in
 *   public/ are for tests and scripts, and shipping both doubled the download size of the data.
 * - stamp the service worker with this build's version, the list of files to keep for offline use, and a
 *   version for the scanned pages and figures (which changes only when one of them does).
 */
function leanAndOffline(): Plugin {
  return {
    name: 'lean-and-offline',
    apply: 'build',
    closeBundle() {
      for (const f of ['data/bank.json', 'data/options-bank.json']) fs.rmSync(path.join(dist, f), { force: true })
      const sw = path.join(dist, 'sw.js')
      if (!fs.existsSync(sw)) return
      const files = ['index.html', 'manifest.webmanifest', ...list('assets'), ...list('data'), ...list('icons')].filter((f) => fs.existsSync(path.join(dist, f)))
      const stamped = fs
        .readFileSync(sw, 'utf8')
        .replace("'__BUILD__'", JSON.stringify(sha1(files)))
        // the mock papers are kept the same way as the scans (as they are opened), so they share that version
        .replace("'__SCANS__'", JSON.stringify(sha1([...list('pages'), ...list('figures'), ...list('mock-papers')])))
        // the page is kept under the address it is opened at, './' (see sw.js)
        .replace('self.__PRECACHE__ || []', JSON.stringify(files.map((f) => (f === 'index.html' ? './' : './' + f))))
      if (/__BUILD__|__SCANS__|__PRECACHE__/.test(stamped)) throw new Error('lean-and-offline: public/sw.js is missing a placeholder the build fills in')
      fs.writeFileSync(sw, stamped)
    },
  }
}

/**
 * The hosted app runs under the Content-Security-Policy in vercel.json, which allows the one inline <script>
 * and <style> of index.html by their hashes. If either is edited and the policy is not, the browser would
 * refuse to run them on the live site only. So the build checks, and stops with the value to paste.
 */
function policyMatchesPage(): Plugin {
  return {
    name: 'policy-matches-page',
    apply: 'build',
    closeBundle() {
      const html = withoutComments(fs.readFileSync(path.join(dist, 'index.html'), 'utf8'))
      const config = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')) as { headers?: { headers: { key: string; value: string }[] }[] }
      const policy = (config.headers ?? []).flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy')?.value
      if (!policy) throw new Error('vercel.json has no Content-Security-Policy header')
      const missing: string[] = []
      for (const [tag, directive] of [['script', 'script-src'], ['style', 'style-src']] as const) {
        const allowed = policy.split(';').find((d) => d.trim().startsWith(directive + ' ')) ?? ''
        for (const m of html.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))) {
          const hash = `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`
          if (!allowed.includes(hash)) missing.push(`  ${directive} needs ${hash}  (the inline <${tag}> of index.html changed)`)
        }
      }
      // the mock papers (public/mock-papers/, from scripts/mock-build.mjs) run under the same policy, which allows no
      // inline code of theirs at all: their script, styles and fonts must be files of their own
      const papers: string[] = []
      for (const f of list('mock-papers').filter((f) => f.endsWith('.html'))) {
        const page = withoutComments(fs.readFileSync(path.join(dist, f), 'utf8'))
        const inline = [
          /<style[\s>]/.test(page) && 'a <style> element',
          [...page.matchAll(/<script([^>]*)>/g)].some((m) => !/\bsrc=/.test(m[1]) && !/type="application\/json"/.test(m[1])) && 'an inline <script>',
          /\sstyle="/.test(page) && 'a style="" attribute',
          /\son[a-z]+="/.test(page) && 'an on…="" attribute',
        ].filter(Boolean)
        if (inline.length) papers.push(`  ${f} has ${inline.join(' and ')}`)
      }
      if (papers.length) {
        throw new Error(
          'The mock papers would not run on the hosted site: its Content-Security-Policy refuses inline code.\n' +
            papers.join('\n') +
            '\nRebuild them with node scripts/mock-build.mjs (it writes their script and styles as files), then build again.',
        )
      }
      if (missing.length) {
        throw new Error(
          'vercel.json: the Content-Security-Policy no longer matches index.html, so the hosted app would not start.\n' +
            missing.join('\n') +
            '\nIn vercel.json, replace the old sha256 value in that part of the policy with the one above, then build again.',
        )
      }
    },
  }
}

// base './' so the built site works from any folder or static host
export default defineConfig({
  base: './',
  plugins: [react(), openFromFolder(), leanAndOffline(), policyMatchesPage()],
  server: { port: 5173 },
  // one classic script so the app opens by double-click (file://): it cannot be split into chunks,
  // so the default 500 kB size warning does not apply. The styles go in a file of their own rather than
  // inside that script: the browser fetches both at once, and the Content-Security-Policy can stay strict.
  build: { rollupOptions: { output: { format: 'iife' } }, cssCodeSplit: false, chunkSizeWarningLimit: 900 },
  test: { include: ['src/**/*.test.ts'] },
})
