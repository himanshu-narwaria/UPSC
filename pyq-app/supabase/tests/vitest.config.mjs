// The database tests (src/lib/cloud/schema.pgtest.ts): supabase/schema.sql and access-test.sql run in an
// in-process Postgres. From pyq-app/:
//   npm install --no-save @electric-sql/pglite
//   npx vitest run --config supabase/tests/vitest.config.mjs
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  test: { include: ['src/lib/cloud/*.pgtest.ts'], testTimeout: 180_000, hookTimeout: 180_000 },
})
