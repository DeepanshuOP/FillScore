import { mkdirSync, writeFileSync, renameSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Design v6 capture run (order 2026-12-18, D3). Only runs with V6_CAPTURE=1:
 *   V6_CAPTURE=1 npx playwright test -c playwright.v6.config.ts capture
 * Writes into <repo>/.work/design-v6/ (gitignored): screenshots at 1440 and 390, light and dark, a scroll video per direction at 1440 and
 * at 390 (light), and metrics.json with LCP and CLS per direction on a throttled mobile profile (Slow 4G: 1.6 Mbit/s down, 750 kbit/s up,
 * 150 ms RTT; CPU 4x slower; 390 x 844). The numbers come from the browser's own PerformanceObserver entries (largest-contentful-paint,
 * layout-shift without recent input), five runs each, median reported. The hosted API is woken first so a cold start (27.6 s measured)
 * does not sit inside a run; the cold start is reported separately in DIRECTIONS.md.
 */
const OUT = path.resolve(__dirname, '../../.work/design-v6')
const DIRS = ['a', 'b', 'c'] as const
const THEMES = ['light', 'dark'] as const
const SIZES = { '1440': { width: 1440, height: 900 }, '390': { width: 390, height: 844 } } as const

test.skip(!process.env.V6_CAPTURE, 'capture run only with V6_CAPTURE=1')
test.describe.configure({ mode: 'serial' })
test.setTimeout(300_000)

async function settle(page: Page, ms = 5000) {
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(ms)
}

async function scrollToY(page: Page, y: number) {
  await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' as ScrollBehavior }), y)
  await page.waitForTimeout(1600)
}

async function offsetOf(page: Page, sel: string) {
  return page.evaluate((s) => { const el = document.querySelector(s); return el ? el.getBoundingClientRect().top + window.scrollY : 0 }, sel)
}

test.beforeAll(async ({ request }) => {
  mkdirSync(OUT, { recursive: true })
  // wake the hosted API (read-only GET of the public health route); allow up to a minute
  await request.get('/api/health', { timeout: 90_000 }).catch(() => undefined)
})

for (const d of DIRS) {
  for (const theme of THEMES) {
    for (const [size, vp] of Object.entries(SIZES)) {
      test(`screenshots ${d} ${theme} ${size}`, async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 })
        const page = await ctx.newPage()
        const base = `${OUT}/${d}-${theme}-${size}`
        await page.goto(`/design-lab/v6/${d}?theme=${theme}`)
        await settle(page, 6000)
        await page.screenshot({ path: `${base}-1-hero.png` })
        const second = d === 'b' ? '.b-pin' : d === 'a' ? '.a-s2' : '.c-s2'
        const y2 = await offsetOf(page, second)
        await scrollToY(page, d === 'b' && size === '1440' ? y2 + vp.height * 0.9 : Math.max(0, y2 - 40))
        await page.screenshot({ path: `${base}-2-section.png` })
        await scrollToY(page, (await offsetOf(page, '#demos')) - 20)
        await page.screenshot({ path: `${base}-3-demos.png` })
        await page.goto(`/design-lab/v6/${d}/app?theme=${theme}`)
        await expect(page.getByTestId('v6-tiles')).toBeVisible({ timeout: 100_000 })
        await settle(page, 1500)
        await page.screenshot({ path: `${base}-4-home.png` })
        await ctx.close()
      })
    }
  }
}

