import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'

/**
 * Design v7 (order 2026-12-18), the lab with DESIGN_LAB=1: the storyboard answers 200 and shows 8 frames, the two route handlers
 * serve real bytes with the right type, the served manifest names the day, and the page has no serious axe violation at 390 and
 * 1440. With LAB_SHOTS=<dir> it writes the review screenshots (full page) at both widths.
 */
test('the files are served with their types', async ({ request }) => {
  const m = await request.get('/design-lab/v7/tiles/manifest.json')
  expect(m.status()).toBe(200)
  expect(m.headers()['content-type']).toContain('application/json')
  const man = await m.json()
  expect(man.provenance).toBe('Synthetic trader, real Binance prints of 2024-01-03')
  const tile = await request.get('/design-lab/v7/tiles/day24h.bin')
  expect(tile.status()).toBe(200)
  expect(tile.headers()['content-type']).toContain('application/octet-stream')
  const bytes = await tile.body()
  expect(bytes.length).toBe(man.tiles.day24h.bytes)
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(man.tiles.day24h.sha256)
  const img = await request.get('/design-lab/v7/storyboard/frames/sb-1-day.png')
  expect(img.status()).toBe(200)
  expect(img.headers()['content-type']).toContain('image/png')
  expect((await request.get('/design-lab/v7/tiles/..%2Fmanifest.json')).status()).toBe(404)
  expect((await request.get('/design-lab/v7/tiles/nothing.bin')).status()).toBe(404)
})

for (const width of [390, 1440]) {
  test(`storyboard at ${width}px: 8 frames, no serious or critical violation`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/design-lab/v7/storyboard')
    await expect(page.locator('main ol > li')).toHaveCount(8)
    // every image loads (lazy ones only once they are near the viewport, so scroll through the page)
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)) } window.scrollTo(0, 0) })
    await page.waitForLoadState('networkidle')
    const broken = await page.$$eval('main img', (els) => els.filter((e) => !(e as HTMLImageElement).complete || (e as HTMLImageElement).naturalWidth !== 1600).length)
    expect(broken).toBe(0)
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(bad.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
    const dir = process.env.LAB_SHOTS
    if (dir) {
      mkdirSync(dir, { recursive: true })
      await page.screenshot({ path: `${dir}/storyboard-${width}.png`, fullPage: true })
    }
    void info
  })
}
