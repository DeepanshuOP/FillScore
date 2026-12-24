/**
 * Shared API stand-ins for the design QA scripts (design v3, 2026-11-20): every call is answered from the fixtures cut
 * from the offline demo build (cut-fixtures.ts) and the committed recorded Council run. No database, no network.
 */
import type { Page } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
// Orders of 2026-12-03 (steps 2 to 5): the new routes are answered by the production functions over the offline demo build, as
// cut-fixtures.ts does for the older ones (no database, no network, nothing hand-typed).
import { costByDay } from '../../backend/src/services/costByDay'
import { monthsWithOrders } from '../../backend/src/services/window'
import { fillVsPublicCoverage, fillVsPublicOf } from '../../backend/src/services/fillVsPublic'
import { buildShareCard } from '../../backend/src/services/shareCard'
import { DEMO_V2_GRADES } from '../../backend/src/data/demoV2Grades'

const BUILD = resolve(__dirname, '../../ml-service/demo_v2/out')
const built = (id: string, file: string): unknown[] => JSON.parse(readFileSync(resolve(BUILD, id, file), 'utf8'))

type Fx = { ordersBody: unknown; v2Body: unknown; v1: { grade: string; score: number }; current: unknown; trades: unknown; ledger: unknown; replays: Record<string, unknown>
  explain: { exceptions: unknown; rankings: unknown; venues: unknown } }
export const fx: Record<string, Fx> = Object.fromEntries(['demo-moderate', 'demo-disciplined', 'demo-aggressive']
  .map((id) => [id, JSON.parse(readFileSync(resolve(__dirname, 'fixtures', `${id}.json`), 'utf8'))]))
const COUNCIL = JSON.parse(readFileSync(resolve(__dirname, '../../ml-service/demo_runs/demo-moderate.json'), 'utf8')).council_result
// the cited_values event the stream sends before `complete` (ml-service/scripts/cut_cited_fixture.py, offline build)
const CITED = JSON.parse(readFileSync(resolve(__dirname, 'fixtures', 'cited-demo-moderate.json'), 'utf8'))
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })

