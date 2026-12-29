/**
 * Brings the finished Economy and Polity apps into this project, as start/subjects/economy and start/subjects/polity.
 *   in Economy-PYQ/economy-app:  npm run site     (builds both)
 *   in UPSC/pyq-app:             node start/copy-subjects.mjs
 *
 * They are written in folders of their own next to this one (Economy-PYQ and Polity-UPSC) and are on GitHub in
 * himanshu-narwaria/Economy-PYQ. Here are only the built files: never change them here.
 */
import fs from 'node:fs'
import path from 'node:path'

const from = path.join(import.meta.dirname, '../../../Economy-PYQ/economy-app/site')
const to = path.join(import.meta.dirname, 'subjects')

for (const name of ['economy', 'polity']) {
  const page = path.join(from, name, 'index.html')
  if (!fs.existsSync(page)) throw new Error(`There is no ${page}: run "npm run site" in Economy-PYQ/economy-app first.`)
  if (!fs.readFileSync(page, 'utf8').includes('<meta name="start-page" content="../index.html" />')) throw new Error(`${name} does not know its start page.`)
  fs.rmSync(path.join(to, name), { recursive: true, force: true })
  fs.cpSync(path.join(from, name), path.join(to, name), { recursive: true })
  console.log(`${name}: ${fs.readdirSync(path.join(to, name), { recursive: true }).length} files and folders copied`)
}
