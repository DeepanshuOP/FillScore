import { test, expect } from '@playwright/test'
import { signUpFresh } from './session'

// Server features 2, step 2: a signed-in account without data opens the sample data ("Show sample data" on Home). Every page then wears the
// banner "Sample data: synthetic trader, real prices. Your own data is not shown." with a way back, and the two accounts' figures never mix:
// while the sample is open no request for the audit carries the account's token and every one names the demo account.
const SENTENCE = 'Sample data: synthetic trader, real prices. Your own data is not shown.'
const PAGES = ['/app', '/app/costs', '/app/orders', '/app/fills', '/app/flagged', '/app/compare', '/app/review', '/app/reports']

test('Show sample data: the banner on every page, no mixing of the accounts, and the way back', async ({ page }) => {
  await signUpFresh(page)
  await page.goto('/app')
  await expect(page.getByRole('heading', { name: 'Set up FillScore' })).toBeVisible()
  await expect(page.getByTestId('provenance-banner')).toHaveCount(0)      // the own account of a new user: no sample banner

  const audit: Array<{ url: string; auth: string | null }> = []
  page.on('request', (r) => { if (/\/api\/(audit|evidence)\//.test(r.url())) audit.push({ url: r.url(), auth: r.headers()['authorization'] ?? null }) })

  await page.getByTestId('show-sample').click()
  await expect(page).toHaveURL(/userId=demo-moderate&sample=1/)
  await expect(page.getByTestId('provenance-banner')).toHaveText(`${SENTENCE}Back to your data`)
  await expect(page.getByTestId('home-view')).toBeVisible()
  await expect(page.getByTestId('onboarding-checklist')).toHaveCount(0)    // the sample has its own figures, not the checklist of the own account

  for (const p of PAGES) {
    await page.goto(`${p}?userId=demo-moderate&sample=1`)
    await expect(page.getByTestId('provenance-banner'), p).toContainText(SENTENCE)
    await expect(page.getByTestId('sample-back'), p).toBeVisible()
  }

  // the sidebar keeps the sample while it moves between pages
  await page.goto('/app?userId=demo-moderate&sample=1')
  await page.getByRole('link', { name: 'Costs', exact: true }).first().click()
  await expect(page).toHaveURL(/\/app\/costs\?userId=demo-moderate&sample=1/)
  await expect(page.getByTestId('provenance-banner')).toContainText(SENTENCE)

  expect(audit.length).toBeGreaterThan(0)
  for (const r of audit) {
    expect(r.auth, r.url).toBeNull()                       // the account's token never goes with a sample request
    expect(r.url, r.url).toContain('userId=demo-')         // and each one names a demo account, never the own account
    expect(r.url).not.toContain('userId=demo-moderate&userId')
  }

  // the way back: the own account, its checklist, no banner
  await page.getByTestId('sample-back').click()
  await expect(page).toHaveURL(/\/app\/costs$/)
  await page.goto('/app')
  await expect(page.getByRole('heading', { name: 'Set up FillScore' })).toBeVisible()
  await expect(page.getByTestId('provenance-banner')).toHaveCount(0)
})