export async function mock(page: Page, signedIn: boolean, over: (p: string, url: URL) => unknown = () => undefined) {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    const p = url.pathname.replace(/^.*\/api/, '')
    const custom = over(p, url)
    if (custom !== undefined) return route.fulfill(json(custom))
    const id = url.searchParams.get('userId') ?? 'demo-moderate'
    const f = fx[id] ?? fx['demo-moderate']
    // no session cookie: 204, as the backend answers since the console audit of 2026-12-03 (it was 401, a red console line on every page)
    if (p === '/auth/refresh') return route.fulfill(signedIn ? json({ accessToken: 'qa-token' }) : { status: 204 })
    if (p === '/onboarding/sync/status') return route.fulfill(json({ lastSyncAt: '2026-11-30T09:00:00.000Z', stale: false }))
    if (p === '/auth/me') return route.fulfill(json({ id: 'u1', email: 'trader@example.com', emailVerified: true }))
    if (p === '/analytics/event') return route.fulfill({ status: 204 })
    if (p === '/onboarding/connect') return route.fulfill(json({ error: 'key_not_read_only', disable: ['Enable Spot & Margin Trading', 'Enable Withdrawals'], enable: ['Enable Reading'] }, 400))
    if (p === '/keys') return route.fulfill(json({ maxActive: 5, defaultExpiryDays: 90, keys: [
      { id: 'k1', name: 'Claude Desktop', prefix: 'fsk_7Hq2xa', scope: 'read', scopes: [], createdAt: '2026-10-02T09:00:00Z', expiresAt: '2027-01-01T09:00:00Z', lastUsedAt: '2026-11-18T12:00:00Z', revokedAt: null }] }))
    if (p === '/audit/score') return route.fulfill(json({
      userId: id, period: { start: '2024-01-01T00:00:00.000Z', end: '2024-02-01T00:00:00.000Z' }, exchange: 'binance', totalTrades: 0, totalNotional: 0,
      avgFillScore: f.v1.score, fillGrade: f.v1.grade, breakdown: { avgSlippageBps: 0, makerRatio: 0, bestHour: 0, bestSymbol: 'BTCUSDT', worstSymbol: 'ETHUSDT', componentMeans: null },
      v1Computed: false, current: f.current }))
    if (p === '/audit/v2') return route.fulfill(json(f.v2Body))
    if (p === '/audit/orders-summary') return route.fulfill(json(f.ordersBody))
    if (p === '/audit/trades') {
      // paged like the real API (page, limit; the ledger asks for 50, the symbol list for 1000), not all 607 rows at once
      const limit = Math.max(1, Number(url.searchParams.get('limit') ?? 50)), pg = Math.max(1, Number(url.searchParams.get('page') ?? 1))
      const all = (f.trades as { trades: Array<{ tradeId: string; side: string }> }).trades.map((t) => ({ ...t, fillVsPublic: fillVsPublicOf(id in fx ? id : 'demo-moderate', t) }))
      return route.fulfill(json({ ...(f.trades as object), fillVsPublicCoverage: { ...fillVsPublicCoverage(all.map((t) => t.fillVsPublic)), lowerBound: true },   /* a demo: its stored prints are a cut */
        trades: all.slice((pg - 1) * limit, pg * limit), page: pg, pages: Math.max(1, Math.ceil(all.length / limit)) }))
    }
    if (p === '/audit/cost-by-day') {
      const demo = id in fx ? id : 'demo-moderate'
      return route.fulfill(json({ available: true, window: null, days: costByDay(built(demo, 'orders.json') as never, built(demo, 'order_measurements.json') as never, null) }))
    }
    if (p === '/audit/order-months') return route.fulfill(json({ months: monthsWithOrders(built(id in fx ? id : 'demo-moderate', 'orders.json') as never) }))
    if (p === '/check/sample') {
      // A5: the answer of POST /api/check/sample (shape of the ml-service check result plus the sample marker); QA fixture, hand-sized: 3 fills
      const fill = (n: number, side: number, price: number, qty: number) => ({
        txid: `SAMPLE-T0${n}`, order_id: `SAMPLE-O0${n}`, symbol: 'BTCUSDT', side, ts_ms: 1788332833047 + n * 60000, price, qty, cost: price * qty, fee_bps: 10, fee_usd: price * qty * 0.001,
        taker: true, mid: price, quote_quality: 'both_sides', eff_half_bps: 0.2 * n, total_bps: 10 + 0.2 * n, cost_usd: 0.02 * n, unmeasured_reason: null, market_data: [] })
      return route.fulfill(json({
        format: 'kraken', provenance: 'Read with the column layout of Kraken\'s documented Trades export. That reading is built from Kraken\'s documentation and is not yet checked against a real file.',
        fee_known: true, stored: false, skipped: [], assumptions: ['The reference market is Binance\'s USDT market. That is an assumption.'],
        summary: { fills: 3, measured: 3, unmeasured: 0, unmeasured_reasons: {}, median_eff_half_bps: 0.4, weighted_eff_half_bps: 0.4, total_eff_cost_usd: 0.12, total_fee_usd: 0.65, weighted_fee_bps: 10 },
        fills: [fill(1, 1, 77609.12, 0.0021), fill(2, -1, 77635.06, 0.0034), fill(3, 1, 77620, 0.0048)], limits: { max_fills: 200, max_chars: 200000, market_data_deadline_s: 60 },
        sample: { label: 'Sample file: synthetic fills, real prices', sha256: 'x' } }))
    }
    // Design v5 audit: the server's own answers for a rebuilt demo's v1-only views (backend/src/routes/audit.ts:657 analytics,
    // :798 exchange comparison, :992 whale correlation), so Patterns shows what production shows instead of a fixture gap.
    if (p === '/audit/analytics') return route.fulfill(json({ notComputed: true, reason: 'not_computed_for_this_data', totalTrades: (f.trades as { total: number }).total }))
    if (p === '/audit/analytics/exchange-comparison') return route.fulfill(json({ notComputed: true, reason: 'not_computed_for_this_data', exchanges: [], bestExchange: null, worstExchange: null, venueAlphaBps: null, perSymbolRanking: [] }))
    if (p === '/audit/analytics/whale-correlation') return route.fulfill(json({ available: false, reason: 'not_computed_for_this_data', symbols: [], summaryBySymbol: {}, trades: [] }))
    if (p === '/audit/orders-ledger') return route.fulfill(json(f.ledger))
    if (p === '/audit/exceptions') return route.fulfill(json(f.explain.exceptions))
    if (p === '/audit/rankings') return route.fulfill(json(f.explain.rankings))
    if (p === '/audit/venue-comparison') return route.fulfill(json(f.explain.venues))
    const m = p.match(/^\/audit\/orders\/([^/]+)\/replay$/)
    if (m) {
      const r = f.replays[`${url.searchParams.get('symbol')}:${decodeURIComponent(m[1])}`]
      return route.fulfill(r ? json(r) : json({ error: 'not found' }, 404))
    }
    // Release QA (orders of 2026-12-03, fifth): the routes the newest screens read. Shapes are the routes' own (backend/src/routes).
    const sm = p.match(/^\/audit\/share\/([^/]+)$/)
    if (sm) {
      const sid = decodeURIComponent(sm[1]), sf = fx[sid]
      if (!sf) return route.fulfill(json({ error: 'This score card is no longer available.' }, 404))
      const orders = built(sid, 'orders.json'), fills = (sf.trades as { total: number }).total
      const g = (DEMO_V2_GRADES as unknown as Record<string, { result: { grade?: string; composite?: number }; scoringVersion: string }>)[sid]
      return route.fulfill(json({ ...buildShareCard({ audit: { fillGrade: sf.v1.grade, avgFillScore: sf.v1.score },
        v2: g ? { grade: g.result.grade ?? null, composite: g.result.composite ?? null, scoringVersion: g.scoringVersion } : null, orders: orders.length, fills,
        makerRatio: (built(sid, 'trades.json') as Array<{ isMaker?: boolean }>).filter((t) => t.isMaker).length / fills }),
        period: 'Jan 1 - Jan 31, 2024', exchange: 'BINANCE', dataSource: 'synthetic-demo' }))
    }
    if (p === '/views') return route.fulfill(json({ views: [] }))
    if (p === '/account/onboarding') return route.fulfill(json({ next: 'connectKey', steps: [
      { key: 'connectKey', done: false, optional: false, exchanges: [] }, { key: 'firstSync', done: false, optional: false, state: 'none', finishedAt: null },
      { key: 'firstMeasuredOrder', done: false, optional: false, measuredOrders: 0 }, { key: 'firstSignedReport', done: false, optional: false }, { key: 'exportCheck', done: false, optional: true }] }))
    if (p === '/account/usage') return route.fulfill(json({ asOf: '2026-12-03T12:00:00.000Z', month: '2026-12', syncs: { today: 2, month: 5 }, signedReports: { today: 0, month: 1 }, apiKeyCalls: { today: 14, month: 90 }, exportChecks: { today: 0, month: 0 } }))
    if (p === '/account/status') return route.fulfill(json({ connections: [{ exchange: 'binance', status: 'ok', lastSyncAt: '2026-12-03T09:00:00.000Z', lastSyncPartial: false }], lastMeasurementAt: '2026-12-03T09:04:00.000Z' }))
    if (p === '/preflight/exchanges') return route.fulfill(json({ checkedAt: '2026-12-03T12:04:10.000Z', cached: false, exchanges: [
      { exchange: 'binance', status: 'reachable', httpStatus: 200, latencyMs: 90, checkedAt: '2026-12-03T12:04:10.000Z', detail: 'HTTP 200', source: 'live', pauseRemainingS: 0, accountApi: { host: 'api.binance.com', paused: false, httpStatus: null, pauseRemainingS: 0, retryAfterS: null } },
      { exchange: 'bybit', status: 'reachable', httpStatus: 200, latencyMs: 80, checkedAt: '2026-12-03T12:04:11.000Z', detail: 'HTTP 200' },
      { exchange: 'okx', status: 'unreachable', httpStatus: null, latencyMs: 5000, checkedAt: '2026-12-03T12:04:12.000Z', detail: 'request failed or timed out' }] }))
    return route.fulfill(json({ error: 'not mocked' }, 404))
  })
  await page.route('**/health', (r) => r.fulfill(json({ status: 'ok' })))
  await page.route('**/ml/agents/council/stream', (r) => r.fulfill({ status: 200, contentType: 'text/event-stream',
    // the server's `scope` event: the symbol's fills from the recorded run's packet, the account's fills from the ledger counts
    body: `event: scope\ndata: ${JSON.stringify({ scope: { symbol: 'BTCUSDT', symbolFills: COUNCIL.tradeContext.trade_count, accountFills: (fx['demo-moderate'].ledger as { counts: { fills: number } }).counts.fills } })}\n\nevent: cited_values\ndata: ${JSON.stringify({ citedValues: CITED })}\n\nevent: complete\ndata: ${JSON.stringify({ ...COUNCIL, cached: true })}\n\n` }))
  await page.route('**/ml/agents/council/budget**', (r) => r.fulfill(json({ account: { unitsLeft: 27, deepLeft: 3, quickLeft: 27 }, day: { unitsLeft: 60, deepLeft: 6, quickLeft: 60 }, units: { deep: 9, quick: 1 },
    used: { account: { unitsUsed: 11, unitsLimit: 27 }, day: { unitsUsed: 12, unitsLimit: 72 }, accountToday: { unitsUsed: 12 }, askUnits: 1 } })))
}

