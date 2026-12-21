import { expect, test, type Page } from '@playwright/test'
import { COVERAGE, DAYS, EXC, ORDERS, SCORE, V2 } from '../app/ui/v8/home/fixtures'

/**
 * Design v8.1, item 1: no console error on either lab page, at 390 and 1440, in a production build with DESIGN_LAB=1.
 * The page is given a healthy API (a signed-out refresh answers 204, the audit routes answer the hand fixtures): an unreachable API
 * is a different state and logs the browser's own network error. A console error, an uncaught exception or an unanswered request
 * fails the test. (Cause of the dev overlay's "1 Issue", fixed in AuthContext: `app/context/AuthContext.test.tsx`.)
 */
const AUDIT: Record<string, unknown> = { score: SCORE, v2: V2, 'orders-summary': ORDERS, 'cost-by-day': DAYS, coverage: COVERAGE, exceptions: EXC }

async function healthyApi(page: Page, unanswered: string[]) {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/auth/refresh') return route.fulfill({ status: 204 })
    const name = /^\/api\/audit\/([a-z0-9-]+)$/.exec(url.pathname)?.[1]
    if (name && name in AUDIT) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(AUDIT[name]) })
    unanswered.push(url.pathname)
    return route.fulfill({ status: 204 })
  })
}

for (const width of [390, 1440]) {
  for (const [name, path, ready] of [
    ['home', '/design-lab/v8/home', '[data-testid="trade-inspector"]'],
    ['app', '/design-lab/v8/app?account=demo-aggressive', '[data-testid="app-home"]'],
  ] as const) {
    test(`/design-lab/v8/${name} at ${width}px: no console error, no uncaught exception`, async ({ page }) => {
      const problems: string[] = []
      const unanswered: string[] = []
      page.on('console', (m) => { if (m.type() === 'error') problems.push(`console.error: ${m.text()}`) })
      page.on('pageerror', (e) => problems.push(`uncaught: ${e.message}`))
      await healthyApi(page, unanswered)
      await page.setViewportSize({ width, height: 900 })
      await page.goto(path)
      await expect(page.locator(ready)).toBeVisible()
      if (name === 'home') await page.waitForFunction(() => (window as unknown as { __inspectorReady?: boolean }).__inspectorReady === true, null, { timeout: 30_000 })
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(1500)
      expect(problems).toEqual([])
      expect(unanswered).toEqual([])
    })
  }
}
