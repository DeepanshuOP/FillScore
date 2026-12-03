import { test, expect } from '@playwright/test'
import { issueVerificationPath, isEmailVerified } from './db'

// Real flow: sign up (the API logs the user in at once) -> follow the verification link the email would carry
// -> own empty state -> log out -> the sample dashboard is still reachable signed out.
test('email sign-up, verification link, own empty state, no demo userId in nav, log out keeps the demo', async ({ page }) => {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  const password = 'E2e-Password-123!'
  await page.goto('/signup')
  await page.locator('#signup-email').fill(email)
  await page.locator('#signup-password').fill(password)
  await page.locator('#signup-confirm').fill(password)
  await page.getByRole('button', { name: /create|sign up/i }).click()
  await expect(page.getByRole('button', { name: /^log out$/i }).first()).toBeVisible()

  // verification, exactly as clicking the emailed link
  expect(await isEmailVerified(email)).toBe(false)
  await page.goto(await issueVerificationPath(email))
  await expect(page.getByText('Email verified', { exact: true })).toBeVisible()
  expect(await isEmailVerified(email)).toBe(true)

  await page.goto('/dashboard')
  // its own empty state, never the demo data
  // server features 2, step 1: Home of an account without measured orders is the onboarding checklist (it replaced "No trades yet" there; the
  // other pages keep their own empty state). A new account has no step done: the key step is the one with the action.
  await expect(page.getByRole('heading', { name: 'Set up FillScore' })).toBeVisible()
  await expect(page.locator('[data-step="connectKey"][data-status="next"]')).toBeVisible()
  await expect(page.locator('[data-status="done"]')).toHaveCount(0)
  await page.goto('/app/reports')
  await expect(page.getByRole('heading', { name: 'No trades yet' })).toBeVisible()
  await page.goto('/dashboard')
  // IA v4 (sixth order): the demo marker is now the provenance chip of the page header, "Synthetic trader, real prices" (selector only)
  await expect(page.getByText('Synthetic trader, real prices', { exact: false })).toHaveCount(0)
  expect(page.url()).not.toContain('demo-')

  // (the empty state's own "View sample dashboard" link is an explicit opt-in, so only the nav is checked)
  const navHrefs = await page.locator('header a[href], aside a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''))
  expect(navHrefs.length).toBeGreaterThan(0)
  for (const h of navHrefs) expect(h, `nav link ${h}`).not.toContain('demo-')

  await page.getByRole('button', { name: /^log out$/i }).first().click()
  await expect(page.getByRole('link', { name: /^log in$/i }).first()).toBeVisible()
  await page.goto('/dashboard?userId=demo-disciplined')
  // design v5: the demo marker is the provenance banner above the page header
  await expect(page.getByTestId('provenance-banner')).toContainText('synthetic trader, real Binance prices')
})