// the loading rule on screen: the audit answer held for 14 s, cards photographed at 1 s (skeleton), 4 s (words) and 9.5 s (stored copy)
for (const d of DIRS) {
  test(`loading states ${d}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: SIZES['1440'] })
    const page = await ctx.newPage()
    await page.route('**/api/audit/v2**', async (route) => { await new Promise((r) => setTimeout(r, 14_000)); await route.continue() })
    await page.goto(`/design-lab/v6/${d}?theme=light#demos`)
    const cards = page.getByTestId('v6-cards')
    await expect(cards).toBeVisible()
    await cards.scrollIntoViewIfNeeded()
    await page.waitForTimeout(1000)
    await cards.screenshot({ path: `${OUT}/${d}-states-1-skeleton.png` })
    await page.waitForTimeout(3200)
    await cards.screenshot({ path: `${OUT}/${d}-states-2-words.png` })
    await page.waitForTimeout(5500)
    await cards.screenshot({ path: `${OUT}/${d}-states-3-stored-copy.png` })
    await ctx.close()
  })
}

async function recordVideo(browser: Browser, d: string, size: keyof typeof SIZES) {
  const vp = SIZES[size]
  const dir = `${OUT}/_video-${d}-${size}`
  const ctx = await browser.newContext({ viewport: vp, recordVideo: { dir, size: vp } })
  const page = await ctx.newPage()
  await page.goto(`/design-lab/v6/${d}?theme=light`)
  await settle(page, 4500)
  const total = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
  const steps = 36
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, Math.ceil(total / steps))
    await page.waitForTimeout(450)
  }
  await page.waitForTimeout(1500)
  const video = page.video()
  await ctx.close()
  renameSync(await video!.path(), `${OUT}/${d}-light-${size}.webm`)
}

for (const d of DIRS) {
  test(`video ${d} 1440`, async ({ browser }) => { await recordVideo(browser, d, '1440') })
  test(`video ${d} 390`, async ({ browser }) => { await recordVideo(browser, d, '390') })
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

for (const d of DIRS) {
  test(`LCP and CLS of hero ${d}, throttled mobile profile`, async ({ browser }) => {
    const result: Record<string, unknown> = {
      profile: 'Slow 4G (1.6 Mbit/s down, 750 kbit/s up, 150 ms RTT), CPU 4x, 390x844 at 2x, Chromium; 5 runs; median', measuredAt: new Date().toISOString(),
    }
    const lcps: number[] = [], clsHero: number[] = [], clsFull: number[] = []
    for (let run = 0; run < 5; run++) {
      const ctx = await browser.newContext({ viewport: SIZES['390'], deviceScaleFactor: 2, isMobile: true, hasTouch: true })
      const page = await ctx.newPage()
      const cdp = await ctx.newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 })
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
      await page.addInitScript(() => {
        const w = window as unknown as { __lcp: number; __cls: number }
        w.__lcp = 0; w.__cls = 0
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lcp = e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
        new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value }).observe({ type: 'layout-shift', buffered: true })
      })
      await page.goto(`/design-lab/v6/${d}?theme=light`, { waitUntil: 'load' })
      await page.waitForTimeout(14_000) // past the data, the headline reveal and the 8 s saved-copy rule
      const hero = await page.evaluate(() => { const w = window as unknown as { __lcp: number; __cls: number }; return { lcp: w.__lcp, cls: w.__cls } })
      lcps.push(hero.lcp); clsHero.push(hero.cls)
      // the whole page: scroll through it by wheel steps, as a visitor would, and read CLS again
      const total = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
      for (let i = 0; i < 12; i++) { await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior }), (total / 12) * (i + 1)); await page.waitForTimeout(500) }
      clsFull.push(await page.evaluate(() => (window as unknown as { __cls: number }).__cls))
      await ctx.close()
    }
    result[d] = { lcpMs: lcps.map(Math.round), lcpMedianMs: Math.round(median(lcps)), clsHero: clsHero.map((v) => +v.toFixed(4)), clsHeroMedian: +median(clsHero).toFixed(4), clsFullScroll: clsFull.map((v) => +v.toFixed(4)), clsFullScrollMedian: +median(clsFull).toFixed(4) }
    writeFileSync(`${OUT}/metrics-${d}.json`, JSON.stringify(result, null, 2))
    console.log(JSON.stringify(result, null, 2))
  })
}
