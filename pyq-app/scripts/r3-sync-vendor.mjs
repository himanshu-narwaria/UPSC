// Copies Supabase's own browser file from the installed package to public/vendor/supabase.js, where the app
// loads it from the first time someone signs in (see src/lib/cloud/supabaseBackend.ts).
// Run after changing the version of @supabase/supabase-js in package.json:  node scripts/r3-sync-vendor.mjs
// (`npx vitest run` fails with a message pointing here while the two differ.)
import fs from 'node:fs'
import path from 'node:path'

const from = path.join(process.cwd(), 'node_modules', '@supabase', 'supabase-js', 'dist', 'umd', 'supabase.js')
const to = path.join(process.cwd(), 'public', 'vendor', 'supabase.js')
fs.mkdirSync(path.dirname(to), { recursive: true })
fs.copyFileSync(from, to)
const version = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'node_modules', '@supabase', 'supabase-js', 'package.json'), 'utf8')).version
console.log(`public/vendor/supabase.js is now @supabase/supabase-js ${version} (${Math.round(fs.statSync(to).size / 1024)} kB)`)
