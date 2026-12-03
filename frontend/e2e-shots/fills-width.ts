/**
 * Does the Fills table scroll sideways? Prints, per viewport width, the table box's scrollWidth against its clientWidth (a difference above
 * 1 px means a horizontal scroll bar). Read-only measurement of a production server (QA_BASE, default http://localhost:3101), offline mock.
 *   npx tsx e2e-shots/fills-width.ts
 */
import { chromium } from 'playwright'
import { mock } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
async function main() {
  const b = await chromium.launch()
  for (const width of [1440, 1280, 1024, 768]) {
    const ctx = await b.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => console.log('pageerror:', e.message.slice(0, 200)))
    page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text().slice(0, 300)) })
    await mock(page, false)
    await page.goto(`${BASE}/app/fills?userId=demo-moderate`, { waitUntil: 'networkidle', timeout: 60000 })
    await page.locator('[data-testid=fills-row]:visible').first().waitFor({ timeout: 30000 }).catch(async () => { console.log(width, 'no rows; page text:', (await page.locator('body').innerText()).slice(0, 300).replace(/\n+/g, ' | ')); throw new Error('no rows') })
    const m = await page.evaluate(() => {
      const t = document.querySelector('table')!
      const box = t.parentElement!
      return { box: box.clientWidth, scroll: box.scrollWidth, table: Math.round(t.getBoundingClientRect().width) }
    })
    console.log(width, JSON.stringify(m), m.scroll - m.box > 1 ? 'scrolls sideways' : 'fits')
    await ctx.close()
  }
  await b.close()
}
void main()
