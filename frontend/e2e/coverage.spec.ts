import { test, expect, Page } from '@playwright/test'
import { seedCoverageFills } from './db'
import { signUpFresh } from './session'

// F10: the coverage and gaps panel on Home and Costs. Real frontend, real backend, real local database; nothing is stubbed.
// By hand, with 22 measured fills: imported 22 + 3 + 2 + 2 + 1 = 30; Binance 27; 22 / 27 = 0.8148... -> 81.5 per cent.
// With 19 measured fills: imported 27, and 19 is under the minimum sample of 20.
async function expectGapsAndVenues(page: Page) {
  const panel = page.getByTestId('coverage-panel')
  await expect(panel.getByTestId('coverage-gap')).toHaveText(['no fresh print within 5000 ms before the fill: 3', 'awaiting measurement: 2'])
  await expect(panel.getByTestId('coverage-venue')).toHaveText([/^Binance: \d+ fills, measured against public trades$/, 'Bybit: 2 fills, stored, not measured', 'OKX: 1 fill, stored, not measured'])
  await expect(panel.getByTestId('coverage-limit')).toHaveCount(3)
}

for (const path of ['/app', '/app/costs']) {
  test(`${path}: the panel shows the counts of the stored fills`, async ({ page }) => {
    const email = await signUpFresh(page)
    await seedCoverageFills(email, 22)
    await page.goto(path)
    const panel = page.getByTestId('coverage-panel')
    await expect(panel.getByTestId('coverage-imported')).toHaveText('30')
    await expect(panel).toContainText('22 of 27 fills on measured venues were measured against public trades.')
    await expect(panel.locator('[data-state="measured"]')).toHaveAttribute('aria-label', /Fills measured: 81\.5 %/)
    await expectGapsAndVenues(page)
  })
}

test('under the minimum sample the panel says insufficient data and prints no percentage', async ({ page }) => {
  const email = await signUpFresh(page)
  await seedCoverageFills(email, 19)
  await page.goto('/app')
  const panel = page.getByTestId('coverage-panel')
  await expect(panel.getByTestId('coverage-imported')).toHaveText('27')
  await expect(panel.locator('[data-state="insufficient"]')).toContainText('19 fills were measured; the minimum sample is 20.')
  await expect(panel).not.toContainText('%')
  await expectGapsAndVenues(page)
})

test('a demo account: per-fill measurement is not computed, with the reason, and no exchange limit is claimed', async ({ page }) => {
  await page.goto('/dashboard?userId=demo-moderate')
  const panel = page.getByTestId('coverage-panel')
  await expect(panel.locator('[data-state="not-computed"]')).toContainText('the demo fills were measured in an offline build, and no per-fill measurement is stored.')
  await expect(panel.getByTestId('coverage-gap')).toHaveCount(0)
  await expect(panel.getByTestId('coverage-limit')).toHaveCount(0)
})
