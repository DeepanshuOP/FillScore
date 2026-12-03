import { test, expect } from '@playwright/test'

// Server features 2, step 6: saved views on Orders and Fills. A demo account keeps its views in the browser only (no request to /api/views);
// applying a view moves to its address, which carries the filters and the period. The server half (owner scope, limits) is the backend
// views.test.ts.
test('Orders (demo): save the current filters and period, apply the view from another state, delete it; nothing goes to the server', async ({ page }) => {
  const viewCalls: string[] = []
  page.on('request', (r) => { if (r.url().includes('/api/views')) viewCalls.push(r.url()) })
  await page.goto('/app/orders?userId=demo-moderate&from=2024-01-01&to=2024-02-01')
  const filter = page.getByLabel('Filter by symbol or order id')
  await filter.fill('ETH')
  await page.getByRole('group', { name: 'Side' }).getByRole('button', { name: 'Buy', exact: true }).click()

  await page.getByTestId('saved-views-trigger').click()
  await expect(page.getByTestId('saved-views')).toContainText('Saved in this browser only.')
  await expect(page.getByTestId('saved-views-empty')).toBeVisible()
  await page.getByLabel('Name for the current filters and period').fill('ETH buys in January')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('[data-view="ETH buys in January"]')).toContainText('Text "ETH" · Buy · January 2024')

  // the same name twice is refused in words
  await page.getByLabel('Name for the current filters and period').fill('ETH buys in January')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByTestId('saved-views-message')).toHaveText('A view with this name already exists on this page.')
  await page.keyboard.press('Escape')

  // another state (no filter, the whole history), then the view applies the text, the side and the period together
  await page.goto('/app/orders?userId=demo-moderate')
  await expect(filter).toHaveValue('')
  await page.getByTestId('saved-views-trigger').click()
  await page.locator('[data-view="ETH buys in January"] button').first().click()
  await expect(page).toHaveURL(/q=ETH&side=BUY&from=2024-01-01&to=2024-02-01/)
  await expect(page).toHaveURL(/userId=demo-moderate/)
  await expect(filter).toHaveValue('ETH')

  // it is still there after a reload (the browser keeps it), and deleting removes it
  await page.reload()
  await page.getByTestId('saved-views-trigger').click()
  await expect(page.locator('[data-view="ETH buys in January"]')).toBeVisible()
  await page.getByRole('button', { name: 'Delete the view ETH buys in January' }).click()
  await expect(page.getByTestId('saved-views-empty')).toBeVisible()

  expect(viewCalls).toEqual([])
})

test('Fills (demo): a view of the filters is kept per demo account, not shared with another demo', async ({ page }) => {
  await page.goto('/app/fills?userId=demo-moderate')
  await page.getByRole('group', { name: 'Side' }).getByRole('button', { name: 'Sell', exact: true }).click()
  await page.getByTestId('saved-views-trigger').click()
  await page.getByLabel('Name for the current filters and period').fill('Sells')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('[data-view="Sells"]')).toContainText('Sell · Whole history')
  await page.keyboard.press('Escape')

  await page.goto('/app/fills?userId=demo-aggressive')
  await page.getByTestId('saved-views-trigger').click()
  await expect(page.getByTestId('saved-views-empty')).toBeVisible()
  await page.keyboard.press('Escape')

  await page.goto('/app/fills?userId=demo-moderate&side=BUY')
  await page.getByTestId('saved-views-trigger').click()
  await page.locator('[data-view="Sells"] button').first().click()
  await expect(page).toHaveURL(/side=SELL/)
  await expect(page).toHaveURL(/userId=demo-moderate/)
})
