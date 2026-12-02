// Probe: what is on the AI review page while every data answer is held back (used for the polish images of 2026-12-03).
//   npx tsx e2e-shots/probe-review-loading.ts [waitMs=1500]     (production server on QA_BASE, default http://localhost:3101)
import { chromium } from 'playwright'
import { mock } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
const WAIT = Number(process.argv[2] ?? 1500)

async function main() {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  const page = await ctx.newPage()
  await mock(page, false)
  await page.route('**/api/**', async (route) => {
    const p = new URL(route.request().url()).pathname
    if (!/\/(auth|analytics)\//.test(p)) await new Promise((r) => setTimeout(r, 20000))
    await route.fallback()
  })
  await page.goto(`${BASE}/app/review?userId=demo-moderate`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(WAIT)
  const info = await page.evaluate(`(function () {
    var sk = Array.prototype.slice.call(document.querySelectorAll('[data-testid=council-skeleton]'));
    var status = Array.prototype.slice.call(document.querySelectorAll('[role=status]')).map(function (e) { return { text: e.textContent, opacity: getComputedStyle(e).opacity, h: e.offsetHeight }; });
    var chain = [];
    for (var e = sk[0] || null; e && e !== document.body; e = e.parentElement) chain.push(e.tagName.toLowerCase() + ' op=' + getComputedStyle(e).opacity + ' vis=' + getComputedStyle(e).visibility);
    return { skeletons: sk.length, firstSkeletonChain: chain.slice(0, 8), status: status, mainText: ((document.querySelector('main') || {}).textContent || '').slice(0, 300) };
  })()`)
  console.log(JSON.stringify(info, null, 1))
  await b.close()
}
void main()
