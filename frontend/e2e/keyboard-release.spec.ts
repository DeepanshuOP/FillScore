import { test, expect } from '@playwright/test'
import { signUpFresh } from './session'

// Release QA (orders of 2026-12-03, fifth, A2): the keyboard pass on the controls added since the last one. The period picker has its own
// keyboard test (period-picker.spec.ts). Here: the saved-views popover, the onboarding checklist and the sample-data switch, with no
// pointer: focus by Tab or focus(), act with Enter or Space, close with Escape, focus returns to where it came from.

test('saved views: open with Enter, type a name, store with Enter, close with Escape, focus returns to the Views button', async ({ page }) => {
  await page.goto('/app/orders?userId=demo-moderate')
  const trigger = page.getByTestId('saved-views-trigger')
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('saved-views')).toBeVisible()
  // focus moves into the popover: the name field
  await expect(page.getByLabel('Name for the current filters and period')).toBeFocused()
  await page.keyboard.type('Keyboard view')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-view="Keyboard view"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('saved-views')).toHaveCount(0)
  await expect(trigger).toBeFocused()
  // a stored view can be reached by Tab from the open popover
  await page.keyboard.press('Space')
  await page.keyboard.press('Tab')
  await expect(page.locator('[data-view="Keyboard view"]:focus-within')).toHaveCount(1)
  await page.keyboard.press('Escape')
})

test('onboarding checklist and sample switch: reachable and operable by keyboard alone', async ({ page }) => {
  await signUpFresh(page)
  await page.goto('/app')
  await expect(page.getByRole('heading', { name: 'Set up FillScore' })).toBeVisible()
  // every control of the checklist is a real link or button in the tab order
  const controls = page.getByTestId('onboarding-checklist').locator('a, button')
  expect(await controls.count()).toBeGreaterThan(0)
  for (const i of Array.from({ length: await controls.count() }, (_, k) => k)) {
    await controls.nth(i).focus()
    await expect(controls.nth(i)).toBeFocused()
    expect(await controls.nth(i).evaluate((el) => el.getAttribute('tabindex'))).not.toBe('-1')
  }
  // the sample switch opens by Enter
  await page.getByTestId('show-sample').focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/userId=demo-moderate&sample=1/)
  await expect(page.getByTestId('provenance-banner')).toBeVisible()
  // and the way back by Enter too
  await page.getByTestId('sample-back').focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/app/)
  await expect(page.getByTestId('provenance-banner')).toHaveCount(0)
})