/** DOM checks: horizontal overflow, elements past the viewport, overlapping text boxes, axe serious/critical. */
export async function checks(page: Page, name: string) {
  const dom = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const overflow = document.documentElement.scrollWidth - vw
    const wide: string[] = []
    const texts: Array<{ r: DOMRect; t: string }> = []
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      const style = getComputedStyle(el)
      if (style.position === 'fixed' || style.visibility === 'hidden' || style.opacity === '0') continue
      if (r.right > vw + 1 || r.left < -1) {
        let clipped = false
        for (let a = el.parentElement; a; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === 'hidden' || o === 'clip' || o === 'auto' || o === 'scroll') { clipped = true; break } }
        if (!clipped) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`)
      }
      // leaf text boxes inside the first two screens, for the overlap check
      // (text inside a fixed or sticky layer, such as the top bar, is drawn over the page on purpose and is left out)
      let layered = false
      for (let a: HTMLElement | null = el; a; a = a.parentElement) { const pos = getComputedStyle(a).position; if (pos === 'fixed' || pos === 'sticky') { layered = true; break } }
      // text scrolled out of view inside its own scroll box (a table's box) is not drawn, so it cannot overlap anything
      // each line's box is cut to the scroll boxes around it, so a row half hidden at a box's edge only counts where it is drawn
      const clips: DOMRect[] = []
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const o = getComputedStyle(a).overflowY
        if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') clips.push(a.getBoundingClientRect())
      }
      let ctop = r.top, cbottom = r.bottom   // (no named inner function here: tsx would inject a helper that page.evaluate cannot see)
      for (const c of clips) { ctop = Math.max(ctop, c.top); cbottom = Math.min(cbottom, c.bottom) }
      const clippedAway = clips.length > 0 && cbottom - ctop <= 1
      if (!layered && !clippedAway && r.top < window.innerHeight * 2 && el.children.length === 0 && (el.textContent ?? '').trim().length > 1 && !el.closest('[aria-hidden="true"],svg,.sr-only,[data-overlap-ok]')) {
        // one box per line of text: an inline element that wraps has a bounding box that covers its neighbours on the next line
        for (const lr of Array.from(el.getClientRects())) {
          let t2 = lr.top, b2 = lr.bottom
          for (const c of clips) { t2 = Math.max(t2, c.top); b2 = Math.min(b2, c.bottom) }
          if (lr.width > 0 && lr.height > 0 && b2 - t2 > 1) texts.push({ r: new DOMRect(lr.left, t2, lr.width, b2 - t2), t: (el.textContent ?? '').trim().slice(0, 24) })
        }
      }
    }
    const overlaps: string[] = []
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i].r, b = texts[j].r
      const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left), iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (ix > 4 && iy > 4) overlaps.push(`${texts[i].t} x ${texts[j].t}`)
    }
    return { overflow, wide: wide.slice(0, 8), overlaps: overlaps.slice(0, 8) }
  })
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const bad = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`)
  return { name, ...dom, axe: bad }
}
