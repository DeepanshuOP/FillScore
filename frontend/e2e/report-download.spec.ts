import { test, expect, Page, APIRequestContext } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { seedV1AuditWithFees } from './db'
import { API } from './env'
import { signUpFresh } from './session'

const DEMO = 'demo-disciplined'
const BUTTON = /download pdf/i   // design v5: the primary action of the page header

async function expectPdfDownload(page: Page) {
  const button = page.getByRole('button', { name: BUTTON })
  await expect(button).toBeVisible()
  const downloadPromise = page.waitForEvent('download') // started before the click
  await button.click()
  const download = await downloadPromise
  const path = await download.path()
  expect(readFileSync(path!).subarray(0, 4).toString('latin1')).toBe('%PDF')
  await expect(page.getByRole('button', { name: BUTTON })).toBeEnabled() // never stuck on "generating"
}

test('signed-out demo report downloads as a PDF', async ({ page }) => {
  await page.goto(`/dashboard?userId=${DEMO}`)
  await expectPdfDownload(page)
})

test('signed-in ?sample=1 report downloads as a PDF', async ({ page }) => {
  await signUpFresh(page)
  await page.goto(`/dashboard?userId=${DEMO}&sample=1`)
  await expectPdfDownload(page)
})

// Audit F-11: the frozen v1 recommendation text counts a fee that could not be priced as $0. The count is served and the report says so.
// Real backend, real local database, real PDF; nothing is stubbed.
async function scoreAndReport(request: APIRequestContext, email: string) {
  const login = await request.post(`${API}/api/auth/login`, { headers: { Origin: 'http://localhost:3000' }, data: { email, password: 'E2e-Password-123!' } })
  expect(login.status()).toBe(200)
  const headers = { Authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}` }
  const score = await request.get(`${API}/api/audit/score`, { headers })
  expect(score.status()).toBe(200)
  const tokenRes = await request.post(`${API}/api/audit/download-token`, { headers, data: { kind: 'report' } })
  expect(tokenRes.status()).toBe(200)
  const pdf = await request.get(`${API}/api/audit/report`, { params: { dl: ((await tokenRes.json()) as { token: string }).token } })
  expect(pdf.status()).toBe(200)
  const { PDFParse } = createRequire(resolve(__dirname, '../../backend/package.json'))('pdf-parse') as {
    PDFParse: new (o: { data: Uint8Array }) => { getText(): Promise<{ text: string }>; destroy(): Promise<void> }
  }
  const parser = new PDFParse({ data: new Uint8Array(await pdf.body()) })
  const text = (await parser.getText()).text.replace(/\s+/g, ' ')
  await parser.destroy()
  return { score: (await score.json()) as { feesUnpriced: number; recommendations: string[] }, text }
}

test('the v1 text in the report carries the served count of fees that could not be priced, and no note when all were priced', async ({ page, request }) => {
  const email = await signUpFresh(page)
  const line = 'Your average arrival slippage of 25.0 bps over this period.'

  await seedV1AuditWithFees(email, false) // one USDT fee, two BNB fees without a USD price
  const unpriced = await scoreAndReport(request, email)
  expect(unpriced.score.feesUnpriced).toBe(2)
  expect(unpriced.score.recommendations).toEqual([line])
  expect(unpriced.text).toContain('Fees on 2 fills could not be priced; this v1 text counts them as $0 (v1 is frozen).')

  await seedV1AuditWithFees(email, true)
  const priced = await scoreAndReport(request, email)
  expect(priced.score.feesUnpriced).toBe(0)
  expect(priced.text).toContain('Your average arrival slippage of 25.0 bps') // the v1 line is still printed
  expect(priced.text).not.toContain('could not be priced')
})

// A signed-in user with no audit never sees the button on their own dashboard (they get the "No trades yet"
// empty state), so the only reachable place for this failure is the sample view, where the button is shown.
// Only the report response is stubbed, with the exact status and body the backend sends when no audit exists
// (backend/src/routes/audit.ts GET /audit/report).
test('a 404 from the report endpoint shows an inline error and never sticks on "generating"', async ({ page }) => {
  await signUpFresh(page)
  await page.route('**/audit/report**', (route) =>
    route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'No audit found for this user.' }) }))
  await page.goto(`/dashboard?userId=${DEMO}&sample=1`)
  const button = page.getByRole('button', { name: BUTTON })
  await expect(button).toBeVisible()
  await button.click()
  await expect(page.getByRole('alert').filter({ hasText: '(HTTP 404)' })).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: 'No audit found for this user.' })).toBeVisible()
  await expect(page.getByRole('button', { name: BUTTON })).toBeEnabled()
  await expect(page.getByText('GENERATING...')).toHaveCount(0)
})
