/**
 * Checks of the receipt sheet (orders of 2026-11-26, step 2), against a production server on QA_BASE (default http://localhost:3101),
 * answers from the mock (mock.ts), the stored public trades of a demo order added to its replay as the backend serves them.
 *   npx tsx e2e-shots/receipt5.ts
 * Desktop 1440: title "<SYMBOL> · <side> <type>"; receipt left of the chart and level with it; no black strip (no .fs-r-slot, nothing dark
 * across the top of the sheet); the chart's x axis shows at least 3 ticks; the placement sentence is above the chart when the order was placed
 * before the window; no hyphen-minus before a figure anywhere on the receipt. Phone 390: the sheet fills the screen; chart under the receipt.
 */
import { chromium, type Page } from 'playwright'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fx, mock } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
const D = '?userId=demo-moderate'
type Cut = { windows: Record<string, { symbol: string; arrivalMs: number; fromMs: number; toMs: number; total: number; truncated: boolean; files: unknown[]; prints: unknown[] }> }
const CUT: Cut = JSON.parse(readFileSync(resolve(__dirname, '../../ml-service/demo_v2/out/demo-moderate/prints.json'), 'utf8'))
const replays = (fx['demo-moderate'] as unknown as { replays: Record<string, unknown> }).replays
const IDS = Object.keys(CUT.windows).filter((k) => replays[`${CUT.windows[k].symbol}:${k}`])
let failed = 0
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : detail) }

async function openReceipt(b: Awaited<ReturnType<typeof chromium.launch>>, width: number, id: string): Promise<Page> {
  const ctx = await b.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, hasTouch: width < 600 })
  const page = await ctx.newPage()
  await mock(page, false, (p, url) => {
    const m = p.match(/^\/audit\/orders\/([^/]+)\/replay$/)
    if (!m) return undefined
    const oid = decodeURIComponent(m[1]), w = CUT.windows[oid]
    const base = structuredClone(replays[`${url.searchParams.get('symbol')}:${oid}`] ?? null) as Record<string, unknown> | null
    return base && w ? { ...base, prints: { symbol: w.symbol, arrivalMs: w.arrivalMs, fromMs: w.fromMs, toMs: w.toMs, total: w.total, truncated: w.truncated, files: w.files, prints: w.prints } } : undefined
  })
  await page.goto(BASE + `/app/orders${D}`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.getByPlaceholder('Symbol or order id').fill(id)
  await page.waitForTimeout(700)
  await page.locator('[data-testid=orders-row]:visible, [data-testid=orders-card]:visible').first().click()
  await page.getByTestId('receipt-price-chart').waitFor({ timeout: 20000 })
  await page.waitForTimeout(900)
  return page
}

