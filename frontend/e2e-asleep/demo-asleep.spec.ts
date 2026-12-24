import { expect, test, type Page } from '@playwright/test'

/**
 * The demo with the backend and the ml-service stopped (playwright.asleep.config.ts). Every page of all three accounts must show its figures
 * within the 5 seconds of `expect`, on stored answers alone. The expected figures are the API's own (backend/src/demoAnswers compares the
 * stored answers with it).
 */
const DEMOS = ['demo-disciplined', 'demo-moderate', 'demo-aggressive'] as const
// orders and fills of ml-service/demo_v2/out/<demo>/{orders,trades}.json; measured: the orders whose cost was measured (one was not)
const COUNTS = { 'demo-disciplined': { orders: 144, fills: 385, measured: 144 }, 'demo-moderate': { orders: 245, fills: 607, measured: 245 }, 'demo-aggressive': { orders: 311, fills: 721, measured: 310 } }

/** Nothing on the page is still waiting, and nothing failed. */
async function settled(page: Page) {
  const main = page.locator('main')
  await expect(main.getByText(/^Loading\b/).filter({ visible: true })).toHaveCount(0)
  await expect(main.locator('[aria-busy="true"]')).toHaveCount(0)
  await expect(main).not.toContainText(/could not be loaded|could not load|could not be reached|not answering|Something went wrong|Failed to/i)
}

test('/demo shows the three traders and opens one', async ({ page }) => {
  await page.goto('/demo')
  const cards = page.getByTestId('demo-choice').getByRole('article')
  await expect(cards).toHaveCount(3)
  for (let i = 0; i < 3; i++) await expect(cards.nth(i)).toContainText(`${Object.values(COUNTS)[i].orders}`)
  await expect(cards.first()).toContainText('Synthetic trader, real Binance prices.')
  await page.getByTestId('demo-slip-demo-moderate').click()
  await expect(page).toHaveURL(/\/app\?userId=demo-moderate/)
  await expect(page.locator('main')).toContainText('245 orders')
  await settled(page)
})

for (const demo of DEMOS) {
  test(`${demo}: every page opens`, async ({ page }) => {
    const { orders, fills, measured } = COUNTS[demo]
    const at = (path: string) => `${path}?userId=${demo}`
    const main = page.locator('main')
    for (const [path, shown] of [
      ['/app', `${measured} orders`], ['/app/costs', 'Fees'], ['/app/orders', String(orders)], ['/app/fills', String(fills)], ['/app/flagged', 'met'],
      ['/app/compare', 'Measured against Binance public trades'], ['/app/review', 'recorded'], ['/app/reports', 'report'],
    ] as const) {
      await page.goto(at(path))
      await expect(main, path).toContainText(shown)
      await settled(page)
      await expect(page.locator('body'), path).toContainText(/synthetic/i)
    }
    await page.goto(`/share/${demo}`)
    await expect(main).toContainText(`${orders}`)
  })
}

test('the parts of a page work too: a period, a receipt, a filter, a page, the files', async ({ page }) => {
  const q = 'userId=demo-moderate'
  await page.goto(`/app/costs?${q}&from=2024-01-05&to=2024-01-20&compare=previous`)
  await expect(page.locator('main')).toContainText('the 15 days before')
  await settled(page)

  await page.goto(`/app/orders?${q}&order=ord-moderate-BTCUSDT-319184`)
  await expect(page.getByRole('dialog')).toContainText('BTCUSDT')
  await expect(page.getByRole('dialog')).toContainText('$3.31')     // the receipt's total: home-data.json `flagged`

  await page.goto(`/app/fills?${q}&symbol=BTCUSDT`)
  await expect(page.locator('main')).toContainText('344')           // BTCUSDT fills of trades.json
  await settled(page)

  for (const path of ['/api/audit/report', '/api/audit/trades/export']) {
    const r = await page.request.get(`${path}?${q}`)
    expect(r.status(), path).toBe(200)
    expect(r.headers()['content-disposition'], path).toContain('attachment')
  }
})

test('the sample file check, the ask page and the method page answer', async ({ page }) => {
  await page.goto('/app/check?userId=demo-moderate')
  await page.getByTestId('try-sample').click()
  await expect(page.getByTestId('csv-check-panel')).toContainText(/24/)     // the 24 fills of the committed sample file
  await page.goto('/how-it-works')
  await expect(page.getByText('January 2024').first()).toBeVisible()
  await expect(page.locator('.s-grade-parts')).toBeVisible()
})

test('a question that needs a live model says its server is starting', async ({ page }, info) => {
  test.skip((info.config.metadata as { off: boolean }).off, 'nothing listens: the question fails at once and says so')
  await page.goto('/methodology')
  await page.getByRole('button', { name: 'How are fees scored?' }).click()
  await expect(page.getByTestId('waking-note').first()).toContainText('its server was asleep', { timeout: 6_000 })   // it is said after 4 s
})

test('no page asked the API for a demo answer', async ({ page }, info) => {
  const { api, off } = info.config.metadata as { api: string; off: boolean }
  for (const path of ['/demo', '/app', '/app/costs', '/app/orders', '/app/fills', '/app/flagged', '/app/compare', '/app/review', '/app/reports']) {
    await page.goto(`${path}?userId=demo-moderate`)
    await expect(page.locator('main')).toBeVisible()
    await settled(page)
  }
  if (off) return
  const asked = (await (await page.request.get(`${api}/__asked`)).json()) as string[]
  // the anonymous daily counter is sent and not waited for; the live-model question is the test above
  expect(asked.filter((a) => !a.includes('/analytics/event') && a !== 'POST /ml/rag/ask')).toEqual([])
})
