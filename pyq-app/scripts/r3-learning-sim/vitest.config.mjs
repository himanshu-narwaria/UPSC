// The 180-day simulations of the daily plan (slow: several minutes). Not part of `npm test`.
// Run from pyq-app/: npx vitest run --config scripts/r3-learning-sim/vitest.config.mjs
import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  test: { include: ['scripts/r3-learning-sim/**/*.test.ts'], testTimeout: 1_800_000 },
})
