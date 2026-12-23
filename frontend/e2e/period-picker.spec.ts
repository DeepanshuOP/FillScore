import { test, expect, type Page } from '@playwright/test'
import { reshapeDemoAsRebuilt } from './db'

// Period picker (orders of 2026-12-03, step 2). demo-aggressive is reshaped in the local e2e database to five orders placed
// 2024-01-15 14:00 UTC, three of them measured: the total is $15.00 (hand value of rebuilt-demo.spec.ts). The real backend answers.
// A window is [from, to) in UTC; the period lives in the address; a demo's previous period holds no orders, so comparing reads
// "insufficient data: no orders before Jan 1, 2024".
const ID = 'demo-aggressive'
const COSTS = `/app/costs?userId=${ID}`

test.beforeAll(async () => { await reshapeDemoAsRebuilt(ID) })

const params = (page: Page) => new URL(page.url()).searchParams
const open = async (page: Page) => {
  await page.getByTestId('header-period').click()
  await expect(page.getByTestId('period-panel')).toBeVisible()
}

test('choosing a month puts the window in the address and keeps the month\'s orders', async ({ page }) => {
  await page.goto(COSTS)
  await expect(page.getByTestId('home-total')).toContainText('$15.00', { timeout: 30_000 })
  await expect(page.getByTestId('header-period')).toContainText('Whole history')
  await open(page)
  // the list is the server's: one month holds orders, with its count
  const january = page.getByRole('radio', { name: /January 2024/ })
  await expect(january).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('period-panel')).toContainText('5 orders')
  await january.click()                                   // a pointer click applies the month and closes the panel
  await expect(page.getByTestId('period-panel')).toBeHidden()
  await expect.poll(() => params(page).get('from')).toBe('2024-01-01')
  expect(params(page).get('to')).toBe('2024-02-01')
  expect(params(page).get('userId')).toBe(ID)
  await expect(page.getByTestId('header-period')).toContainText('January 2024')
  await expect(page.getByTestId('page-description')).toContainText('January 2024')
  await expect(page.getByTestId('home-total')).toContainText('$15.00')
  // the grade is not recomputed per window: its tile says so
  await expect(page.getByTestId('tile-grade')).toContainText('whole history')
})

test('the address alone selects the period, and Whole history clears it', async ({ page }) => {
  await page.goto(`${COSTS}&from=2024-01-01&to=2024-02-01`)
  await expect(page.getByTestId('home-total')).toContainText('$15.00', { timeout: 30_000 })
  await expect(page.getByTestId('header-period')).toContainText('January 2024')
  await open(page)
  await page.getByRole('radio', { name: /Whole history/ }).click()
  await expect.poll(() => params(page).get('from')).toBeNull()
  expect(params(page).get('to')).toBeNull()
  await expect(page.getByTestId('header-period')).toContainText('Whole history')
})

test('a period with no orders says insufficient data, never zero', async ({ page }) => {
  await page.goto(`${COSTS}&from=2024-02-01&to=2024-03-01`)
  await expect(page.getByTestId('home-total')).toContainText('insufficient data', { timeout: 30_000 })
  await expect(page.getByTestId('home-total')).toContainText('no orders were placed in this period')
  await expect(page.getByTestId('home-total')).not.toContainText('$0')
})

test('comparing a demo\'s January reads "insufficient data: no orders before Jan 1, 2024" on the money tiles', async ({ page }) => {
  await page.goto(`${COSTS}&from=2024-01-01&to=2024-02-01`)
  await expect(page.getByTestId('home-total')).toContainText('$15.00', { timeout: 30_000 })
  await open(page)
  await page.getByTestId('compare-switch').click()
  await expect.poll(() => params(page).get('compare')).toBe('previous')
  await expect(page.getByTestId('against-total')).toHaveText('insufficient data: no orders before Jan 1, 2024')
  await expect(page.getByTestId('against-fees')).toHaveText('insufficient data: no orders before Jan 1, 2024')
  // no arrow, no word that judges, on any of the three money figures. App polish (2026-12-23): they now share one card with the breakdown,
  // whose execution row says "better than the market" for a negative cost (that is against the market, not the period before), so each is read alone
  for (const id of ['home-total', 'tile-fees', 'tile-unfilled']) {
    await expect(page.getByTestId(id)).toHaveCount(1)
    await expect(page.getByTestId(id)).not.toContainText(/better|worse|improv|[↑↓▲▼]/i)
  }
  // switching it off removes the line and the parameter
  await page.getByTestId('compare-switch').click()
  await expect.poll(() => params(page).get('compare')).toBeNull()
  await expect(page.getByTestId('against-total')).toHaveCount(0)
})

test('the compare switch is off and disabled for the whole history', async ({ page }) => {
  await page.goto(COSTS)
  await expect(page.getByTestId('home-total')).toBeVisible({ timeout: 30_000 })
  await open(page)
  await expect(page.getByTestId('compare-switch')).toBeDisabled()
  await expect(page.getByTestId('period-panel')).toContainText('Choose a month or a custom range to compare.')
})

