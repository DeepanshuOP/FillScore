/**
 * Worst-case data for server features 1 (orders of 2026-12-03, step 6; the break-ui method): feeds the new column "Against public trades",
 * the coverage card, the Cost per day chart and the period picker the data that breaks layouts, through the offline mock's override, and
 * prints per width: horizontal overflow of the page, text boxes that overlap, axe serious or critical rules, and what a row or card says.
 *   npx tsx e2e-shots/break6.ts [out-dir=../.work/break6]     (production server on QA_BASE, default http://localhost:3101)
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { checks, fx, mock } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
const OUT = resolve(process.argv[2] ?? resolve(__dirname, '../../.work/break6'))
mkdirSync(OUT, { recursive: true })
const WIDTHS = [1440, 1024, 390, 320]
const LONG = 'no public trade on one side within 5 s because the exchange stream had a gap that lasted longer than the allowed window and the fill lies inside that gap '.repeat(2).trim()
const base = (fx['demo-moderate'].trades as { trades: Array<Record<string, unknown>> }).trades
const v = (bps: number | null, side: 'buy' | 'sell', reason: string | null = null) => ({ bps, side, reason, methodVersion: 'fill-vs-public/1' })
const WORST = [
  { ...base[0], side: 'BUY', fillVsPublic: v(123456.789, 'buy') },
  { ...base[1], side: 'SELL', fillVsPublic: v(-987654.321, 'sell') },
  { ...base[2], side: 'BUY', fillVsPublic: v(0.04, 'buy') },
  { ...base[3], side: 'SELL', fillVsPublic: v(null, 'sell', LONG) },
  { ...base[4], side: 'BUY', fillVsPublic: v(null, 'buy', null) },
  { ...base[5], side: 'SELL' },                                                    // the server sent nothing
  { ...base[6], side: 'BUY', fillVsPublic: { bps: 'x', side: 'buy', reason: null, methodVersion: null } },   // not a number
  { ...base[7], side: 'BUY', fillVsPublic: v(Number.MIN_VALUE, 'buy') },
]
const day = (i: number, big: boolean) => {
  const d = new Date(Date.UTC(2023, 0, 1 + i)).toISOString().slice(0, 10)
  if (i % 11 === 5) return { day: d, index: i, orders: 0, totalUsd: null, feesUsd: null, unfilledUsd: null, executionUsd: null }
  const t = big ? 1_234_567.89 * (i % 7 === 0 ? -1 : 1) * (1 + (i % 5)) : 0.01 * (i % 9)
  return { day: d, index: i, orders: 1 + (i % 4), totalUsd: t, feesUsd: Math.abs(t) / 4, unfilledUsd: 0, executionUsd: t - Math.abs(t) / 4 }
}
const months = Array.from({ length: 120 }, (_, i) => { const y = 2015 + Math.floor(i / 12), m = (i % 12) + 1, p = (n: number) => String(n).padStart(2, '0'); return { month: `${y}-${p(m)}`, from: `${y}-${p(m)}-01`, to: m === 12 ? `${y + 1}-01-01` : `${y}-${p(m + 1)}-01`, orders: 1 + i * 997 } })

type Case = { name: string; path: string; over: (p: string, u: URL) => unknown; act?: (page: import('playwright').Page) => Promise<void>; ready: string }
const CASES: Case[] = [
  { name: 'fills-worst-values', path: '/app/fills?userId=demo-moderate', ready: '[data-testid=fills-row]:visible, [data-testid=fills-card]:visible',
    over: (p) => p === '/audit/trades' ? { v1Computed: false, trades: WORST, total: 8, page: 1, pages: 1, fillVsPublicCoverage: { fills: 1234567, covered: 1234566 } } : undefined },
  { name: 'fills-coverage-inconsistent', path: '/app/fills?userId=demo-moderate', ready: '[data-testid=fills-row]:visible, [data-testid=fills-card]:visible',
    over: (p) => p === '/audit/trades' ? { v1Computed: false, trades: WORST.slice(0, 2), total: 2, page: 1, pages: 1, fillVsPublicCoverage: { fills: 5, covered: 9 } } : undefined },
  { name: 'costs-365-days-huge-and-negative', path: '/app/costs?userId=demo-moderate', ready: '[data-testid=cost-by-day-chart]',
    over: (p) => p === '/audit/cost-by-day' ? { available: true, window: null, days: Array.from({ length: 365 }, (_, i) => day(i, true)) } : undefined },
  { name: 'costs-one-day', path: '/app/costs?userId=demo-moderate', ready: '[data-testid=cost-by-day-chart]',
    over: (p) => p === '/audit/cost-by-day' ? { available: true, window: null, days: [day(0, false)] } : undefined },
  { name: 'costs-only-empty-days', path: '/app/costs?userId=demo-moderate', ready: '[data-testid=cost-by-day-chart]',
    over: (p) => p === '/audit/cost-by-day' ? { available: true, window: null, days: [5, 16, 27].map((i) => day(i, false)).map((d) => ({ ...d, orders: 0, totalUsd: null, feesUsd: null, unfilledUsd: null, executionUsd: null })) } : undefined },
  { name: 'picker-120-months', path: '/app/costs?userId=demo-moderate', ready: '[data-testid=header-period]',
    over: (p) => p === '/audit/order-months' ? { months } : undefined,
    act: async (page) => { await page.getByTestId('header-period').click(); await page.getByTestId('period-panel').waitFor(); await page.waitForTimeout(800) } },
]

async function main() {
  const b = await chromium.launch()
  for (const c of CASES) for (const width of WIDTHS) {
    const ctx = await b.newContext({ viewport: { width, height: width < 600 ? 700 : 760 }, hasTouch: width < 600, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    await mock(page, false, c.over)
    await page.goto(BASE + c.path, { waitUntil: 'networkidle', timeout: 60000 })
    await page.locator(c.ready).first().waitFor({ timeout: 30000 })
    await page.waitForTimeout(1200)
    if (c.act) await c.act(page)
    const r = await checks(page, `${c.name}@${width}`)
    // the new column's cells (or cards) say what the data says, never a zero or NaN
    const texts = await page.evaluate(() => [...document.querySelectorAll('[data-testid=fills-against-public], [data-testid=fills-card-against-public], [data-testid=fills-tile-coverage]')].map((e) => (e.textContent ?? '').trim().slice(0, 90)))
    const bad = texts.filter((t) => /NaN|undefined|Infinity|\[object/.test(t))
    const panel = await page.evaluate(() => { const el = document.querySelector('[data-testid=period-panel]'); if (!el) return null; const rect = el.getBoundingClientRect(); const box = el.closest('[role=dialog]') ?? el; const br = box.getBoundingClientRect(); return { panelBottom: Math.round(rect.bottom), boxBottom: Math.round(br.bottom), vh: innerHeight, boxTop: Math.round(br.top) } })
    console.log(JSON.stringify({ case: c.name, width, overflow: r.overflow, wide: r.wide, overlaps: r.overlaps, axe: r.axe, badText: bad, panel, sample: texts.slice(0, 8) }))
    await page.screenshot({ path: resolve(OUT, `${c.name}-${width}.jpg`), type: 'jpeg', quality: 60 })
    await ctx.close()
  }
  await b.close()
}
void main()
