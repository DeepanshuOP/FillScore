// QA probe for /how-it-works: scroll with real wheel events and report the visible step headings at each stop.
import { chromium } from 'playwright'
import { mock } from './mock'
async function main() {
  const b = await chromium.launch()
  for (const width of [1440, 390]) {
    const ctx = await b.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, hasTouch: width < 600 })
    const page = await ctx.newPage()
    await mock(page, false)
    await page.goto((process.env.QA_BASE ?? 'http://localhost:3101') + '/how-it-works', { waitUntil: 'networkidle' })
    await page.waitForTimeout(1500)
    await page.mouse.move(300, 400)
    for (let i = 0; i < 8; i++) {
      await page.mouse.wheel(0, 500); await page.waitForTimeout(700)
      const heads = await page.evaluate(() => Array.from(document.querySelectorAll('h2,h3')).filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && getComputedStyle(e).opacity !== '0' }).map((e) => e.textContent?.trim()))
      console.log(width, 'scrollY', await page.evaluate(() => Math.round(scrollY)), JSON.stringify(heads))
      if (i % 2 === 1) await page.screenshot({ path: `../.work/release7/hiw-wheel-${width}-${i}.jpg`, type: 'jpeg', quality: 60 })
    }
    await ctx.close()
  }
  await b.close()
}
void main()
