/**
 * The images of the built design v5 (orders of 2026-11-26, step 6): at most 16 JPEGs of the production build in docs/design/v5/built/.
 * Desktop 1440 light for ten screens (landing, Home, Costs, Orders, receipt with its price chart, Fills, AI review, Reports, Check,
 * Settings), desktop dark for three (Home, Costs, receipt), phone 390 for three (Home, Costs, receipt).
 * Every API call is answered from the offline demo fixtures (mock.ts); the receipt gets the stored public trades of a demo order (the
 * committed window cut from the checksummed daily file, as the backend serves it).
 *   npx tsx e2e-shots/built5.ts [out-dir=../docs/design/v5/built]     (against a production server on QA_BASE, default http://localhost:3101)
 */
import { chromium, type Page } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fx, mock } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
const OUT = resolve(process.argv[2] ?? resolve(__dirname, '../../docs/design/v5/built'))
mkdirSync(OUT, { recursive: true })
const D = '?userId=demo-moderate'
type Cut = { windows: Record<string, { symbol: string; arrivalMs: number; fromMs: number; toMs: number; total: number; truncated: boolean; files: unknown[]; prints: unknown[] }> }
const CUT: Cut = JSON.parse(readFileSync(resolve(__dirname, '../../ml-service/demo_v2/out/demo-moderate/prints.json'), 'utf8'))
const replays = (fx['demo-moderate'] as unknown as { replays: Record<string, unknown> }).replays
const RECEIPT_ID = Object.keys(CUT.windows).filter((k) => replays[`${CUT.windows[k].symbol}:${k}`])[7]

type Shot = { file: string; path: string; width: number; theme: 'light' | 'dark'; signed?: boolean; receipt?: boolean; full?: boolean }
const SHOTS: Shot[] = [
  { file: 'landing-1440-light', path: '/', width: 1440, theme: 'light' },
  { file: 'home-1440-light', path: `/app${D}`, width: 1440, theme: 'light', full: true },
  { file: 'costs-1440-light', path: `/app/costs${D}`, width: 1440, theme: 'light', full: true },
  { file: 'orders-1440-light', path: `/app/orders${D}`, width: 1440, theme: 'light' },
  { file: 'receipt-1440-light', path: `/app/orders${D}`, width: 1440, theme: 'light', receipt: true },
  { file: 'fills-1440-light', path: `/app/fills${D}`, width: 1440, theme: 'light' },
  { file: 'ai-review-1440-light', path: `/app/review${D}`, width: 1440, theme: 'light', full: true },
  { file: 'reports-1440-light', path: `/app/reports${D}`, width: 1440, theme: 'light' },
  { file: 'check-1440-light', path: '/app/check', width: 1440, theme: 'light' },
  { file: 'settings-1440-light', path: '/app/settings', width: 1440, theme: 'light', signed: true },
  { file: 'home-1440-dark', path: `/app${D}`, width: 1440, theme: 'dark', full: true },
  { file: 'costs-1440-dark', path: `/app/costs${D}`, width: 1440, theme: 'dark', full: true },
  { file: 'receipt-1440-dark', path: `/app/orders${D}`, width: 1440, theme: 'dark', receipt: true },
  { file: 'home-390-phone', path: `/app${D}`, width: 390, theme: 'light', full: true },
  { file: 'costs-390-phone', path: `/app/costs${D}`, width: 390, theme: 'light', full: true },
  { file: 'receipt-390-phone', path: `/app/orders${D}`, width: 390, theme: 'light', receipt: true },
]

async function open(b: Awaited<ReturnType<typeof chromium.launch>>, s: Shot): Promise<Page> {
  const ctx = await b.newContext({ viewport: { width: s.width, height: s.width < 600 ? 844 : 900 }, colorScheme: s.theme, hasTouch: s.width < 600, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  await page.addInitScript((t) => localStorage.setItem('fs-theme-v5', t), s.theme)
  await mock(page, !!s.signed, (p, url) => {
    const m = p.match(/^\/audit\/orders\/([^/]+)\/replay$/)
    if (!m) return undefined
    const id = decodeURIComponent(m[1]), w = CUT.windows[id]
    const base = structuredClone(replays[`${url.searchParams.get('symbol')}:${id}`] ?? null) as Record<string, unknown> | null
    return base && w ? { ...base, prints: { symbol: w.symbol, arrivalMs: w.arrivalMs, fromMs: w.fromMs, toMs: w.toMs, total: w.total, truncated: w.truncated, files: w.files, prints: w.prints } } : undefined
  })
  await page.goto(BASE + s.path, { waitUntil: 'networkidle', timeout: 60000 })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1800)
  return page
}

async function main() {
  const b = await chromium.launch()
  for (const s of SHOTS) {
    const page = await open(b, s)
    if (s.receipt) {
      await page.getByPlaceholder('Symbol or order id').fill(RECEIPT_ID).catch(() => undefined)
      await page.waitForTimeout(700)
      await page.locator('[data-testid=orders-row]:visible, [data-testid=orders-card]:visible').first().click()
      await page.getByTestId('receipt-price-chart').waitFor({ timeout: 20000 })
      await page.waitForTimeout(1200)
      await page.getByTestId('receipt-price-chart').scrollIntoViewIfNeeded()
    }
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    await page.screenshot({ path: resolve(OUT, `${s.file}.jpg`), type: 'jpeg', quality: 72, fullPage: !!s.full, ...(s.full && height > 2200 ? { fullPage: false } : {}) })
    console.log(s.file, 'height', height)
    await page.context().close()
  }
  await b.close()
}
void main()
