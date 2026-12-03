/**
 * Release QA (orders of 2026-12-03, fifth, A1): every newest screen of the production build, at 1440 and 390, Chromium (WebKit with
 * QA_WEBKIT=1). API answers: mock.ts (offline demo build, production functions). The exceptions answer is a LAYOUT fixture: the
 * demo has only 5 flagged orders, so 25 are listed (the fixture's items repeated with new ids) to show the "Show more" button.
 * Needs the mock API on :3001 (server-side fetches: share card) and the production server on QA_BASE (default :3101):
 *   npx tsx e2e-shots/mock-server.ts 3001   and   PORT=3101 npm run start
 *   npx tsx e2e-shots/release7.ts [out-dir=.work/release7]
 */
import { chromium, webkit, type Page } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { mock, fx } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
const OUT = resolve(process.argv[2] ?? resolve(__dirname, '../../.work/release7'))
const ENGINE = process.env.QA_WEBKIT === '1' ? 'webkit' : 'chromium'
mkdirSync(OUT, { recursive: true })
const D = 'userId=demo-moderate'

function manyExceptions(url: URL) {
  const base = (fx['demo-moderate'].explain.exceptions as { items: Array<Record<string, unknown>> } & Record<string, unknown>)
  const all = Array.from({ length: 25 }, (_, i) => ({ ...base.items[i % base.items.length], orderId: `${base.items[i % base.items.length].orderId}-${i}`, state: 'open' }))
  const limit = Number(url.searchParams.get('limit') ?? 20), offset = Number(url.searchParams.get('offset') ?? 0)
  return { ...base, total: 25, items: all.slice(offset, offset + limit), listed: 25, offset, limit, reviewCounts: { open: 25, reviewed: 0, dismissed: 0 } }
}

type Shot = { file: string; path: string; signedIn?: boolean; empty?: boolean; run?: (p: Page) => Promise<void> }
const wait = (p: Page, ms = 1200) => p.waitForTimeout(ms)
const SHOTS: Shot[] = [
  { file: 'share', path: '/share/demo-moderate' },
  { file: 'how-it-works', path: '/how-it-works' },
  { file: 'how-it-works-scrolled', path: '/how-it-works', run: async (p) => { for (const y of [900, 1800, 2700]) { await p.evaluate((v) => window.scrollTo(0, v), y); await wait(p, 900); await p.screenshot({ path: resolve(OUT, `how-it-works-scrolled-y${y}-${p.viewportSize()!.width}-${ENGINE}.jpg`), type: 'jpeg', quality: 72 }) } } },
  { file: 'flagged-show-more', path: `/app/flagged?${D}`, run: async (p) => { const b = p.getByRole('button', { name: /Show more/ }); await b.waitFor({ timeout: 20000 }); await b.scrollIntoViewIfNeeded() } },
  { file: 'costs-picker', path: `/app/costs?${D}`, run: async (p) => { await p.getByTestId('header-period').click(); await p.getByTestId('period-panel').waitFor() } },
  { file: 'orders-picker', path: `/app/orders?${D}`, run: async (p) => { await p.getByTestId('header-period').click(); await p.getByTestId('period-panel').waitFor() } },
  { file: 'fills-picker', path: `/app/fills?${D}`, run: async (p) => { await p.getByTestId('header-period').click(); await p.getByTestId('period-panel').waitFor() } },
  { file: 'cost-per-day', path: `/app/costs?${D}`, run: async (p) => { await p.getByTestId('cost-by-day-chart').waitFor({ timeout: 30000 }); await p.getByTestId('cost-by-day').scrollIntoViewIfNeeded() } },
  { file: 'fills-against-public', path: `/app/fills?${D}`, run: async (p) => { await p.locator('[data-testid=fills-row]:visible,[data-testid=fills-card]:visible').first().waitFor({ timeout: 30000 }) } },
  { file: 'checklist', path: '/app', signedIn: true, empty: true, run: async (p) => { await p.getByRole('heading', { name: 'Set up FillScore' }).waitFor({ timeout: 20000 }) } },
  { file: 'sample-switch', path: `/app/costs?${D}&sample=1`, signedIn: true, run: async (p) => { await p.getByTestId('provenance-banner').waitFor({ timeout: 20000 }) } },
  { file: 'changelog', path: '/changelog' },
  { file: 'usage', path: '/app/settings?section=usage', signedIn: true, run: async (p) => { await p.getByTestId('usage-counts').waitFor({ timeout: 20000 }) } },
  { file: 'status', path: '/status', signedIn: true, run: async (p) => { await p.getByTestId('status-account').waitFor({ timeout: 20000 }) } },
  { file: 'saved-views', path: `/app/orders?${D}`, run: async (p) => { await p.getByTestId('saved-views-trigger').click(); await p.getByTestId('saved-views').waitFor() } },
  { file: 'sample-check', path: '/app/check', run: async (p) => { await p.getByTestId('try-sample').click(); await p.getByTestId('csv-result').waitFor({ timeout: 30000 }) } },
]

async function main() {
  const b = await (ENGINE === 'webkit' ? webkit : chromium).launch()
  for (const width of [1440, 390]) for (const s of SHOTS) {
    const ctx = await b.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, colorScheme: 'light', hasTouch: width < 600, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    await page.addInitScript(() => localStorage.setItem('fs-theme-v5', 'light'))
    await mock(page, !!s.signedIn, (p, url) => (p === '/audit/exceptions' ? manyExceptions(url)
      : s.empty && ['/audit/orders-summary', '/audit/orders-ledger'].includes(p) ? { available: false, reason: 'no_orders' } : undefined))
    // a new account: the server's own 404 for the two scores (routes/audit.ts /score and /v2)
    if (s.empty) await page.route('**/api/audit/{score,v2}*', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'no_v2_score' }) }))
    const name = `${s.file}-${width}`
    try {
      await page.goto(BASE + s.path, { waitUntil: 'networkidle', timeout: 60000 })
      await page.evaluate(() => document.fonts.ready)
      await wait(page)
      if (s.run) await s.run(page)
      await wait(page)
      await page.screenshot({ path: resolve(OUT, `${name}-${ENGINE}.jpg`), type: 'jpeg', quality: 72, fullPage: !s.run })
      console.log('ok  ', name)
    } catch (e) { console.log('FAIL', name, String((e as Error).message).split('\n')[0]) }
    await ctx.close()
  }
  await b.close()
}
void main()