test('a custom range loads the calendar on demand and applies [first day, day after the last)', async ({ page }) => {
  await page.goto(COSTS)
  await expect(page.getByTestId('home-total')).toBeVisible({ timeout: 30_000 })
  // the calendar library is not requested before the range is asked for
  const chunks: string[] = []
  page.on('request', (r) => { if (/day-picker|DayPicker|RangeCalendar/i.test(r.url())) chunks.push(r.url()) })
  await open(page)
  await expect(page.getByRole('radio', { name: /January 2024/ })).toBeVisible({ timeout: 15_000 })
  expect(chunks).toEqual([])
  await page.getByRole('radio', { name: /Custom range/ }).click()
  await expect(page.getByTestId('range-calendar')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: /January 15th, 2024/ }).click()
  await page.getByRole('button', { name: /January 16th, 2024/ }).click()
  await expect(page.getByTestId('range-words')).toHaveText('Jan 15 – Jan 16, 2024')
  await page.getByTestId('range-apply').click()
  await expect.poll(() => params(page).get('from')).toBe('2024-01-15')
  expect(params(page).get('to')).toBe('2024-01-17')
  await expect(page.getByTestId('home-total')).toContainText('$15.00')
})

test('keyboard: Enter opens, arrows move the choice, Escape closes and returns focus to the control', async ({ page }) => {
  await page.goto(COSTS)
  await expect(page.getByTestId('home-total')).toBeVisible({ timeout: 30_000 })
  const trigger = page.getByTestId('header-period')
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('period-panel')).toBeVisible()
  await expect(page.getByRole('radio', { name: /January 2024/ })).toBeVisible({ timeout: 15_000 })
  // the checked radio (Whole history) holds focus in the group; the arrow moves to the next option and checks it
  await page.getByRole('radio', { name: /Whole history/ }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('radio', { name: /January 2024/ })).toBeChecked()
  await expect.poll(() => params(page).get('from')).toBe('2024-01-01')
  await expect(page.getByTestId('period-panel')).toBeVisible()   // a key never closes the panel: the list can be walked
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('period-panel')).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('keyboard only: a custom range is chosen, walked to, picked and applied without the pointer', async ({ page }) => {
  await page.goto(COSTS)
  await expect(page.getByTestId('home-total')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('header-period').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('radio', { name: /January 2024/ })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('radio', { name: /Whole history/ }).focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('radio', { name: /Custom range/ })).toBeChecked()
  await expect(page.getByTestId('range-calendar')).toBeVisible({ timeout: 15_000 })
  // Tab reaches a day of the calendar (the month arrows are disabled: the demo holds one month)
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab')
    if (await page.evaluate(() => !!document.activeElement?.closest('[data-testid=range-calendar]') && /, 2024$/.test(document.activeElement?.getAttribute('aria-label') ?? ''))) break
  }
  const dayOfFocus = () => page.evaluate(() => {
    const m = (document.activeElement?.getAttribute('aria-label') ?? '').match(/January (\d+)/)
    return m ? Number(m[1]) : null
  })
  const walkTo = async (target: number) => {
    for (let i = 0; i < 40; i++) {
      const cur = await dayOfFocus()
      expect(cur, 'focus is on a January day').not.toBeNull()
      if (cur === target) return
      const diff = target - (cur as number)
      await page.keyboard.press(Math.abs(diff) >= 7 ? (diff > 0 ? 'ArrowDown' : 'ArrowUp') : (diff > 0 ? 'ArrowRight' : 'ArrowLeft'))
    }
    throw new Error(`could not walk to January ${target}`)
  }
  await walkTo(15)
  await page.keyboard.press('Enter')
  await walkTo(16)
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('range-words')).toHaveText('Jan 15 – Jan 16, 2024')
  // Tab on to the Apply button and press it
  for (let i = 0; i < 4 && !(await page.getByTestId('range-apply').evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(page.getByTestId('range-apply')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(() => params(page).get('from')).toBe('2024-01-15')
  expect(params(page).get('to')).toBe('2024-01-17')
  await expect(page.getByTestId('home-total')).toContainText('$15.00')
})

test('on a phone the picker is a sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(COSTS)
  await expect(page.getByTestId('home-total')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('header-period').click()
  const sheet = page.getByRole('dialog', { name: 'Period' })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('radio', { name: /January 2024/ }).click({ timeout: 15_000 })
  await expect.poll(() => params(page).get('from')).toBe('2024-01-01')
  await expect(sheet).toBeHidden()
})

test('Orders and Fills follow the period: a month with no orders lists none', async ({ page }) => {
  await page.goto(`/app/orders?userId=${ID}&from=2024-02-01&to=2024-03-01`)
  await expect(page.getByTestId('header-period')).toContainText('February 2024', { timeout: 30_000 })
  await expect(page.getByTestId('orders-view')).not.toContainText('BTCUSDT')
  await page.goto(`/app/fills?userId=${ID}&from=2024-01-01&to=2024-02-01`)
  await expect(page.getByTestId('header-period')).toContainText('January 2024', { timeout: 30_000 })
  await expect(page.getByTestId('fills-tile-fills')).toContainText('3', { timeout: 30_000 })   // 3 fills executed in January (hand value of rebuilt-demo)
})
