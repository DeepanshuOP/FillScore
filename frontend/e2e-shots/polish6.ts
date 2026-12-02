/**
 * The images of the production polish (orders of 2026-12-03, step 6): six JPEGs of the production build in docs/design/v5/built/polish/.
 * Loading shots hold every data answer back for LOAD_MS (a second route that waits, then falls through to the fixture) and
 * capture while it is still pending, so they show the first paint a visitor sees before the data arrives. The loaded shots
 * show the same pages after the answers came. Every answer is the offline demo fixture (mock.ts: demo-moderate); no database.
 *   npx tsx e2e-shots/polish6.ts [out-dir=../docs/design/v5/built/polish]    (against a production server on QA_BASE, default http://localhost:3101)
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { mock } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
const OUT = resolve(process.argv[2] ?? resolve(__dirname, '../../docs/design/v5/built/polish'))
mkdirSync(OUT, { recursive: true })
const D = '?userId=demo-moderate'
const LOAD_MS = 20000

// hold: 'api' keeps back every data answer (the Fills table); 'council' keeps back only the recorded run's stream, so the audit
// is already on the page and the four cards are the part still loading (what a demo visitor sees: the server gives them the audit).
type Shot = { file: string; path: string; width: number; hold?: 'api' | 'council'; full?: boolean; openRecorded?: boolean }
const SHOTS: Shot[] = [
  { file: 'fills-loading-1440', path: `/app/fills${D}`, width: 1440, hold: 'api' },
  { file: 'fills-loaded-1440', path: `/app/fills${D}`, width: 1440 },
  { file: 'ai-review-loading-1440', path: `/app/review${D}`, width: 1440, hold: 'council' },
  { file: 'ai-review-recorded-1440', path: `/app/review${D}`, width: 1440, full: true },
  { file: 'ai-review-recorded-text-1440', path: `/app/review${D}`, width: 1440, full: true, openRecorded: true },
  { file: 'fills-loading-390-phone', path: `/app/fills${D}`, width: 390, hold: 'api' },
]

async function main() {
  const b = await chromium.launch()
  for (const s of SHOTS) {
    const ctx = await b.newContext({ viewport: { width: s.width, height: s.width < 600 ? 844 : 900 }, colorScheme: 'light', hasTouch: s.width < 600, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    await page.addInitScript(() => localStorage.setItem('fs-theme-v5', 'light'))
    await mock(page, false)
    if (s.hold) {
      // registered after mock(), so it runs first: hold the answers, then hand the request on to the fixture route
      const pattern = s.hold === 'council' ? '**/ml/agents/council/stream' : '**/api/**'
      await page.route(pattern, async (route) => {
        const p = new URL(route.request().url()).pathname
        if (!/\/(auth|analytics)\//.test(p)) await new Promise((r) => setTimeout(r, LOAD_MS))
        await route.fallback()
      })
      await page.goto(BASE + s.path, { waitUntil: 'domcontentloaded', timeout: 60000 })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(1500)
    } else {
      await page.goto(BASE + s.path, { waitUntil: 'networkidle', timeout: 60000 })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(1800)
    }
    if (s.openRecorded) {
      const toggle = page.getByText('Show the recorded text').first()
      await toggle.scrollIntoViewIfNeeded()
      await toggle.click()
      await page.waitForTimeout(600)
    }
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    await page.screenshot({ path: resolve(OUT, `${s.file}.jpg`), type: 'jpeg', quality: 72, fullPage: !!s.full && height <= 2600 })
    console.log(s.file, 'height', height)
    await ctx.close()
  }
  await b.close()
}
void main()
