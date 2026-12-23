import { expect, test, type Page } from '@playwright/test'
import { reshapeDemoAsRebuilt } from './db'

/**
 * The website polish of 2026-12-23: the first screen of the home, its opening zoom, and the last label of every chart on a phone.
 */
const inspector = (page: Page) => page.getByTestId('trade-inspector')
const level = (page: Page) => inspector(page).getAttribute('data-level')

for (const size of [{ width: 1440, height: 900 }, { width: 1920, height: 900 }]) {
  test(`home at ${size.width}x${size.height}: the whole chart is on the first screen`, async ({ page }) => {
    await page.setViewportSize(size)
    await page.goto('/')
    const chart = (await page.locator('.v8-insp-stage').boundingBox())!
    expect(chart.y + chart.height).toBeLessThanOrEqual(size.height)
    expect(chart.height).toBeGreaterThanOrEqual(300)
  })
}

test('the opening zoom goes once from the day into the second of the sale, then a tab moves the chart', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(inspector(page)).toHaveAttribute('data-intro', 'playing', { timeout: 20_000 })
  await expect(inspector(page)).toHaveAttribute('data-intro', 'done', { timeout: 15_000 })
  expect(await level(page)).toBe('1s')
  await expect(inspector(page).locator('.v8-insp-legend')).toContainText('Buyer-initiated')
  await page.getByRole('tab', { name: '24h, 24 hours' }).click()
  await expect(inspector(page).locator('.v8-insp-legend')).not.toContainText('Buyer-initiated')
  await expect(inspector(page)).toHaveAttribute('data-intro', 'done')
  expect(await level(page)).toBe('24h')
})

for (const how of ['key', 'click', 'touch'] as const) {
  test(`a ${how} stops the opening zoom where it is`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: how === 'touch' })
    const page = await ctx.newPage()
    await page.goto('/')
    await expect(inspector(page)).toHaveAttribute('data-intro', 'playing', { timeout: 20_000 })
    if (how === 'key') await page.keyboard.press('Shift')
    else if (how === 'click') await page.mouse.click(40, 500)
    else await page.touchscreen.tap(40, 500)
    await expect(inspector(page)).toHaveAttribute('data-intro', 'stopped')
    const at = await level(page)
    expect(at).not.toBe('1s')
    await page.waitForTimeout(6000)   // longer than the whole zoom: it does not go on
    expect(await level(page)).toBe(at)
    await ctx.close()
  })
}

test('with reduced motion the chart opens on the second of the sale and nothing plays', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.goto('/')
  await expect(inspector(page)).toHaveAttribute('data-level', '1s', { timeout: 20_000 })
  await page.waitForTimeout(1500)
  expect(await inspector(page).getAttribute('data-intro')).toBeNull()
  await ctx.close()
})

test('impact and realized are named only where they are explained', async ({ page }) => {
  await page.goto('/')
  await expect(inspector(page)).toContainText('This sale cost')
  await expect(inspector(page).locator('.v8-insp-bar, .v8-insp-foot').filter({ hasText: /Realized|Impact/ })).toHaveCount(0)
  await page.getByRole('tab', { name: '+5m, plus 5 minutes' }).click()
  await expect(inspector(page).locator('.v8-insp-later')).toContainText('How far the mid had moved 5 min later. Minus means it rose.')
  await expect(inspector(page).locator('.v8-insp-later')).toContainText('The same sale measured against that later mid.')
})

/** The labels of the charts and the box each must stay in. */
const CHARTS: Array<[string, string, string, string]> = [
  ['home, cost per day', '/', '.s-days-dates span', '.s-days'],
  ['home, five minutes', '/', '.s-axis span', '.s-play-card'],
  ['how it works, the order', '/how-it-works', '.s-order small', '.s-order-plot'],
  // the window lists all 31 days of January, so the last label is "Jan 31", the one that ran past the card
  ['app Home, cost per day', '/app?userId=demo-aggressive&from=2024-01-01&to=2024-02-01', '[data-testid="day-labels"] span', '[data-testid="cost-by-day-chart"]'],
  ['app Costs, cost per day', '/app/costs?userId=demo-aggressive&from=2024-01-01&to=2024-02-01', '[data-testid="day-labels"] span', '[data-testid="cost-by-day-chart"]'],
]
test.beforeAll(async () => { await reshapeDemoAsRebuilt('demo-aggressive') })
for (const width of [360, 390]) {
  test(`every chart label stays inside its chart at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    for (const [name, path, label, box] of CHARTS) {
      await page.goto(path)
      await expect(page.locator(label).first(), name).toBeAttached({ timeout: 30_000 })
      const over = await page.locator(label).evaluateAll((els, b) => els.filter((el) => el.textContent?.trim()).map((el) => {
        const e = el.getBoundingClientRect(), r = el.closest(b)!.getBoundingClientRect()
        return { text: el.textContent, left: Math.round(r.left - e.left), right: Math.round(e.right - r.right) }
      }).filter((o) => o.left > 0 || o.right > 0), box)
      expect(over, name).toEqual([])
    }
  })
}
