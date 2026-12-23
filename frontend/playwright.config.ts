import { defineConfig } from '@playwright/test'
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { API, ML, PORTS, SITE, e2eBackendEnv } from './e2e/env'

/**
 * Browser tests (3a G3). Everything is local and secret-free:
 *  - MongoDB: a CI service container (CI=true, port 27017) or a throwaway local mongod (port 27018, temp dbpath).
 *  - backend :3001 and ml-service :8000 and the frontend production build :3000 (e2e/env.ts moves them by E2E_*_PORT).
 *  - global-setup seeds the demo users, and refuses any non-local MONGODB_URI.
 * Platform facts: https://playwright.dev/docs/test-webserver (webServer array, url/port, cwd, env).
 */
const isCI = !!process.env.CI
const mongoPort = Number(process.env.E2E_MONGO_PORT ?? (isCI ? 27017 : 27018))
const mongoUri = `mongodb://127.0.0.1:${mongoPort}/fillscore_e2e`
const root = resolve(__dirname, '..')
// mongod: E2E_MONGOD, else any mongod on PATH, else whatever binary mongodb-memory-server cached.
function findMongod(): string {
  if (process.env.E2E_MONGOD) return process.env.E2E_MONGOD
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (dir && existsSync(join(dir, 'mongod'))) return join(dir, 'mongod')
  }
  const cache = join(root, 'backend/node_modules/.cache/mongodb-memory-server')
  const cached = existsSync(cache) ? readdirSync(cache).find((f) => f.startsWith('mongod')) : undefined
  return cached ? join(cache, cached) : 'mongod'
}
const localMongod = isCI ? '' : findMongod()
const mongoDbPath = isCI ? '' : mkdtempSync(join(tmpdir(), 'fs-e2e-mongo-')) // throwaway, never reused
const python =existsSync(join(root, 'ml-service/.venv/bin/python')) ? join(root, 'ml-service/.venv/bin/python') : 'python'

const backendEnv = e2eBackendEnv(mongoUri)

process.env.MONGODB_URI = mongoUri // read by global-setup (which refuses a non-local URI)

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts', // seeds the demo users; throws unless MONGODB_URI is local
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list', // CI uploads the HTML report on failure only
  use: { baseURL: SITE, acceptDownloads: true, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: [
    // CI provides MongoDB as a service container; locally a throwaway mongod is started.
    ...(isCI
      ? []
      : [
          {
            name: 'mongod',
            command: `exec ${localMongod} --dbpath ${mongoDbPath} --port ${mongoPort} --bind_ip 127.0.0.1`,
            port: mongoPort,
            reuseExistingServer: false,
            timeout: 60_000,
          },
        ]),
    {
      name: 'backend',
      command: 'npm run build && node dist/index.js',
      cwd: '../backend',
      url: `${API}/health`,
      env: backendEnv,
      reuseExistingServer: false, // never reuse a dev backend: it may point at Atlas
      timeout: 180_000,
    },
    {
      name: 'ml-service',
      command: `${python} -m uvicorn main:app --port ${PORTS.ml}`,
      cwd: '../ml-service',
      url: `${ML}/health`,
      env: {
        JWT_ACCESS_SECRET: backendEnv.JWT_ACCESS_SECRET,
        MONGODB_URI: mongoUri,
        // The backend seeds the database named in the URI; the ml-service reads MONGO_DB_NAME (default "fillscore").
        // Without this it read an empty database, which did not matter while demo runs were served without a data check.
        MONGO_DB_NAME: 'fillscore_e2e',
        ALLOWED_ORIGINS: SITE,
        // Dummy provider keys make the router treat providers as configured; the guard below makes any
        // attempted provider call raise (agents/llm_router.py), so no outbound LLM call is possible.
        GROQ_API_KEY: 'bogus',
        OPENROUTER_API_KEY: 'bogus',
        GEMINI_API_KEY: 'bogus',
        FILLSCORE_E2E_NO_LLM: '1',
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      name: 'frontend',
      command: 'npm run build && npm run start',
      url: SITE,
      // Production-like: the browser calls relative /api and Next rewrites it to the backend (BACKEND_PROXY_URL).
      // FILLSCORE_E2E turns off the server's demo cache (app/dashboard/demoInitial.ts): the specs reshape the demo data between tests
      // NEXT_PUBLIC_API_URL is empty on purpose: a developer's env file sets it to :3001, the build puts that address into the browser's
      // code, and the tests would then talk to the dev backend and its real database (it happened on 2026-12-23; global-setup now refuses)
      env: { PORT: PORTS.site, BACKEND_PROXY_URL: API, NEXT_PUBLIC_API_URL: '', NEXT_PUBLIC_ML_URL: ML, NEXT_PUBLIC_SITE_URL: SITE, FILLSCORE_E2E: '1' },
      reuseExistingServer: false, // never reuse a dev server: it shows the real demo data
      timeout: 300_000,
    },
  ],
})
