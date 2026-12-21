import { expect, test, type Page } from '@playwright/test'
import { COVERAGE, DAYS, EXC, ORDERS, SCORE, V2 } from '../app/ui/v8/home/fixtures'

/**
 * Design v8.1, item 1: no console error on either lab page, at 390 and 1440, in a production build with DESIGN_LAB=1.
 * The page is given a healthy API (a signed-out refresh answers 204, the audit routes answer the hand fixtures): an unreachable API
 * is a different state and logs the browser's own network error. A console error, an uncaught exception or an unanswered request
 * fails the test. (Cause of the dev overlay's "1 Issue", fixed in AuthContext: `app/context/AuthContext.test.tsx`.)
 */
const AUDIT: Record<string, unknown> = { score: SCORE, v2: V2, 'orders-summary': ORDERS, 'cost-by-day': DAYS, coverage: COVERAGE, exceptions: EXC }

async function healthyApi(page: Page, unanswered: string[]) {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/auth/refresh') return route.fulfill({ status: 204 })
    const name = /^\/api\/audit\/([a-z0-9-]+)$/.exec(url.pathname)?.[1]
    if (name && name in AUDIT) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(AUDIT[name]) })
    unanswered.push(url.pathname)
    return route.fulfill({ status: 204 })
  })
}

/**
 * Item 2: the hero headline. The chip (mini tape | effective cost) sits in one no-break element with "cost", so at every width the
 * element has a single line box and the word and the chip share a line; at 1440 the headline is two lines and the top of the product
 * window shows above the fold of a 1440 x 900 window, under 112 px of hero top padding.
 */
for (const width of [1440, 1024, 768, 390]) {
  test(`hero at ${width}px: "cost" and its chip stay on one line`, async ({ page }) => {
    await healthyApi(page, [])
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/design-lab/v8/home')
    const m = await page.evaluate(() => {
      const h1 = document.querySelector('h1')!
      const glue = h1.querySelector('.v8-hl-glue')!
      const chip = glue.querySelector('.v8-chip')!
      const r = document.createRange(); r.setStart(glue.firstChild!, 0); r.setEnd(glue.firstChild!, 4)
      const word = r.getBoundingClientRect(); const c = chip.getBoundingClientRect()
      return {
        glueLineBoxes: glue.getClientRects().length,
        sameLine: Math.abs((word.top + word.bottom) / 2 - (c.top + c.bottom) / 2) < word.height / 2,
        lines: Math.round(h1.getBoundingClientRect().height / parseFloat(getComputedStyle(h1).lineHeight)),
        chipName: chip.getAttribute('aria-label'),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      }
    })
    expect(m.glueLineBoxes).toBe(1)
    expect(m.sameLine).toBe(true)
    expect(m.chipName).toBe('effective cost of the demo fill, +0.76 bps')
    expect(m.overflow).toBeLessThanOrEqual(0)
    if (width >= 1000) expect(m.lines).toBe(2)
  })
}

test('hero at 1440 x 900: 112 px of top padding and the top of the product window above the fold', async ({ page }) => {
  await healthyApi(page, [])
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/design-lab/v8/home')
  expect(await page.locator('.v8-hero').evaluate((e) => getComputedStyle(e).paddingTop)).toBe('112px')
  const top = await page.locator('.v8-hero-window').evaluate((e) => e.getBoundingClientRect().top)
  expect(top).toBeLessThan(900 - 150) // at least 150 px of the window (its chrome and the readouts) are in view
})

/** Item 3: the window sits in a plate (radius 28, #F3F4F6, 1 px hairline, 32 px padding at 1440 and 12 px at 390); "MCP for agents" is a small bordered link to /docs/mcp. */
for (const [width, pad] of [[1440, '32px'], [390, '12px']] as const) {
  test(`product window plate at ${width}px, and the MCP chip`, async ({ page }) => {
    await healthyApi(page, [])
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/design-lab/v8/home')
    const s = await page.locator('.v8-plate').evaluate((e) => { const c = getComputedStyle(e); return { r: c.borderTopLeftRadius, bg: c.backgroundColor, bw: c.borderTopWidth, bs: c.borderTopStyle, pl: c.paddingLeft, pt: c.paddingTop, holdsWindow: !!e.querySelector(':scope > .v8-window') } })
    expect(s).toEqual({ r: '28px', bg: 'rgb(243, 244, 246)', bw: '1px', bs: 'solid', pl: pad, pt: pad, holdsWindow: true })
    const chip = page.getByRole('link', { name: 'MCP for agents' })
    await expect(chip).toHaveAttribute('href', '/docs/mcp')
    expect(await chip.evaluate((e) => { const c = getComputedStyle(e); return { bw: c.borderTopWidth, bs: c.borderTopStyle } })).toEqual({ bw: '1px', bs: 'solid' })
  })
}

for (const width of [390, 1440]) {
  for (const [name, path, ready] of [
    ['home', '/design-lab/v8/home', '[data-testid="trade-inspector"]'],
    ['app', '/design-lab/v8/app?account=demo-aggressive', '[data-testid="app-home"]'],
  ] as const) {
    test(`/design-lab/v8/${name} at ${width}px: no console error, no uncaught exception`, async ({ page }) => {
      const problems: string[] = []
      const unanswered: string[] = []
      page.on('console', (m) => { if (m.type() === 'error') problems.push(`console.error: ${m.text()}`) })
      page.on('pageerror', (e) => problems.push(`uncaught: ${e.message}`))
      await healthyApi(page, unanswered)
      await page.setViewportSize({ width, height: 900 })
      await page.goto(path)
      await expect(page.locator(ready)).toBeVisible()
      if (name === 'home') await page.waitForFunction(() => (window as unknown as { __inspectorReady?: boolean }).__inspectorReady === true, null, { timeout: 30_000 })
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(1500)
      expect(problems).toEqual([])
      expect(unanswered).toEqual([])
    })
  }
}
