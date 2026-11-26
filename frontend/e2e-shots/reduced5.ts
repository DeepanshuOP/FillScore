/**
 * Reduced-motion pass for design v5 (orders of 2026-11-26, step 4), against a production server on QA_BASE (default
 * http://localhost:3101), answers from the mock.   npx tsx e2e-shots/reduced5.ts
 * Every page with motion is opened with prefers-reduced-motion: reduce, and once more without it as the control (so a page that never
 * animated cannot pass). After the page settles and after the page's own interactions, it counts Web Animations that are running
 * with a duration over 1 ms (CSS transitions and animations, Motion), GSAP pins (.pin-spacer), the Lenis smooth-scroll class, and whether
 * the hero tape's transform changes between two samples (a JS ticker). Under reduce every one of these must be 0 / false.
 */
import { chromium, type Page } from 'playwright'
import { mock } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
const D = '?userId=demo-moderate'
type Spec = { name: string; path: string; act?: (p: Page) => Promise<void> }
const SPECS: Spec[] = [
  { name: 'landing', path: '/', act: async (p) => { await p.mouse.wheel(0, 900); await p.waitForTimeout(600) } },
  { name: 'how-it-works', path: '/how-it-works', act: async (p) => { await p.mouse.wheel(0, 700); await p.waitForTimeout(600) } },
  { name: 'demo', path: '/demo' },
  { name: 'verify', path: '/verify' },
  { name: 'home', path: `/app${D}` },
  { name: 'costs', path: `/app/costs${D}` },
  { name: 'orders+receipt', path: `/app/orders${D}`, act: async (p) => { await p.locator('[data-testid=orders-row]:visible').first().click(); await p.getByTestId('explain-replay').waitFor({ timeout: 15000 }).catch(() => undefined); await p.waitForTimeout(700) } },
  { name: 'fills', path: `/app/fills${D}` },
  { name: 'flagged', path: `/app/flagged${D}` },
  { name: 'compare', path: `/app/compare${D}` },
  { name: 'review', path: `/app/review${D}`, act: async (p) => { await p.getByRole('button', { name: /Start review|Short review/ }).first().click().catch(() => undefined); await p.waitForTimeout(900) } },
  { name: 'reports', path: `/app/reports${D}` },
  { name: 'check', path: '/app/check' },
  { name: 'switcher+palette', path: `/app${D}`, act: async (p) => { await p.locator('[data-testid=account-switcher]:visible').first().click(); await p.waitForTimeout(500); await p.keyboard.press('Escape'); await p.keyboard.press('Control+k'); await p.waitForTimeout(500) } },
]

async function measure(p: Page) {
  return p.evaluate(async () => {
    const strip = document.querySelector('.fs-hero-strip') as HTMLElement | null
    const t1 = strip?.style.transform ?? ''
    await new Promise((r) => setTimeout(r, 400))
    const t2 = strip?.style.transform ?? ''
    // every animation seen since the page started (an init script samples each frame), so short entrances are not missed
    const running = [...((window as unknown as { __anims?: Set<string> }).__anims ?? [])]
    return { running: [...new Set(running)], pins: document.querySelectorAll('.pin-spacer').length, lenis: document.documentElement.classList.contains('lenis'), ticker: t1 !== t2 }
  })
}

async function main() {
  const b = await chromium.launch()
  let failed = 0
  for (const s of SPECS) {
    const res: Record<string, Awaited<ReturnType<typeof measure>>> = {}
    for (const mode of ['reduce', 'no-preference'] as const) {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: mode })
      const page = await ctx.newPage()
      await mock(page, false)
      // a string, not a function: tsx wraps functions in a helper (__name) that does not exist in the page
      await page.addInitScript(`(() => {
        const seen = new Set(); window.__anims = seen
        setInterval(() => {
          for (const a of document.getAnimations()) {
            const t = a.effect && a.effect.getComputedTiming()
            // colour, radius, outline and transform-origin transitions move nothing, so they are allowed; keyframes, Motion and
            // transform or opacity transitions are not
            const name = a.animationName || a.transitionProperty || 'web-animation'
            if (a.playState === 'running' && t && Number(t.duration) > 1 && !/color|radius|outline|transform-origin/.test(name)) seen.add(name)
          }
        }, 16)
      })()`)
      await page.goto(BASE + s.path, { waitUntil: 'networkidle', timeout: 60000 })
      await page.waitForTimeout(1200)
      const first = await measure(page)
      if (s.act) await s.act(page)
      const second = await measure(page)
      res[mode] = { running: [...new Set([...first.running, ...second.running])], pins: Math.max(first.pins, second.pins), lenis: first.lenis || second.lenis, ticker: first.ticker || second.ticker }
      await ctx.close()
    }
    const r = res.reduce, c = res['no-preference']
    const bad = r.running.length > 0 || r.pins > 0 || r.lenis || r.ticker
    if (bad) failed++
    console.log(`${bad ? 'FAIL' : 'PASS'} ${s.name.padEnd(18)} reduce: running=[${r.running.join(',')}] pins=${r.pins} lenis=${r.lenis} ticker=${r.ticker} | control: running=[${c.running.join(',')}] pins=${c.pins} lenis=${c.lenis} ticker=${c.ticker}`)
  }
  await b.close()
  console.log(failed ? `FAILED: ${failed}` : 'ALL PASS')
  process.exit(failed ? 1 : 0)
}
void main()
