import { test, expect } from '@playwright/test'
import { signUpFresh } from './session'
import { API } from './env'

// Personal API keys (item 15), through the real Settings page: create a read-only key, see it once, use it on a read route, see it
// refused on another route, revoke it, see it stop working.
test('settings: a read-only API key is shown once, reads the account, cannot do more, and stops when revoked', async ({ page }) => {
  await signUpFresh(page)
  // design v5: Settings shows one section at a time (left list); the keys are the "API keys" section (?section=api-keys)
  await page.goto('/app/settings?section=api-keys')
  await expect(page.getByRole('heading', { name: 'API keys for AI clients (read-only)' })).toBeVisible()   // design v2: sentence case

  await page.locator('#key-name').fill('e2e client')
  await page.locator('#key-password').fill('E2e-Password-123!')
  await page.getByRole('button', { name: 'Create a read-only key' }).click()
  const shown = page.getByTestId('new-api-key')
  await expect(shown).toBeVisible()
  const text = await shown.innerText()
  const key = /FILLSCORE_API_KEY=(fsk_[0-9a-f]{8}_[A-Za-z0-9_-]{43})/.exec(text)?.[1]
  expect(key).toBeTruthy()
  expect(text).toContain('FILLSCORE_API_URL=')

  const bearer = { Authorization: `Bearer ${key}` }
  expect((await page.request.get(`${API}/api/audit/orders-summary`, { headers: bearer })).status()).toBe(200)
  const blocked = await page.request.get(`${API}/api/audit/trades`, { headers: bearer })
  expect(blocked.status()).toBe(403)
  expect((await blocked.json()).error).toBe('api_key_scope')
  expect((await page.request.get(`${API}/api/keys`, { headers: bearer })).status()).toBe(401)

  // shown once: after a reload only the name and the prefix remain
  await page.reload()
  await expect(page.getByTestId('new-api-key')).toHaveCount(0)
  await expect(page.getByText('e2e client')).toBeVisible()
  await expect(page.getByText(`${key!.slice(0, 12)}…`)).toBeVisible()
  expect(await page.content()).not.toContain(key!.slice(13))

  // 2026-11-20: Revoke is the destructive button with its confirm step; design v5: the confirm step is a dialog (the first click
  // opens it, only its own "Revoke key" button acts)
  await page.getByRole('button', { name: 'Revoke', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('The key stops working at once')
  await page.getByRole('button', { name: 'Revoke key', exact: true }).click()
  await expect(page.getByText('Key revoked. It stopped working at once.')).toBeVisible()
  expect((await page.request.get(`${API}/api/audit/orders-summary`, { headers: bearer })).status()).toBe(401)
})

// C2: scopes chosen in the form are enforced by the server, answers carry X-RateLimit-*, and the key's last requests are listed under it.
test('settings: a key with only the fills scope reads fills, is refused orders, reports its rate limit, and lists its requests', async ({ page }) => {
  await signUpFresh(page)
  await page.goto('/app/settings?section=api-keys')
  await page.locator('#key-name').fill('fills only')
  await page.locator('#key-password').fill('E2e-Password-123!')
  await page.getByRole('checkbox', { name: /^Orders/ }).uncheck()
  await page.getByRole('checkbox', { name: /^Score/ }).uncheck()
  await page.getByRole('checkbox', { name: /^Fills/ }).check()
  await page.getByRole('button', { name: 'Create a read-only key' }).click()
  const key = /FILLSCORE_API_KEY=(fsk_[0-9a-f]{8}_[A-Za-z0-9_-]{43})/.exec(await page.getByTestId('new-api-key').innerText())?.[1]
  expect(key).toBeTruthy()
  const bearer = { Authorization: `Bearer ${key}` }

  const ok = await page.request.get(`${API}/api/audit/trades`, { headers: bearer })
  expect(ok.status()).toBe(200)
  expect(ok.headers()['x-ratelimit-limit']).toBe('60')
  expect(ok.headers()['x-ratelimit-remaining']).toBe('59')
  expect(Number(ok.headers()['x-ratelimit-reset'])).toBeGreaterThan(Math.floor(Date.now() / 1000) - 1)
  const refused = await page.request.get(`${API}/api/audit/orders-summary`, { headers: bearer })
  expect(refused.status()).toBe(403)
  expect((await refused.json()).requiredScope).toBe('read:orders')

  await page.reload()
  await expect(page.getByTestId('key-scopes')).toHaveText('Reads fills.')
  await page.getByText('Recent requests').click()
  const rows = page.getByTestId('key-requests').locator('li')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('/api/audit/orders-summary  403')   // newest first
  await expect(rows.nth(1)).toContainText('/api/audit/trades  200')
})
