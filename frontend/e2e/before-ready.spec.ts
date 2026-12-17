import { expect, test, type Page } from '@playwright/test'

/**
 * The app's pages come from the server ready to read, a moment before React can handle a click (orders of 2026-12-18, item 0.1).
 * A button that looks usable in that moment and is not would drop the click without a word, so the app's controls are disabled
 * until the page is interactive. Here the moment is held open: no script arrives until the click has been waiting for a second.
 */
async function clickBeforeScripts(page: Page, path: string, click: () => Promise<void>) {
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  await page.route(/\/_next\/static\/.*\.js/, async (route) => { await gate; await route.continue() })
  await page.goto(path, { waitUntil: 'commit' })
  const clicked = click()
  await new Promise((resolve) => setTimeout(resolve, 1500))
  release()
  await clicked
}

test('a filter clicked on Fills before the scripts arrive is applied', async ({ page }) => {
  const sell = page.getByRole('group', { name: 'Side' }).getByRole('button', { name: 'Sell', exact: true })
  await clickBeforeScripts(page, '/app/fills?userId=demo-moderate', () => sell.click())
  await expect(sell).toHaveAttribute('aria-pressed', 'true')
})

test('the sample-file button clicked before the scripts arrive sends its request', async ({ page }) => {
  const sent: string[] = []
  await page.route('**/api/check/sample', (route) => {
    sent.push(route.request().method())
    return route.fulfill({ status: 503, json: { error: 'sample_unavailable' } })
  })
  await clickBeforeScripts(page, '/app/check', () => page.getByTestId('try-sample').click())
  await expect.poll(() => sent).toEqual(['POST'])
})

test('links are not held back: they work without scripts', async ({ page }) => {
  await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort())
  await page.goto('/app/fills?userId=demo-moderate', { waitUntil: 'commit' })
  await page.getByTestId('nav-costs').click()
  await expect(page).toHaveURL(/\/app\/costs\?userId=demo-moderate/)
})
