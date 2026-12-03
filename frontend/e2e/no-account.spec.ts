import { test, expect } from '@playwright/test'

// Live-site fixes, step 4 (2026-12-03): a visitor to /app/* with no userId in the address and no session has NO account. A demo id the browser
// remembered from an earlier visit (every demo view writes it to localStorage) used to be taken as a chosen demo: the demo banner and a demo
// account showed to someone who had chosen neither. Now: /app/check says "No account: sample file and public prices"; the other app pages send
// the visitor to /login (IA v4); only an id in the address chooses a demo.
const REMEMBERED = async (page: import('@playwright/test').Page) => { await page.addInitScript(() => localStorage.setItem('userId', 'demo-moderate')) }
const BANNER = 'No account: sample file and public prices'

test('a fresh visitor on /app/check sees the no-account banner and no demo banner', async ({ page }) => {
  await page.goto('/app/check')
  await expect(page.getByTestId('provenance-banner')).toHaveText(BANNER)
  await expect(page.getByText('Demo account')).toHaveCount(0)
})

test('a visitor whose browser remembers a demo still has no account on /app/check', async ({ page }) => {
  await REMEMBERED(page)
  await page.goto('/app/check')
  await expect(page.getByTestId('provenance-banner')).toHaveText(BANNER)
  await expect(page.getByText('Demo account', { exact: false })).toHaveCount(0)
  await expect(page.getByText('synthetic trader, real Binance prices')).toHaveCount(0)
})

for (const path of ['/app', '/app/costs', '/app/orders', '/app/fills', '/app/flagged', '/app/compare', '/app/review', '/app/reports']) {
  test(`${path} with no userId and no session goes to /login, even when a demo is remembered`, async ({ page }) => {
    await REMEMBERED(page)
    await page.goto(path)
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByText('synthetic trader, real Binance prices')).toHaveCount(0)
  })
}

test('an id in the address still chooses the demo and shows its banner', async ({ page }) => {
  await page.goto('/app/costs?userId=demo-moderate')
  await expect(page.getByTestId('provenance-banner')).toContainText('Demo account')
  await expect(page.getByTestId('provenance-banner')).toContainText('synthetic trader, real Binance prices')
})
