import { defineConfig } from '@playwright/test'

/**
 * Design v6 prototypes (order 2026-12-18, D3): smoke checks and the capture run (videos, screenshots, LCP and CLS) for /design-lab/v6.
 * Needs only the Next.js server: the prototypes read the PUBLIC demo routes of the hosted API through the app's /api rewrite (read-only
 * GETs, no credentials), so build with the proxy set first:
 *   NEXT_PUBLIC_API_URL= BACKEND_PROXY_URL=https://fillscore-api.onrender.com npm run build && npx playwright test -c playwright.v6.config.ts
 * (the empty NEXT_PUBLIC_API_URL makes the browser call the same-origin /api, which the build rewrites to the hosted API; without it
 * a local .env.local value would point the browser at a local backend.)
 * DESIGN_LAB=1 because a production build answers 404 for the lab otherwise (e2e/design-lab-guard.spec.ts proves that).
 * V6_OUT=<dir> turns on the capture spec (it writes .work/design-v6/ by default).
 */
const PORT = 3101
export default defineConfig({
  testDir: './e2e-v6',
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npm run start',
    url: `http://localhost:${PORT}/design-lab/v6`,
    env: { PORT: String(PORT), DESIGN_LAB: '1' },
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
