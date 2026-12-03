import { test, expect } from '@playwright/test'
import { signUpFresh } from './session'

// Server features 2, steps 4 and 5: Settings > Usage prints the server's counts and the allowance; /status prints each venue as measured when
// the page loaded (here a fixed answer of the preflight route, so the page's own words are tested, not the exchanges) and, signed in, the
// account's own connections and last measurement. No percentage and no uptime anywhere on the page.
const PREFLIGHT = {
  checkedAt: '2026-12-03T12:04:10.000Z', cached: false,
  exchanges: [
    { exchange: 'binance', status: 'rate_limited', httpStatus: 418, latencyMs: 0, checkedAt: '2026-12-03T12:04:10.000Z', detail: 'HTTP 418 received earlier; paused, no request sent',
      source: 'governor_paused', pauseRemainingS: 388, retryAfterS: 600, accountApi: { host: 'api.binance.com', paused: false, httpStatus: null, pauseRemainingS: 0, retryAfterS: null } },
    { exchange: 'bybit', status: 'reachable', httpStatus: 200, latencyMs: 80, checkedAt: '2026-12-03T12:04:11.000Z', detail: 'HTTP 200' },
    { exchange: 'okx', status: 'unreachable', httpStatus: null, latencyMs: 5000, checkedAt: '2026-12-03T12:04:12.000Z', detail: 'request failed or timed out' },
  ],
}

test('/status: each venue as measured, the stored words, nothing signed out is hidden, no uptime', async ({ page }) => {
  await page.route('**/api/preflight/exchanges', (route) => route.fulfill({ json: PREFLIGHT }))
  await page.goto('/status')
  await expect(page.getByRole('heading', { name: 'Status', level: 1 })).toBeVisible()
  await expect(page.locator('[data-source="binance-market"]')).toContainText('Paused, 388 s left')
  await expect(page.locator('[data-source="binance-market"]')).toContainText('Dec 3, 2026, 12:04 UTC')
  await expect(page.locator('[data-source="binance-account"]')).toContainText('No pause held')
  await expect(page.locator('[data-source="bybit"]')).toContainText('Reachable')
  await expect(page.locator('[data-source="okx"]')).toContainText('Unreachable')
  await expect(page.getByTestId('status-signed-out')).toContainText('Sign in to see your connections')
  expect(await page.locator('main').innerText()).not.toMatch(/%|uptime/i)
})

test('/status signed in: the account has no connection and no measured order yet; Usage prints the counts', async ({ page }) => {
  await page.route('**/api/preflight/exchanges', (route) => route.fulfill({ json: PREFLIGHT }))
  await signUpFresh(page)
  await page.goto('/status')
  await expect(page.getByTestId('status-account')).toContainText('No exchange is connected.')
  await expect(page.getByTestId('status-measurement')).toHaveText('No order has been measured.')

  await page.goto('/app/settings?section=usage')
  await expect(page.getByTestId('usage-counts')).toBeVisible()
  for (const key of ['syncs', 'signedReports', 'apiKeyCalls', 'exportChecks']) await expect(page.locator(`[data-row="${key}"]`)).toContainText('0')
  await expect(page.getByTestId('usage-lines')).toContainText('This account used 0 units today.')
  await expect(page.getByText('Counting began the day these counts were added', { exact: false })).toBeVisible()
})
