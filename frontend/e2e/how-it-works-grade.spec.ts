import { test, expect } from '@playwright/test'

// Live-site fixes, step 5 (2026-12-03): no placeholder text on /how-it-works. Step 3's stamp is the served demo grade, or nothing.
test('/how-it-works shows no placeholder, and the stamp (when the demo has a grade) is the served one', async ({ page, request }) => {
  const api = await request.get('/api/audit/v2?userId=demo-moderate')
  await page.goto('/how-it-works')
  const text = await page.evaluate(() => document.documentElement.textContent ?? '')
  expect(text).not.toMatch(/letter prints here/i)
  expect(text).not.toMatch(/prints here/i)
  const body = api.status() === 200 ? await api.json() as { result?: { grade: string | null; composite: number | null } } : null
  const stamp = page.getByRole('img', { name: /^Graded / })
  if (body?.result?.grade && typeof body.result.composite === 'number') {
    // the first HTML already holds the stamp: the grade was fetched on the server, not after the page loaded
    const html = await (await request.get('/how-it-works')).text()
    expect(html).toContain(`Graded ${body.result.grade}, ${body.result.composite.toFixed(1)} of 100`)
    await expect(stamp).toHaveCount(1)
  } else {
    await expect(stamp).toHaveCount(0)        // no served letter: no stamp, no words in its place
  }
})
