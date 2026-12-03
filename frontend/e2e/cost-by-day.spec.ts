import { test, expect } from '@playwright/test'
import { reshapeDemoAsRebuilt } from './db'

// Cost per day (orders of 2026-12-03, step 3). demo-aggressive is reshaped in the local e2e database to five orders placed
// 2024-01-15 14:00 UTC, three of them measured, total $15.00 (hand value of rebuilt-demo.spec.ts). So the whole history holds one
// day, 2024-01-15, with 5 orders and a total of $15.00, summed by the server. The real backend answers.
const ID = 'demo-aggressive'

test.beforeAll(async () => { await reshapeDemoAsRebuilt(ID) })

test('Costs shows the cost per day: a chart, a table with the same server values, and a source line', async ({ page }) => {
  await page.goto(`/app/costs?userId=${ID}`)
  const card = page.getByTestId('cost-by-day')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByTestId('cost-by-day-chart')).toBeVisible({ timeout: 30_000 })
  await expect(card.getByRole('img', { name: /Cost per day/ })).toBeVisible()
  await expect(card).toContainText('Cost ($)')
  await expect(card).toContainText('Binance public trades')
  await card.getByText('Show the table').click()
  const row = card.locator('tr[data-day="2024-01-15"]')
  await expect(row).toContainText('5')
  await expect(row).toContainText('$15.00')
  await expect(card.locator('tbody tr')).toHaveCount(1)
})

test('a month window keeps the day; comparing a demo reads insufficient data and draws no second series', async ({ page }) => {
  await page.goto(`/app/costs?userId=${ID}&from=2024-01-01&to=2024-02-01`)
  const card = page.getByTestId('cost-by-day')
  await expect(card.getByTestId('cost-by-day-chart')).toBeVisible({ timeout: 30_000 })
  await card.getByText('Show the table').click()
  // the window lists each of its 31 days; only the 15th holds orders
  await expect(card.locator('tbody tr')).toHaveCount(31)
  await expect(card.locator('tr[data-day="2024-01-15"]')).toContainText('$15.00')
  await expect(card.locator('tr[data-day="2024-01-16"]')).toContainText('no orders')
  await page.goto(`/app/costs?userId=${ID}&from=2024-01-01&to=2024-02-01&compare=previous`)
  await expect(page.getByTestId('cost-by-day-previous')).toHaveText('Previous period: insufficient data: no orders before Jan 1, 2024', { timeout: 30_000 })
  await expect(page.getByTestId('cost-by-day-legend')).toHaveCount(0)
})

test('a period with no orders says insufficient data, not a chart of zeros', async ({ page }) => {
  await page.goto(`/app/costs?userId=${ID}&from=2024-03-01&to=2024-04-01`)
  await expect(page.getByTestId('cost-by-day-state')).toHaveText('insufficient data: no orders were placed in this period', { timeout: 30_000 })
})
