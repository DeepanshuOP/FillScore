import { expect, test } from '@playwright/test'

/**
 * One copy of each page in the DOM (orders of 2026-12-18, item 0.1: the "resolved to 2 elements" flake).
 *
 * The cause: React's server renderer outlines a finished <Suspense> boundary once the HTML flushed so far passes 12,800 bytes. It
 * sends the fallback in place and the real HTML in `<div hidden id="S:n">`, and moves it in up to 300 ms later, after `load`. If a
 * state update reaches the boundary inside that window, React renders it in the browser and both copies are in the document.
 * So an app page that is rendered per request must not wrap its frame or its content in a boundary.
 */
const ID = 'demo-moderate'
const PAGES = ['', '/costs', '/orders', '/fills', '/flagged', '/compare', '/review', '/reports', '/check']
  .map((p) => `/app${p}?userId=${ID}`)

for (const path of PAGES) {
  test(`the server sends ${path} in place, with no hidden second copy`, async ({ request }) => {
    const res = await request.get(path)
    expect(res.status()).toBe(200)
    const html = await res.text()
    expect(html.match(/<div hidden id="S:[0-9a-f]+">.{0,120}/g) ?? []).toEqual([])
  })
}

// The race itself, held open: React's reveal function is replaced by one that does nothing, so anything the server put aside stays
// aside. Before the fix the browser renders its own copy beside it, every time.
for (const [path, testId] of [['/app/fills', 'fills-tile-coverage'], ['/app/fills', 'saved-views-trigger'], ['/app/costs', 'home-total']] as const) {
  test(`${testId} on ${path} is in the document once, even before React's reveal runs`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, '$RV', { configurable: true, get: () => () => undefined, set: () => undefined })
    })
    await page.goto(`${path}?userId=${ID}`)
    await expect(page.locator('#main').getByTestId(testId)).toBeAttached({ timeout: 30_000 })
    expect(await page.getByTestId(testId).count()).toBe(1)
  })
}
