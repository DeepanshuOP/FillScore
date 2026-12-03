import { test, expect, Page } from '@playwright/test'
import { findAdviceTerms, KNOWN_BAD_STRINGS } from '../../backend/src/constants/adviceTerms'
import { signUpFresh } from './session'

const DEMO = 'demo-disciplined'

// What each page really renders once its data has loaded (read from the page sources).
// Server features 2, step 2: a signed-in visitor on `?sample=1` sees the sample banner; a signed-out visitor on a demo id sees the demo banner.
const BANNER = { demo: 'synthetic trader, real Binance prices', sample: 'Sample data: synthetic trader, real prices' } as const
let bannerMode: keyof typeof BANNER = 'demo'

const READY: Record<string, (page: Page) => Promise<void>> = {
  // IA v4 (sixth order): routes and selectors only. /dashboard is /app/overview, /trades and /analytics are the two tabs of /app/fills, and
  // the demo marker is the provenance chip in the page header.
  // design v5: /app/overview is /app/costs; the demo marker is the provenance banner; the Patterns tab is gone (its old address opens Fills)
  '/app/costs': async (page) => {
    await expect(page.getByTestId('provenance-banner')).toContainText(BANNER[bannerMode])
    await expect(page.getByRole('button', { name: /download pdf/i })).toBeVisible()
    await expect(page.getByTestId('costs-view')).toBeVisible()   // the e2e database has no measured orders, so the cost parts show their empty state
  },
  '/app/fills': async (page) => {
    await expect(page.getByRole('heading', { name: 'Fills', level: 1 })).toBeAttached()
    await expect(page.locator('div[title$="USDT"]').first()).toBeVisible() // first ledger row's symbol cell
  },
}

async function bodyText(page: Page, path: string, query: string): Promise<string> {
  await page.goto(`${path}${path.includes('?') ? '&' : '?'}${query}`)
  await READY[path](page)
  return page.evaluate(() => document.body.innerText)
}

function assertClean(text: string, where: string) {
  expect(text.length, `page text on ${where}`).toBeGreaterThan(200)
  expect(findAdviceTerms(text), `advice terms on ${where}`).toEqual([])
  for (const bad of KNOWN_BAD_STRINGS) expect(text, `known-bad string on ${where}`).not.toContain(bad)
}

test.describe('no advice copy on the sample views', () => {
  for (const p of Object.keys(READY)) {
    test(`signed out ${p}`, async ({ page }) => {
      bannerMode = 'demo'
      assertClean(await bodyText(page, p, `userId=${DEMO}`), `signed-out ${p}`)
    })
  }
  for (const p of Object.keys(READY)) {
    test(`signed in, ?sample=1 ${p}`, async ({ page }) => {
      await signUpFresh(page)
      bannerMode = 'sample'
      assertClean(await bodyText(page, p, `userId=${DEMO}&sample=1`), `signed-in sample ${p}`)
    })
  }
})
