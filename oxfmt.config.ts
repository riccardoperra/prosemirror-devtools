import base from '@riccardoperra/oxfmt-config'
import { defineConfig } from 'oxfmt'

import ignoredPaths from './tooling/ignored-paths.json' with { type: 'json' }

export default defineConfig({
  ...base,
  endOfLine: 'lf',
  sortImports: { sortSideEffects: false },
  ignorePatterns: [...ignoredPaths, 'pnpm-lock.yaml']
})
