import { test, expect } from '@playwright/test'
import { addArtifactFill, reshapeDemoAsRebuilt } from './db'

// Fills: "Against public trades" (orders of 2026-12-03, step 5). demo-aggressive is reshaped in the local e2e database to three fills
// (r1 to r3, ids the committed artifact does not hold) plus one fill the artifact does hold: BUY 313.9 BNBUSDT, last buyer-initiated
// print 313.9, last seller-initiated 313.8, mid 313.85, (313.9 - 313.85) / 313.85 x 10,000 = 1.5931 bps -> "paid 1.6 bps above the mid".
// The coverage card is the server's count: 1 of 4. The real backend answers.
const ID = 'demo-aggressive'
const FILLS = `/app/fills?userId=${ID}`

test.beforeAll(async () => { await reshapeDemoAsRebuilt(ID); await addArtifactFill() })

test('the column words the served value, and says "insufficient data" with a reason where there is none', async ({ page }) => {
  await page.goto(FILLS)
  await expect(page.getByTestId('fills-row')).toHaveCount(4, { timeout: 30_000 })
  await expect(page.getByRole('columnheader', { name: /Against public trades/ })).toBeVisible()
  const cells = page.getByTestId('fills-against-public')
  await expect(cells).toHaveCount(4)
  const valued = cells.filter({ hasText: 'paid 1.6 bps above the mid' })
  await expect(valued).toHaveCount(1)
  await expect(valued).toHaveAttribute('title', 'Exactly 1.5931 bps above the mid')
  const missing = cells.filter({ hasText: 'insufficient data: no stored public trades for this fill' })
  await expect(missing).toHaveCount(3)
  // never a zero in place of a missing value
  await expect(cells.filter({ hasText: /^\s*0(\.0+)?\s*(bps)?\s*$/ })).toHaveCount(0)
})

test('the coverage card is the served count, with the rest of the sentence', async ({ page }) => {
  await page.goto(FILLS)
  const card = page.getByTestId('fills-tile-coverage')
  await expect(card).toContainText('1 of 4', { timeout: 30_000 })
  await expect(card).toContainText('fills had a buyer-initiated and a seller-initiated public trade within 5 s')
})

test('the header tooltip states the rule', async ({ page }) => {
  await page.goto(FILLS)
  await expect(page.getByTestId('fills-row')).toHaveCount(4, { timeout: 30_000 })
  await page.getByRole('button', { name: 'About: Against public trades' }).click()
  const tip = page.getByText(/last buyer-initiated and the last seller-initiated trade, each no older than 5 seconds/)
  await expect(tip).toBeVisible()
  await expect(tip).toContainText('same millisecond')
  await page.keyboard.press('Escape')
  await expect(tip).toBeHidden()
})

test('a period without fills says insufficient data on the card, and a month with them keeps the count', async ({ page }) => {
  await page.goto(`${FILLS}&from=2024-03-01&to=2024-04-01`)
  await expect(page.getByTestId('fills-tile-coverage')).toContainText('insufficient data', { timeout: 30_000 })
  await expect(page.getByTestId('fills-tile-coverage')).toContainText('no fills in this period')
  await page.goto(`${FILLS}&from=2024-01-01&to=2024-02-01`)
  await expect(page.getByTestId('fills-tile-coverage')).toContainText('1 of 4', { timeout: 30_000 })
})

test('on a phone each fill card carries the sentence', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(FILLS)
  await expect(page.getByTestId('fills-card')).toHaveCount(4, { timeout: 30_000 })
  await expect(page.getByTestId('fills-card-against-public').filter({ hasText: 'paid 1.6 bps above the mid' })).toHaveCount(1)
  await expect(page.getByTestId('fills-card-against-public').filter({ hasText: 'insufficient data: no stored public trades for this fill' })).toHaveCount(3)
})
