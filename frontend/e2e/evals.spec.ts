import { test, expect } from '@playwright/test'

// Order of 2026-12-05, D1: /evals is public, read-only and prints the committed result files. The counts below are the ones docs/EVALUATION.md
// records by hand for the same commands (nine-call Council 18 runs, 14 of 18 flagged by the earlier claim rules; typed claims 12 of 12).
test('/evals is public and prints the measured tables with their command, sources and date', async ({ page }) => {
  await page.goto('/evals')
  await expect(page.getByRole('heading', { name: 'Evaluation', level: 1 })).toBeVisible()
  const council = page.getByRole('row', { name: /Nine-call Council/ })
  await expect(council).toContainText('14 of 18')
  await expect(page.getByRole('row', { name: /New: the model returns typed claims/ })).toContainText('12')
  await expect(page.getByText('python ml-service/evals/run_offline.py')).toBeVisible()
  await expect(page.getByText('2026-11-23').first()).toBeVisible()
  await expect(page.getByText('not evidence that one arm is better')).toBeVisible()
})
