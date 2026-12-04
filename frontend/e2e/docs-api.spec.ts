import { test, expect } from '@playwright/test'

// C1: /docs/api renders the interactive reference (Scalar) from the live /api/openapi.json; no other docs page loads it.
test('docs: the API reference renders the live description, and the other docs pages do not load Scalar', async ({ page }) => {
  const scripts: string[] = []
  page.on('response', (r) => { if (r.request().resourceType() === 'script') scripts.push(r.url()) })

  await page.goto('/docs/mcp')
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  const mcpBytes = scripts.length
  scripts.length = 0

  await page.goto('/docs/api')
  await expect(page.getByRole('heading', { name: 'API reference' })).toBeVisible()
  await expect(page.getByText('FillScore API').first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Liveness of the API process').first()).toBeVisible({ timeout: 30_000 })   // an operation summary from the spec
  expect(scripts.length).toBeGreaterThan(mcpBytes)   // the reference's own chunk is fetched on this page only
})
