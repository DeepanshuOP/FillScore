/**
 * The images of server features 1 (orders of 2026-12-03, step 6): eight JPEGs of the production build in docs/design/v5/built/features-1/:
 * Cost per day (whole history, and a period compared with the one before it), the period picker (desktop popover, phone sheet), and the
 * Fills column "Against public trades" (the table, the rule tooltip, a phone card).
 * Every API call is answered from the offline demo build (mock.ts); the compared period is computed by the production window and
 * cost-by-day functions over the build's orders (the demo holds orders in January 2024 only, so 16 to 31 January is compared with the
 * 15 days before it).
 *   npx tsx e2e-shots/features1.ts [out-dir=../docs/design/v5/built/features-1]   (against a production server on QA_BASE, default http://localhost:3101)
 */
import { chromium, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mock } from './mock'
import { costByDay } from '../../backend/src/services/costByDay'
import { isClosed, parseWindow, previousOf, previousStatus, selectWindow, windowEcho } from '../../backend/src/services/window'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
const OUT = resolve(process.argv[2] ?? resolve(__dirname, '../../docs/design/v5/built/features-1'))
mkdirSync(OUT, { recursive: true })
const D = 'userId=demo-moderate'
const BUILD = resolve(__dirname, '../../ml-service/demo_v2/out/demo-moderate')
const orders = JSON.parse(readFileSync(resolve(BUILD, 'orders.json'), 'utf8')) as Array<{ createdAt: string }>
const measurements = JSON.parse(readFileSync(resolve(BUILD, 'order_measurements.json'), 'utf8')) as unknown[]
const COMPARED = `from=2024-01-16&to=2024-01-31&compare=previous`

/** GET /audit/cost-by-day for a window, as the route builds it (routes/audit.ts), by the same functions. */
function windowedCostByDay(url: URL) {
  const w = parseWindow({ from: url.searchParams.get('from') ?? undefined, to: url.searchParams.get('to') ?? undefined })
  const cur = selectWindow(orders as never[], [], measurements as never[], w)
  const body: Record<string, unknown> = { available: true, window: windowEcho(w), days: costByDay(cur.orders as never, cur.measurements as never, isClosed(w) ? w : null) }
  if (url.searchParams.get('compare') === 'previous' && isClosed(w)) {
    const pw = previousOf(w), status = previousStatus(orders, w), p = selectWindow(orders as never[], [], measurements as never[], pw)
    body.previous = { window: windowEcho(pw), ...status, ...(status.available ? { days: costByDay(p.orders as never, p.measurements as never, pw) } : {}) }
  }
  return body
}

type Shot = { file: string; path: string; width: number; run: (p: Page) => Promise<void> }
const settle = (p: Page) => p.waitForTimeout(1500)
const card = (id: string) => async (p: Page) => {
  await p.getByTestId(id).waitFor({ timeout: 30000 })
  await p.getByTestId('cost-by-day-chart').waitFor({ timeout: 30000 })
  await settle(p)
  await p.getByTestId(id).scrollIntoViewIfNeeded()
}
const SHOTS: Shot[] = [
  { file: 'costs-cost-per-day-1440-light', path: `/app/costs?${D}`, width: 1440, run: async (p) => { await card('cost-by-day')(p); await p.getByTestId('cost-by-day').screenshot({ path: resolve(OUT, 'costs-cost-per-day-1440-light.jpg'), type: 'jpeg', quality: 72 }) } },
  { file: 'costs-cost-per-day-compared-1440-light', path: `/app/costs?${D}&${COMPARED}`, width: 1440, run: async (p) => { await card('cost-by-day')(p); await p.getByTestId('cost-by-day').screenshot({ path: resolve(OUT, 'costs-cost-per-day-compared-1440-light.jpg'), type: 'jpeg', quality: 72 }) } },
  { file: 'costs-period-picker-1440-light', path: `/app/costs?${D}`, width: 1440, run: async (p) => {
    await p.getByTestId('home-total').waitFor({ timeout: 30000 }); await p.getByTestId('header-period').click(); await p.getByTestId('period-panel').waitFor(); await settle(p)
    await p.screenshot({ path: resolve(OUT, 'costs-period-picker-1440-light.jpg'), type: 'jpeg', quality: 72 }) } },
  { file: 'costs-cost-per-day-390-phone', path: `/app/costs?${D}`, width: 390, run: async (p) => { await card('cost-by-day')(p); await p.getByTestId('cost-by-day').screenshot({ path: resolve(OUT, 'costs-cost-per-day-390-phone.jpg'), type: 'jpeg', quality: 72 }) } },
  { file: 'period-picker-390-phone', path: `/app/costs?${D}`, width: 390, run: async (p) => {
    await p.getByTestId('home-total').waitFor({ timeout: 30000 }); await p.getByTestId('header-period').click(); await p.getByTestId('period-panel').waitFor({ timeout: 20000 }); await settle(p)
    await p.screenshot({ path: resolve(OUT, 'period-picker-390-phone.jpg'), type: 'jpeg', quality: 72 }) } },
  { file: 'fills-against-public-1440-light', path: `/app/fills?${D}`, width: 1440, run: async (p) => {
    await p.locator('[data-testid=fills-row]:visible').first().waitFor({ timeout: 30000 }); await settle(p)
    await p.screenshot({ path: resolve(OUT, 'fills-against-public-1440-light.jpg'), type: 'jpeg', quality: 72 }) } },
  { file: 'fills-rule-tooltip-1440-light', path: `/app/fills?${D}`, width: 1440, run: async (p) => {
    await p.locator('[data-testid=fills-row]:visible').first().waitFor({ timeout: 30000 })
    await p.getByRole('button', { name: 'About: Against public trades' }).click(); await settle(p)
    await p.screenshot({ path: resolve(OUT, 'fills-rule-tooltip-1440-light.jpg'), type: 'jpeg', quality: 72 }) } },
  { file: 'fills-against-public-390-phone', path: `/app/fills?${D}`, width: 390, run: async (p) => {
    await p.locator('[data-testid=fills-card]:visible').first().waitFor({ timeout: 30000 }); await settle(p)
    await p.getByTestId('fills-card').first().scrollIntoViewIfNeeded()
    await p.screenshot({ path: resolve(OUT, 'fills-against-public-390-phone.jpg'), type: 'jpeg', quality: 72 }) } },
]

async function main() {
  const b = await chromium.launch()
  for (const s of SHOTS) {
    const ctx = await b.newContext({ viewport: { width: s.width, height: s.width < 600 ? 844 : 900 }, colorScheme: 'light', hasTouch: s.width < 600, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    await page.addInitScript(() => localStorage.setItem('fs-theme-v5', 'light'))
    await mock(page, false, (p, url) => (p === '/audit/cost-by-day' && url.searchParams.get('from') ? windowedCostByDay(url) : undefined))
    await page.goto(BASE + s.path, { waitUntil: 'networkidle', timeout: 60000 })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(1500)
    await s.run(page)
    console.log(s.file)
    await ctx.close()
  }
  await b.close()
}
void main()
