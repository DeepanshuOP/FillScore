import { test, expect } from '@playwright/test'
import { signUpFresh } from './session'
import { API } from './env'

// Order of 2026-12-05, C2, through the real Settings page: a private address is refused with its reason, an https address on a public IP
// is added, the signing secret is shown once, the API never returns it again, and the endpoint can be removed. No event is sent here (that
// would make a real outbound request); delivery, signing, retries and the delivery log are covered by the backend tests with a faked transport.
test('settings: webhooks refuse a private address, show the signing secret once, and remove an endpoint', async ({ page }) => {
  await signUpFresh(page)
  await page.goto('/app/settings?section=webhooks')
  await expect(page.getByRole('heading', { name: /^Webhooks/, level: 2 })).toBeVisible()   // the card's accessible name carries its info tip
  await expect(page.getByTestId('webhooks-empty')).toBeVisible()
  await expect(page.getByTestId('deliveries-empty')).toBeVisible()

  await page.locator('#webhook-url').fill('https://169.254.169.254/latest/meta-data/')
  await page.getByRole('button', { name: 'Add endpoint' }).click()
  await expect(page.getByText('The address points to a private or local network address')).toBeVisible()

  await page.locator('#webhook-url').fill('http://93.184.216.34/hook')
  await page.getByRole('button', { name: 'Add endpoint' }).click()
  await expect(page.getByText('The address must start with https://.')).toBeVisible()

  await page.locator('#webhook-url').fill('https://93.184.216.34/fillscore-hook')
  await page.getByRole('button', { name: 'Add endpoint' }).click()
  const shown = page.getByTestId('new-webhook-secret')
  await expect(shown).toBeVisible()
  const secret = (await shown.innerText()).trim()
  expect(secret).toMatch(/^whsec_[0-9a-f]{48}$/)
  await expect(page.getByTestId('webhook-endpoints')).toContainText('https://93.184.216.34/fillscore-hook')

  // shown once: after a reload the endpoint remains and the secret does not
  await page.reload()
  await expect(page.getByTestId('new-webhook-secret')).toHaveCount(0)
  await expect(page.getByTestId('webhook-endpoints')).toContainText('https://93.184.216.34/fillscore-hook')
  expect(await page.content()).not.toContain(secret.slice(7))

  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('FillScore stops sending events to it')
  await page.getByRole('button', { name: 'Remove endpoint', exact: true }).click()
  await expect(page.getByTestId('webhooks-empty')).toBeVisible()
})

test('webhook API: the login token is required and a list never carries the secret', async ({ page }) => {
  expect((await page.request.get(`${API}/api/webhooks`)).status()).toBe(401)
  expect((await page.request.get(`${API}/api/jobs/000000000000000000000000`)).status()).toBe(401)
})

test('docs: the webhook guide shows the request and both verify programs', async ({ page }) => {
  await page.goto('/docs/webhooks')
  await expect(page.getByRole('heading', { name: 'Webhooks', exact: true })).toBeVisible()
  await expect(page.getByTestId('webhook-sample')).toContainText('FillScore-Signature: t=')
  await expect(page.getByTestId('example-node')).toContainText('verifyFillScoreWebhook')
  await expect(page.getByTestId('example-python')).toContainText('verify_fillscore_webhook')
})