async function main() {
  const b = await chromium.launch()
  for (const id of IDS.slice(0, 6)) {
    const page = await openReceipt(b, 1440, id)
    // a string, not a function: tsx wraps named functions in a helper (__name) that does not exist in the page
    const r = await page.evaluate(`(() => {
      const box = (s) => { const e = document.querySelector(s); if (!e) return null; const x = e.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom, w: x.width } }
      const ticks = [...document.querySelectorAll('[data-testid=receipt-price-chart] svg text')].map((e) => e.textContent || '').filter((t) => /^\\d\\d:\\d\\d:\\d\\d(\\.\\d+)?$/.test(t))
      const q = (s) => document.querySelector(s)
      return {
        title: (q('.fs-sheet h2') || {}).textContent || '',
        receipt: box('.fs-sheet .fs-receipt'), chart: box('.fs-sheet-chart'), sheet: box('.fs-sheet'),
        slot: !!q('.fs-r-slot'), ticks,
        placement: q('[data-testid=receipt-placement]') ? q('[data-testid=receipt-placement]').textContent : null,
        receiptText: (q('.fs-sheet .fs-receipt') || {}).textContent || '',
        fillsHeading: (q('.fs-sheet .fs-receipt .sec') || {}).textContent || '',
        glossCount: document.querySelectorAll('[data-testid=receipt-gloss]').length,
        infoLabels: [...document.querySelectorAll('.fs-sheet button[aria-label^="About:"]')].map((e) => e.getAttribute('aria-label')),
      }
    })()`) as { title: string; receipt: { l: number; r: number; t: number } | null; chart: { l: number; r: number; t: number } | null; slot: boolean; ticks: string[]; placement: string | null; receiptText: string; fillsHeading: string; glossCount: number; infoLabels: string[] }
    const label = id.slice(-12)
    check(`${label}: title "<SYMBOL> · <side> <type>"`, /^[A-Z0-9]+ · (Buy|Sell) (limit|market)$/.test(r.title), r.title)
    check(`${label}: receipt left of chart, same top`, !!r.receipt && !!r.chart && r.receipt.r <= r.chart.l + 1 && Math.abs(r.receipt.t - r.chart.t) < 4, JSON.stringify([r.receipt, r.chart]))
    check(`${label}: no black strip`, !r.slot)
    check(`${label}: at least 3 time ticks`, r.ticks.length >= 3, JSON.stringify(r.ticks))
    check(`${label}: no hyphen-minus before a figure on the receipt`, !/(^|[\s(])-[$\d]/.test(r.receiptText), r.receiptText.match(/.{0,12}[\s(]-[$\d].{0,8}/)?.[0] ?? '')
    // step 7 (Deepanshu's decisions): "Fills (UTC)" heading, the four glosses in the Notes, info buttons on the two measured parts, no signed zero
    check(`${label}: heading is FILLS (UTC)`, r.fillsHeading === 'FILLS (UTC)', r.fillsHeading)
    check(`${label}: four glosses in the Notes`, r.glossCount === 4, String(r.glossCount))
    check(`${label}: info buttons on Spread paid and Impact and timing`, r.infoLabels.includes('About: Spread paid') && r.infoLabels.includes('About: Impact and timing'), JSON.stringify(r.infoLabels))
    check(`${label}: no signed zero on the receipt`, !/[−-]\$?0\.00(?!\d)/.test(r.receiptText), r.receiptText.match(/.{0,10}[−-]\$?0\.00.{0,6}/)?.[0] ?? '')
    if (r.placement) check(`${label}: placement sentence shape`, /^Order placed \d\d:\d\d:\d\d UTC, .+ before the first fill$/.test(r.placement), r.placement)
    if (id === IDS[0]) {
      // the gloss popover opens above the sheet (it is not hidden behind it) and holds the gloss
      await page.getByRole('button', { name: 'About: Spread paid' }).click()
      await page.waitForTimeout(400)
      const pop = await page.evaluate(`(() => {
        const w = [...document.querySelectorAll('[data-radix-popper-content-wrapper]')].pop()
        if (!w) return null
        const x = w.getBoundingClientRect(), hit = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2)
        return { onTop: !!hit && w.contains(hit), text: w.textContent }
      })()`) as { onTop: boolean; text: string } | null
      check(`${label}: the Spread paid gloss opens on top of the sheet`, !!pop && pop.onTop && pop.text.startsWith('Spread paid:'), JSON.stringify(pop))
    }
    console.log('  info', label, r.title, '| ticks', r.ticks.join(' '), '| placement:', r.placement ?? '(line inside the chart)')
    await page.context().close()
  }
  const phone = await openReceipt(b, 390, IDS[0])
  const p = await phone.evaluate(`(() => {
    const s = document.querySelector('.fs-sheet').getBoundingClientRect()
    const rc = document.querySelector('.fs-sheet .fs-receipt').getBoundingClientRect(), ch = document.querySelector('.fs-sheet-chart').getBoundingClientRect()
    return { w: s.width, h: s.height, left: s.left, top: s.top, vw: innerWidth, vh: innerHeight, chartBelow: ch.top >= rc.bottom - 1 }
  })()`) as { w: number; h: number; left: number; top: number; vw: number; vh: number; chartBelow: boolean }
  check('phone: the sheet is full screen', p.w === p.vw && p.h === p.vh && p.left === 0 && p.top === 0, JSON.stringify(p))
  check('phone: chart under the receipt', p.chartBelow)
  await b.close()
  console.log(failed ? `${failed} FAILED` : 'ALL PASS')
  process.exit(failed ? 1 : 0)
}
void main()
