/**
 * Makes the whole website in site/, from the app as it was just built in dist/:
 *   npm run site
 *
 *   index.html           the start page, where a subject is chosen (start/index.html)
 *   pyq.html             Prelims PYQ. All its other files stay where they always were (assets/, data/, pages/, sw.js), so
 *                        progress, saved links and the copies kept for offline use are the same as before the start page
 *   economy/, polity/    the two other apps, already built (start/copy-subjects.mjs)
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const root = path.join(import.meta.dirname, '..')
const dist = path.join(root, 'dist')
const site = path.join(root, 'site')
const subjects = path.join(import.meta.dirname, 'subjects')

/** The same bytes on Windows and Linux, so that the hashes in the Content-Security-Policy match on both. */
const readPage = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
/** Replaces text that must be there. */
const swap = (text, find, by, what) => {
  const out = text.replace(find, by)
  if (out === text) throw new Error(`start/build.mjs: ${what} was not found`)
  return out
}
const hash = (parts) => parts.reduce((h, p) => h.update(p), createHash('sha1')).digest('hex').slice(0, 12)
const filesIn = (folder) =>
  fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(site, path.join(e.parentPath, e.name)).replaceAll(path.sep, '/'))
    .sort()

fs.rmSync(site, { recursive: true, force: true })
fs.cpSync(dist, site, { recursive: true })
fs.cpSync(subjects, site, { recursive: true })
fs.cpSync(path.join(root, 'public/mock-papers/fonts'), path.join(site, 'fonts'), { recursive: true })

// Prelims PYQ, told where the start page is, so that it shows the way back to it
const pyq = swap(readPage(path.join(dist, 'index.html')), '<head>', '<head>\n    <meta name="start-page" content="index.html" />', 'the <head> of the app')
fs.writeFileSync(path.join(site, 'pyq.html'), pyq)

// the start page; its numbers come from the questions themselves
const load = (file) => {
  const window = {}
  new Function('window', fs.readFileSync(path.join(site, file), 'utf8'))(window)
  return Object.values(window)[0].questions
}
const byKind = (file) => {
  const all = load(file)
  return { upsc: all.filter((q) => q.kind === 'upsc').length, new: all.filter((q) => q.kind === 'new').length }
}
const count = {
  pyq: { upsc: load('data/bank.js').length, new: load('data/options-bank.js').length },
  economy: byKind('economy/data/bank.js'),
  polity: byKind('polity/data/bank.js'),
}
const start = readPage(path.join(import.meta.dirname, 'index.html')).replace(/\{\{(\w+)\.(\w+)\}\}/g, (_, app, what) => {
  if (!count[app]?.[what]) throw new Error(`The start page asks for ${app}.${what}, which the questions do not give.`)
  return count[app][what].toLocaleString('en-IN')
})
fs.writeFileSync(path.join(site, 'index.html'), start)

// the offline copy (public/sw.js) also keeps the start page and its fonts, and knows this version of the other subjects
const others = ['economy', 'polity'].flatMap((name) => filesIn(path.join(site, name)))
for (const file of others.filter((f) => f.endsWith('.html'))) fs.writeFileSync(path.join(site, file), readPage(path.join(site, file)))
const version = hash(others.flatMap((file) => [file, fs.readFileSync(path.join(site, file))]))
let worker = fs.readFileSync(path.join(site, 'sw.js'), 'utf8')
worker = swap(worker, /const VERSION = "(\w+)"/, (_, build) => `const VERSION = "${hash([build, start, pyq])}"`, 'VERSION in sw.js')
worker = swap(worker, /const PRECACHE = (\[.*\])/, (_, list) => `const PRECACHE = ${JSON.stringify([...JSON.parse(list), './pyq.html', ...filesIn(path.join(site, 'fonts')).map((f) => './' + f)])}`, 'PRECACHE in sw.js')
worker = swap(worker, "'__SUBJECTS__'", JSON.stringify(version), 'SUBJECTS_VERSION in sw.js')
fs.writeFileSync(path.join(site, 'sw.js'), worker)

// Online, vercel.json allows only the inline <script> and <style> whose hashes it lists. Stop here if one is missing: the
// page would not work on the website, and nowhere else would that show.
const rules = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'))
const policy = rules.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy').value
const missing = []
for (const page of ['index.html', 'pyq.html', 'economy/index.html', 'polity/index.html']) {
  const html = readPage(path.join(site, page)).replace(/<!--[\s\S]*?-->/g, '')
  for (const [, tag, code] of html.matchAll(/<(script|style)>([\s\S]*?)<\/\1>/g)) {
    const allowed = policy.split(';').find((d) => d.trim().startsWith(tag + '-src ')) ?? ''
    const value = `'sha256-${createHash('sha256').update(code).digest('base64')}'`
    if (!allowed.includes(value)) missing.push(`  ${tag}-src needs ${value}  (${page})`)
  }
}
if (missing.length) throw new Error('vercel.json: the Content-Security-Policy does not allow these parts of the website:\n' + missing.join('\n'))

console.log('Website written to site/', count)
