import { test, expect } from '@playwright/test'

// Live-site fixes, step 2 (2026-12-03): the public score card has one served source. The page title, the card, the share-link text and
// the image all print the same grade line ("A, 93.4 of 100"), formatted to one decimal; counts are orders and fills; no v1 per-trade
// fields. The expected line is computed here from the served JSON, independently of the page's own formatter.
for (const id of ['demo-disciplined', 'demo-moderate', 'demo-aggressive']) {
  test(`/share/${id}: title, card and share link carry one grade line; counts are orders and fills`, async ({ page, request }) => {
    const api = await request.get(`/api/audit/share/${id}`)
    expect(api.status()).toBe(200)
    const served = await api.json() as { measured: { grade: string; score: number } | null; locked: { grade: string; score: number } | null; counts: { orders: number; fills: number } }
    const lead = served.measured ?? served.locked
    expect(lead).not.toBeNull()
    const line = `${lead!.grade}, ${lead!.score.toFixed(1)} of 100`

    await page.goto(`/share/${id}`)
    await expect(page).toHaveTitle(`FillScore score card: ${line}`)
    await expect(page.getByTestId('share-grade')).toHaveText(line)
    if (served.measured && served.locked) {
      await expect(page.getByTestId('share-locked')).toContainText(`${served.locked.grade}, ${served.locked.score.toFixed(1)}`)
    }
    const card = page.getByTestId('share-card')
    await expect(card.locator('dt', { hasText: /^Orders$/ }).locator('xpath=following-sibling::dd[1]')).toHaveText(String(served.counts.orders))
    await expect(card.locator('dt', { hasText: /^Fills$/ }).locator('xpath=following-sibling::dd[1]')).toHaveText(String(served.counts.fills))
    for (const bad of ['Trades', 'Avg slippage', 'AVG SLIPPAGE', 'Best symbol', 'BEST SYMBOL']) await expect(page.getByText(bad, { exact: true })).toHaveCount(0)
    await expect(card).toContainText('Synthetic trader, real prices')   // the provenance line is kept

    // no number on the page or in the head carries more than one decimal
    const text = await page.evaluate(() => `${document.title} ${document.querySelector('meta[name="description"]')?.getAttribute('content') ?? ''} ${document.body.innerText}`)
    expect(text).not.toMatch(/\d\.\d{2,}/)
    const desc = await page.locator('meta[name="description"]').getAttribute('content')
    expect(desc).toContain(line)
    expect(desc).toContain(`${served.counts.orders} orders`)

    // the share link text is the same line
    const href = await page.getByRole('link', { name: 'X', exact: true }).getAttribute('href')
    expect(decodeURIComponent(href ?? '')).toContain(line)
  })
}

test('the share image is served for a demo', async ({ request }) => {
  const r = await request.get('/share/demo-moderate/opengraph-image')
  expect(r.status()).toBe(200)
  expect(r.headers()['content-type']).toContain('image/png')
})
