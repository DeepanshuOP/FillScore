import { expect, test } from '@playwright/test'

/**
 * The home and the pages of design v9 (2026-12-23). Replaces landing-print and landing-short-phones, whose receipt hero is gone. The facts
 * they held stay: on a short phone the headline never lies on the figure and nothing scrolls sideways, and with reduced motion or no
 * script the page is complete. New: scrolling lets the five minutes pass, the hash check, the docs and the four checks of a report.
 */
const PHONES = [{ width: 393, height: 659 }, { width: 375, height: 667 }, { width: 360, height: 640 }]

for (const size of PHONES) {
  test(`home at ${size.width}x${size.height}: the headline is clear of the inspector and nothing scrolls sideways`, async ({ page }) => {
    await page.setViewportSize(size)
    await page.goto('/')
    const copy = (await page.locator('.v8-hero-inner').boundingBox())!
    const bar = (await page.getByTestId('site-bar').boundingBox())!
    const plate = (await page.locator('.v8-hero-plate').boundingBox())!
    expect(copy.y, 'below the bar').toBeGreaterThanOrEqual(bar.y + bar.height)
    expect(plate.y, 'the inspector starts under the headline block').toBeGreaterThanOrEqual(copy.y + copy.height - 0.5)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width)
  })
}

test('scrolling through "Five minutes after one fill" moves the marker from the fill to the end', async ({ page }) => {
  await page.goto('/')
  const now = page.locator('.s-steps li[data-now="true"] h3')
  const center = (n: number) => page.locator('.s-steps li').nth(n).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await center(0)
  await expect(now).toHaveText('The fill')
  await center(4)
  await expect(now).not.toHaveText('The fill')
  const last = await page.locator('.s-steps li').nth(4).locator('h3').innerText()
  await expect(now).toHaveText(last)
})

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`the five minutes with prefers-reduced-motion: ${reducedMotion}`, async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion })
    const page = await ctx.newPage()
    await page.goto('/')
    const steps = page.locator('.s-steps li')
    await steps.nth(0).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await expect(page.locator('.s-steps li[data-now="true"] h3')).toHaveText('The fill')
    // every place the marker takes while the page scrolls past the steps, 40 px at a time
    const places = await page.evaluate(async () => {
      const plot = document.querySelector<HTMLElement>('.s-plot')!
      const seen = new Set<string>()
      const end = document.querySelector('.s-steps')!.getBoundingClientRect().bottom + scrollY - innerHeight / 2
      for (let y = scrollY; y < end; y += 40) {
        scrollTo({ top: y, behavior: 'instant' })
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        seen.add(plot.style.getPropertyValue('--x'))
      }
      return seen.size
    })
    // five steps have five finished frames; without the preference the marker also takes the places between them
    if (reducedMotion === 'reduce') expect(places).toBe(5)
    else expect(places).toBeGreaterThan(5)
    await ctx.close()
  })
}

test('without script the home states its figures, their provenance and the links', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false })
  const page = await ctx.newPage()
  await page.goto('/')
  const text = await page.locator('main').innerText()
  expect(text).toContain('Synthetic trader, real Binance prices')
  expect(text).toContain('One month, 245 orders, $52.08.')
  await expect(page.getByRole('link', { name: 'Try the demo' }).first()).toBeVisible()
  await ctx.close()
})

test('an edited digit no longer matches the recorded hash', async ({ page }) => {
  await page.goto('/')
  const panel = page.locator('.s-hash')
  await panel.scrollIntoViewIfNeeded()
  await expect(panel.getByRole('status')).toHaveText('Matches the recorded hash.')
  await panel.getByRole('button', { name: /^Digit/ }).first().click()
  await expect(panel.getByRole('status')).toContainText('Does not match')
  await expect(panel).toContainText('Price, edited by you')
})

test('docs: the page copies as Markdown, the code tabs switch, llms.txt lists the documents', async ({ page, context, request }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/docs/quickstart')
  await page.getByRole('tab', { name: 'Python' }).click()
  await expect(page.getByTestId('example-python')).toBeVisible()
  await expect(page.getByTestId('example-curl')).toBeHidden()
  await page.getByRole('button', { name: 'Copy page as Markdown' }).click()
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
  const md = await page.evaluate(() => navigator.clipboard.readText())
  expect(md).toMatch(/^# Quickstart\n/)
  expect(md).toContain('## 1. Make a key')
  expect(md).toContain('quickstart.py')
  const llms = await request.get('/llms.txt')
  expect(llms.headers()['content-type']).toContain('text/plain')
  expect(await llms.text()).toContain('/docs/quickstart')
})

test('a report check never draws the missing key comparison as passed', async ({ page }) => {
  await page.goto('/verify')
  await page.setInputFiles('#pack', 'app/lib/__fixtures__/evidence-pack.json')
  const steps = page.locator('.s-checks li')
  await expect(steps.nth(2)).toHaveAttribute('data-state', 'ok')
  await expect(steps.nth(3)).toHaveAttribute('data-state', 'open')
  await expect(steps.nth(3)).toContainText('No trusted key was given')
})
