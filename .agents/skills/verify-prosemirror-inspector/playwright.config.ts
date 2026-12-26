import { resolve } from 'node:path'

import { defineConfig } from '@playwright/test'

const root = resolve(import.meta.dirname, '../../..')
process.env.INSPECTOR_RUN_START ??= Date.now().toString()
const run = new Date(Number(process.env.INSPECTOR_RUN_START)).toISOString().replaceAll(':', '-')
const evidence = resolve(root, 'artifacts/inspector', run)

export default defineConfig({
  testDir: './checks',
  workers: 1,
  retries: 0,
  outputDir: evidence,
  reporter: [['list'], ['json', { outputFile: resolve(evidence, 'results.json') }]],
  use: {
    browserName: 'chromium',
    viewport: { width: 1440, height: 1100 },
    colorScheme: 'light',
    locale: 'en-US',
    timezoneId: 'UTC',
    trace: 'on',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
      : {}
  },
  webServer: {
    cwd: resolve(root, 'examples/standalone'),
    command: 'pnpm exec vite --host 127.0.0.1 --port 0 --strictPort',
    env: { NO_COLOR: '1', FORCE_COLOR: '0' },
    wait: { stdout: /http:\/\/127\.0\.0\.1:(?<inspector_port>\d+)\// },
    reuseExistingServer: false
  }
})
