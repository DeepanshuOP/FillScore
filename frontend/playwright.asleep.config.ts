import { defineConfig } from '@playwright/test'

/**
 * The demo while the API and the ml-service are stopped: only the site runs. By default both addresses lead to a server that takes a request
 * and never answers (e2e-asleep/sleeping-api.mjs), the harder of the two cases; `API_MODE=off` starts nothing there, so every connection is
 * refused. No database, no backend, no ml-service.
 *
 *   npm run test:asleep                                  builds the site against the dead address, then runs
 *   SKIP_BUILD=1 API_MODE=off npm run test:asleep        the same build again, with nothing listening
 */
const SITE = Number(process.env.ASLEEP_SITE_PORT ?? 3210)
const DEAD = Number(process.env.ASLEEP_API_PORT ?? 3211)
export const off = process.env.API_MODE === 'off'
const api = `http://127.0.0.1:${DEAD}`

export default defineConfig({
  testDir: './e2e-asleep',
  timeout: 60_000,
  expect: { timeout: 5_000 },   // "straight away": nothing on a demo page may take longer than this
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  metadata: { api, off },
  use: { baseURL: `http://localhost:${SITE}`, acceptDownloads: true, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: [
    ...(off ? [] : [{ name: 'sleeping-api', command: 'node e2e-asleep/sleeping-api.mjs', port: DEAD, env: { PORT: String(DEAD) }, reuseExistingServer: false }]),
    {
      name: 'site',
      command: process.env.SKIP_BUILD ? 'npm run start' : 'npm run build && npm run start',
      url: `http://localhost:${SITE}`,
      // NEXT_PUBLIC_API_URL is empty on purpose, as in playwright.config.ts: a developer's env file would point the browser at a real API
      env: { PORT: String(SITE), BACKEND_PROXY_URL: api, NEXT_PUBLIC_API_URL: '', NEXT_PUBLIC_ML_URL: api, NEXT_PUBLIC_SITE_URL: `http://localhost:${SITE}`, FILLSCORE_E2E: '' },
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
})
