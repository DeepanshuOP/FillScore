/**
 * Worst-case data for Usage and Status (orders of 2026-12-03, fifth, A2; the break-ui method). Through the offline mock's override:
 * huge counts, a 300-character venue detail, a pause of a million seconds, a venue with no fields, an unknown status word, a
 * connection list of 12 exchanges with long names, a null last-measurement. Per width: page overflow, overlapping text, axe serious/critical.
 *   npx tsx e2e-shots/break7.ts [out-dir=../.work/break7]   (production server on QA_BASE, default http://localhost:3101)
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { checks, mock } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
const OUT = resolve(process.argv[2] ?? resolve(__dirname, '../../.work/break7'))
mkdirSync(OUT, { recursive: true })
const LONG = 'request failed because the upstream connection was reset by peer after a handshake that lasted longer than allowed '.repeat(3).trim()
const USAGE = { asOf: '2026-12-03T12:00:00.000Z', month: '2026-12', syncs: { today: 9999999999, month: 123456789012 }, signedReports: { today: 0, month: 0 },
  apiKeyCalls: { today: 1234567, month: 98765432 }, exportChecks: { today: 1, month: 1 } }
const PREFLIGHT = { checkedAt: '2026-12-03T12:04:10.000Z', cached: false, exchanges: [
  { exchange: 'binance', status: 'rate_limited', httpStatus: 418, latencyMs: 0, checkedAt: '2026-12-03T12:04:10.000Z', detail: LONG, source: 'governor_paused', pauseRemainingS: 1000000, retryAfterS: 1000000,
    accountApi: { host: 'api.binance.com', paused: true, httpStatus: 418, pauseRemainingS: 987654, retryAfterS: 987654 } },
  { exchange: 'bybit', status: 'something_new' },
  { exchange: 'okx', status: 'unreachable', httpStatus: null, latencyMs: 5000, checkedAt: '2026-12-03T12:04:12.000Z', detail: LONG }] }
const CONNS = Array.from({ length: 12 }, (_, i) => ({ exchange: `exchange-with-a-very-long-name-number-${i}-and-more-letters`, status: i % 2 ? 'ok' : 'revoked-by-the-venue-after-a-long-time', lastSyncAt: i % 3 ? '2026-12-03T09:00:00.000Z' : null, lastSyncPartial: i % 2 === 0 }))
const OVER = (p: string): unknown => p === '/account/usage' ? USAGE : p === '/preflight/exchanges' ? PREFLIGHT
  : p === '/account/status' ? { connections: CONNS, lastMeasurementAt: null } : undefined

async function main() {
  const b = await chromium.launch()
  let bad = 0
  for (const [name, path] of [['usage', '/app/settings?section=usage'], ['status', '/status']] as const) for (const width of [1440, 1024, 390, 320]) {
    const ctx = await b.newContext({ viewport: { width, height: 900 }, hasTouch: width < 600 })
    const page = await ctx.newPage()
    await mock(page, true, OVER)
    await page.goto(BASE + path, { waitUntil: 'networkidle' })
    await page.waitForTimeout(2000)
    const r = await checks(page, `${name}-${width}`)
    await page.screenshot({ path: resolve(OUT, `${name}-${width}.jpg`), type: 'jpeg', quality: 60, fullPage: true })
    const flagged = r.overflow > 1 || r.wide.length || r.overlaps.length || r.axe.length
    if (flagged) bad++
    console.log(flagged ? 'BAD' : 'ok ', JSON.stringify(r))
    await ctx.close()
  }
  await b.close()
  console.log('bad states:', bad)
}
void main()
