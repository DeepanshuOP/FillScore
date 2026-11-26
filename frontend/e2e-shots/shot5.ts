/**
 * One screenshot of a page of the production build with the offline mock (mock.ts): a helper for looking at a change.
 *   npx tsx e2e-shots/shot5.ts <path> <width> <out.png> [dark] [signed] [full]     (QA_BASE, default http://localhost:3101)
 */
import { chromium } from 'playwright'
import { mock } from './mock'

async function main() {
  const [path, width, out, ...flags] = process.argv.slice(2)
  const b = await chromium.launch()
  const w = Number(width)
  const ctx = await b.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, colorScheme: flags.includes('dark') ? 'dark' : 'light', hasTouch: w < 600 })
  const page = await ctx.newPage()
  await page.addInitScript((t) => localStorage.setItem('fs-theme-v5', t), flags.includes('dark') ? 'dark' : 'light')
  await mock(page, flags.includes('signed'))
  await page.goto((process.env.QA_BASE ?? 'http://localhost:3101') + path, { waitUntil: 'networkidle', timeout: 60000 })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1800)
  await page.screenshot({ path: out, fullPage: flags.includes('full') })
  await b.close()
}
void main()
