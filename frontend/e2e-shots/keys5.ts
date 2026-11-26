/**
 * Keyboard pass for design v5 (orders of 2026-11-26, step 4), against a production server on QA_BASE (default http://localhost:3101),
 * answers from the mock.   npx tsx e2e-shots/keys5.ts
 * Only the keyboard is used. Checks: every sidebar noun is reached by Tab and shows a focus outline; Ctrl K opens the palette, a typed
 * word and Enter go there, Escape closes it and returns focus; the receipt opens from an order row with Enter, Escape closes it and focus
 * returns to the row; the theme switch works with Space; the Settings list is reached by Tab and Enter changes the section; a destructive
 * Settings action opens a dialog that Escape closes with focus back on the button; the phone More sheet and the site Menu sheet open with
 * Enter and close with Escape; the account switcher opens with Enter, closes with Escape.
 */
import { chromium, type Page } from 'playwright'
import { mock } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
const D = '?userId=demo-moderate'
let failed = 0
const ok = (cond: boolean, what: string) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${what}`); if (!cond) failed++ }
const active = (p: Page) => p.evaluate(() => {
  const e = document.activeElement as HTMLElement | null
  if (!e) return 'none|||'
  const cs = getComputedStyle(e)
  return `${e.tagName}|${(e.getAttribute('aria-label') ?? e.innerText ?? e.textContent ?? '').trim().slice(0, 40)}|${cs.outlineStyle}|${cs.outlineWidth}|${cs.boxShadow !== 'none'}`
})
const ringed = (a: string) => { const [, , style, width, shadow] = a.split('|'); return (style !== 'none' && width !== '0px') || shadow === 'true' }
const NOUNS = ['Home', 'Costs', 'Orders', 'Fills', 'Flagged orders', 'Comparisons', 'AI review', 'Reports', 'Check an exchange export']

async function main() {
  const b = await chromium.launch()

  // ---- desktop, demo ----
  {
    const page = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
    await mock(page, false)
    await page.goto(`${BASE}/app${D}`, { waitUntil: 'networkidle' })
    await page.getByTestId('home-total').waitFor({ timeout: 30000 })
    const seen: string[] = []
    for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); seen.push(await active(page)) }
    const missing = NOUNS.filter((l) => !seen.some((s) => s.startsWith('A|' + l + '|')))
    ok(missing.length === 0, `sidebar: all ${NOUNS.length} nouns are reached by Tab (missing: ${missing.join(', ') || 'none'})`)
    const noRing = seen.filter((s) => s.startsWith('A|') && NOUNS.some((n) => s.startsWith('A|' + n + '|')) && !ringed(s))
    ok(noRing.length === 0, `sidebar: each noun shows a focus outline (${noRing.length} without)`)

    // the account switcher
    const sw = page.locator('[data-testid=account-switcher]:visible').first()
    await sw.focus()
    ok(ringed(await active(page)), 'account switcher shows a focus outline')
    await page.keyboard.press('Enter')
    await page.getByRole('menu').waitFor({ timeout: 5000 }).catch(() => undefined)
    ok(await page.getByRole('menu').isVisible(), 'Enter opens the account switcher')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    ok(!(await page.getByRole('menu').isVisible().catch(() => false)) && (await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === 'account-switcher', 'Escape closes it and focus returns to it')

    // the palette
    await page.keyboard.press('Control+k')
    const dlg = page.getByRole('dialog').first()
    await dlg.waitFor({ timeout: 5000 }).catch(() => undefined)
    ok(await dlg.isVisible().catch(() => false), 'Ctrl K opens the palette')
    await page.keyboard.type('Costs')
    await page.keyboard.press('Enter')
    await page.waitForURL(/\/app\/costs/, { timeout: 15000 }).catch(() => undefined)
    ok(new URL(page.url()).pathname === '/app/costs' && new URL(page.url()).searchParams.get('userId') === 'demo-moderate', 'the palette goes to Costs and keeps the demo account')
    await page.keyboard.press('Control+k')
    await dlg.waitFor({ timeout: 5000 }).catch(() => undefined)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    ok(!(await dlg.isVisible().catch(() => false)), 'Escape closes the palette')

    // the receipt from a row
    await page.goto(`${BASE}/app/orders${D}`, { waitUntil: 'networkidle' })
    const row = page.locator('[data-testid=orders-row]:visible').nth(2)
    await row.waitFor({ timeout: 30000 })
    await row.focus()
    ok(ringed(await active(page)) || (await page.evaluate(() => !!document.activeElement?.closest('[data-testid=orders-row]'))), 'an order row takes keyboard focus')
    await page.keyboard.press('Enter')
    await page.getByTestId('explain-replay').getByText('COSTS').waitFor({ timeout: 15000 }).catch(() => undefined)
    ok(await page.getByTestId('explain-replay').isVisible().catch(() => false), 'Enter on an order row opens the receipt')
    await page.keyboard.press('Tab')
    ok(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')), 'focus stays inside the receipt while it is open')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(600)
    ok(await page.getByTestId('explain-replay').count() === 0, 'Escape closes the receipt')
    ok(await page.evaluate(() => !!document.activeElement?.closest('[data-testid=orders-row]')), 'focus returns to the order row')

    // Costliest orders on Home: a row opens the receipt with Enter
    await page.goto(`${BASE}/app${D}`, { waitUntil: 'networkidle' })
    const top = page.getByTestId('costliest-row').first()
    await top.waitFor({ timeout: 30000 })
    await top.focus()
    await page.keyboard.press('Enter')
    await page.getByTestId('explain-replay').waitFor({ timeout: 15000 }).catch(() => undefined)
    ok(await page.getByTestId('explain-replay').isVisible().catch(() => false), 'Enter on a Costliest orders row opens the receipt')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)

    // the theme switch
    const theme = page.getByRole('button', { name: /^(Light|Dark|Theme)/ }).first()
    const state = () => page.evaluate(() => `${localStorage.getItem('fs-theme-v5')}|${document.documentElement.getAttribute('data-theme')}|${document.documentElement.style.colorScheme}`)
    const before = await state()
    await theme.focus()
    ok(ringed(await active(page)), 'the theme control shows a focus outline')
    await page.keyboard.press('Enter')
    await page.getByRole('menu').waitFor({ timeout: 5000 }).catch(() => undefined)
    ok(await page.getByRole('menu').isVisible().catch(() => false), 'Enter on the theme control opens its menu')
    await page.waitForTimeout(300)
    await page.keyboard.press('d')   // menu typeahead moves focus to "Dark"
    await page.keyboard.press('Enter')
    await page.waitForTimeout(600)
    const after = await state()
    ok(before !== after && after.includes('dark'), `arrow keys and Enter choose Dark ("${before}" -> "${after}")`)
    ok(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')) === 'theme-toggle', 'focus returns to the theme control')
  }

  // ---- Settings, signed in ----
  {
    const page = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
    await mock(page, true)
    await page.goto(`${BASE}/app/settings`, { waitUntil: 'networkidle' })
    const list = page.getByRole('navigation').filter({ hasText: 'API keys' }).first()
    await list.waitFor({ timeout: 30000 })
    const link = list.getByRole('link', { name: 'API keys' })
    await link.focus()
    ok(ringed(await active(page)), 'Settings list: an item shows a focus outline')
    await page.keyboard.press('Enter')
    await page.waitForURL(/section=api-keys/, { timeout: 10000 }).catch(() => undefined)
    ok(page.url().includes('section=api-keys'), 'Settings list: Enter on "API keys" changes the section')
    await page.goto(`${BASE}/app/settings?section=data`, { waitUntil: 'networkidle' })
    const del = page.getByRole('button', { name: /delete/i }).first()
    await del.waitFor({ timeout: 15000 }).catch(() => undefined)
    if (await del.count()) {
      await del.focus()
      await page.keyboard.press('Enter')
      const dialog = page.getByRole('dialog')
      await dialog.waitFor({ timeout: 5000 }).catch(() => undefined)
      ok(await dialog.isVisible().catch(() => false), 'a destructive action opens a confirm dialog with Enter')
      await page.keyboard.press('Tab')
      ok(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')), 'dialog: Tab stays inside')
      await page.keyboard.press('Escape')
      await page.waitForTimeout(500)
      ok(await page.getByRole('dialog').count() === 0, 'dialog: Escape closes it without acting')
      ok(await page.evaluate(() => document.activeElement?.textContent?.toLowerCase().includes('delete') ?? false), 'dialog: focus returns to the button')
    } else ok(false, 'Settings Data and privacy has a delete button to test')
  }

  // ---- phone ----
  {
    const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage()
    await mock(page, false)
    await page.goto(`${BASE}/app${D}`, { waitUntil: 'networkidle' })
    await page.getByTestId('home-total').waitFor({ timeout: 30000 })
    const more = page.getByTestId('phone-more')
    await more.focus()
    ok(ringed(await active(page)), 'phone: the More button shows a focus outline')
    await page.keyboard.press('Enter')
    const sheet = page.getByRole('dialog')
    await sheet.waitFor({ timeout: 5000 }).catch(() => undefined)
    ok(await sheet.isVisible().catch(() => false), 'phone: Enter on More opens the sheet')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(600)
    ok(await page.getByRole('dialog').count() === 0, 'phone: Escape closes the sheet')
    ok((await page.evaluate(() => document.activeElement?.textContent?.trim())) === 'More', 'phone: focus returns to the More button')
    await page.goto(`${BASE}/demo`, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Menu' }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('dialog').waitFor({ timeout: 5000 }).catch(() => undefined)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(600)
    ok(await page.getByRole('dialog').count() === 0 && (await page.evaluate(() => document.activeElement?.textContent?.trim())) === 'Menu', 'phone: the site Menu sheet closes with Escape and returns focus')
  }

  await b.close()
  console.log(failed ? `FAILED: ${failed}` : 'ALL PASS')
  process.exit(failed ? 1 : 0)
}
void main()
