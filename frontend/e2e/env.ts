// Dummy values only: nothing here is a credential. Real keys are never needed offline.
// The three ports can be moved (E2E_SITE_PORT, E2E_API_PORT, E2E_ML_PORT), so a run can sit beside scripts/dev.sh without touching it.
export const PORTS = { site: process.env.E2E_SITE_PORT ?? '3000', api: process.env.E2E_API_PORT ?? '3001', ml: process.env.E2E_ML_PORT ?? '8000' }
export const SITE = `http://localhost:${PORTS.site}`
export const API = `http://localhost:${PORTS.api}`
export const ML = `http://localhost:${PORTS.ml}`

/**
 * The ONE env block for every backend process the e2e run starts (the webServer and the seed child in
 * global-setup). It covers every var backend/src/config/env.ts requires, so neither depends on backend/.env.
 */
export function e2eBackendEnv(mongoUri: string) {
  return {
    NODE_ENV: 'test',
    PORT: PORTS.api,
    MONGODB_URI: mongoUri,
    JWT_ACCESS_SECRET: 'e2e-access-secret',
    JWT_REFRESH_SECRET: 'e2e-refresh-secret',
    ENCRYPTION_KEY: '6470df2f901f61569c667de386f434a71f51e1f2d44c913698859b16e42054cd',
    GOOGLE_CLIENT_ID: 'x',
    GOOGLE_CLIENT_SECRET: 'x',
    GITHUB_CLIENT_ID: 'x',
    GITHUB_CLIENT_SECRET: 'x',
    BINANCE_API_KEY: 'x',
    BINANCE_API_SECRET: 'x',
    FRONTEND_URL: SITE,
    BACKEND_URL: API,
    ALLOWED_ORIGINS: SITE,
    // One IP (127.0.0.1) sends every request of the run, and the full suite makes over 300 reads to /api/audit inside the limiter's
    // 15 minutes. At the production ceiling of 300 the server's own demo fetch got 429 in CI and the page shipped `"initial":null`.
    // Production leaves this unset (ceiling 300).
    AUDIT_READ_LIMIT_MAX: '3000',
    // The same IP signs up and logs in more than 15 times in a full run (the production ceiling per 15 minutes). Production leaves this unset.
    AUTH_LIMIT_MAX: '500',
    // Every request of the run comes from that IP and a full run passes the production ceiling of 600 per 15 minutes. Production leaves this unset.
    GLOBAL_LIMIT_MAX: '20000',
  }
}
