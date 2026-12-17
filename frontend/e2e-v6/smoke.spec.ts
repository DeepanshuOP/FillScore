import { expect, test } from '@playwright/test'

/**
 * Design v6 prototypes: what each direction must show. Expected values are the served demo v2 grades of 2026-12-17 (HANDOFF):
 * demo-disciplined A 93.7 (93.67696...), demo-moderate A 93.4 (93.40556...), demo-aggressive A 94.3 (94.34969...).
 */
const DIRS = ['a', 'b', 'c'] as const
const H1 = {
  a: 'Every fill, held against the market of that second.',
  b: 'What every fill cost, written down.',
  c: 'Audit the fill. Not the future.',
}

for (const d of DIRS) {
  test.describe(`direction ${d}`, () => {
    test('hero text is in the server HTML, so LCP does not wait for the API', async ({ request }) => {
      const res = await request.get(`/design-lab/v6/${d}`)
      expect(res.status()).toBe(200)
      expect(await res.text()).toContain(H1[d])
    })

    test('demo cards show served grades with provenance and no card says "loading" for ever', async ({ page }) => {
      await page.goto(`/design-lab/v6/${d}#demos`)
      const cards = page.getByTestId('v6-cards').locator('li')
      await expect(cards).toHaveCount(3)
      // the hosted service may be asleep (27.6 s measured): allow it, but every card must end live
      await expect(page.getByTestId('v6-letter')).toHaveCount(3, { timeout: 100_000 })
      const text = await page.getByTestId('v6-cards').innerText()
      for (const s of ['93.7 of 100', '93.4 of 100', '94.3 of 100', '$20.39', '$52.08', '$62.36', '144 orders', '245 orders', '310 orders']) expect(text).toContain(s)
      expect(text.match(/Synthetic trader, real Binance prices/g)).toHaveLength(3)
      expect(text).not.toMatch(/loading/i)
      await expect(page.getByTestId('v6-cards').locator('[data-phase="live"]')).toHaveCount(3)
    })

    test('Home screen prints served figures behind the provenance banner', async ({ page }) => {
      await page.goto(`/design-lab/v6/${d}/app`)
      await expect(page.getByTestId('v6-provenance')).toContainText('Demo account · synthetic trader, real Binance prices · read-only')
      await expect(page.getByTestId('v6-tiles')).toBeVisible({ timeout: 100_000 })
      await expect(page.getByTestId('v6-days')).toBeVisible()
      await expect(page.getByTestId('v6-costliest').locator('li')).toHaveCount(6)
      await expect(page.getByTestId('v6-terms').locator('li').first()).toBeVisible()
      expect(await page.getByTestId('v6-tiles').innerText()).toContain('245')
    })

    test('a service that answers late shows the words, then a labelled saved copy, never an endless skeleton', async ({ page }) => {
      await page.route('**/api/audit/v2**', async (route) => { await new Promise((r) => setTimeout(r, 14_000)); await route.continue() })
      await page.goto(`/design-lab/v6/${d}#demos`)
      const first = page.getByTestId('v6-card-demo-moderate')
      await expect(first).toContainText('Reading the audit.')
      await expect(first).toContainText('The server is starting', { timeout: 6_000 })
      await expect(first).toContainText('Stored copy of 2026-12-17. Live figures have not arrived yet.', { timeout: 8_000 })
      await expect(first.getByRole('button', { name: 'Retry' })).toBeVisible()
      await expect(first.getByTestId('v6-letter')).toContainText('A') // the saved copy, labelled
      await expect(first).toHaveAttribute('data-phase', 'live', { timeout: 30_000 }) // the late answer replaces it
    })

    test('with reduced motion nothing is loaded or moved: the page is its finished frame', async ({ browser }) => {
      const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } })
      const page = await ctx.newPage()
      await page.goto(`/design-lab/v6/${d}`)
      await expect(page.locator(`[data-testid="v6-scene-${d}"]`)).toHaveAttribute('data-motion', 'off')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      // every heading is whole: no split lines, no mask, no clip-path left on any element
      expect(await page.locator('[data-split] > div').count()).toBe(0)
      const clipped = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.v6 *')].filter((e) => { const c = getComputedStyle(e).clipPath; return c !== 'none' && !e.classList.contains('sr-only') && !e.classList.contains('a-receipt') && !e.classList.contains('a-tear') }).length)
      expect(clipped).toBe(0)
      expect(await page.evaluate(() => document.documentElement.dataset.lenis ?? '')).toBe('')
      await ctx.close()
    })

    test('a service that never answers ends in a labelled saved copy and a Retry, not "loading"', async ({ page }) => {
      await page.route('**/api/**', (route) => route.abort())
      await page.goto(`/design-lab/v6/${d}#demos`)
      const first = page.getByTestId('v6-card-demo-moderate')
      await expect(first).toHaveAttribute('data-phase', 'not-loaded', { timeout: 20_000 })
      await expect(first).toContainText('Stored copy of 2026-12-17. Live figures could not be loaded.')
      await expect(first.getByRole('button', { name: 'Retry' })).toBeVisible()
    })
  })
}
