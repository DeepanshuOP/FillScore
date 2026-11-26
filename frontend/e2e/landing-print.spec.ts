import { expect, test } from '@playwright/test'

/**
 * Design v5, step 1 (2026-11-26): the landing receipt prints line by line once per visit. On the first load of a visit the last line
 * is still hidden (clipped) in the first frames and finished after the print; a reload in the same visit shows the finished
 * receipt at once; with reduced motion the finished frame shows from the first frame and the class that arms the print is never set.
 */
const LAST = '[data-testid="hero-receipt"] [data-line="15"]'
const clip = (page: import('@playwright/test').Page) => page.locator(LAST).evaluate((el) => getComputedStyle(el).clipPath)

test('first visit: the last line is held back at first, then printed; a reload in the same visit shows it finished', async ({ page }) => {
  await page.goto('/', { waitUntil: 'commit' })
  await page.locator(LAST).waitFor({ state: 'attached' })
  expect(await clip(page), 'held back in the first frames').toMatch(/inset\(0(px)? 100%/)
  await expect.poll(() => clip(page), { timeout: 6000, message: 'printed after the stagger' }).toBe('none')
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('fs-print')), { timeout: 4000 }).toBe(false)
  expect(await page.evaluate(() => sessionStorage.getItem('fs-hero-printed'))).toBe('1')
  await page.reload({ waitUntil: 'commit' })
  await page.locator(LAST).waitFor({ state: 'attached' })
  expect(await clip(page), 'second load of the visit: finished at once').toBe('none')
})

test('reduced motion: the finished receipt from the first frame', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.goto('/', { waitUntil: 'commit' })
  await page.locator(LAST).waitFor({ state: 'attached' })
  expect(await clip(page)).toBe('none')
  expect(await page.evaluate(() => document.documentElement.classList.contains('fs-print'))).toBe(false)
  await ctx.close()
})
