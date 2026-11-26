/**
 * Keyboard pass for the pages changed in the orders of 2026-11-26 (step 9), against a production server on QA_BASE (default
 * http://localhost:3101), answers from the mock.   npx tsx e2e-shots/keys5b.ts
 * Landing: both hero buttons are reached by Tab and show a focus outline. Fills: the Symbol chip opens with Enter, an item is chosen with the
 * arrow keys and Enter, the filter applies, the Side chips are pressed with Space, a row opens the details with Enter and Escape closes them.
 * Check: "Choose a file" and "Try the sample file" are reached by Tab with an outline and the format select changes with the arrow keys.
 */
import { chromium, type Page } from 'playwright'
import { mock } from './mock'

const BASE = process.env.QA_BASE ?? 'http://localhost:3101'
let failed = 0
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : detail) }
// strings, not functions: tsx wraps named functions in a helper (__name) that does not exist in the page
const ACTIVE = `(() => { const e = document.activeElement; const cs = e ? getComputedStyle(e) : null; return { tag: e ? e.tagName : '', text: e ? (e.textContent || '').trim().slice(0, 40) : '', label: e ? (e.getAttribute('aria-label') || '') : '', outline: cs ? cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 : false, shadow: cs ? cs.boxShadow !== 'none' : false } })()`
type Active = { tag: string; text: string; label: string; outline: boolean; shadow: boolean }
const active = (p: Page) => p.evaluate(ACTIVE) as Promise<Active>
async function tabTo(p: Page, test: (a: Active) => boolean, max = 40): Promise<Active | null> {
  for (let i = 0; i < max; i++) { await p.keyboard.press('Tab'); const a = await active(p); if (test(a)) return a }
  return null
}

async function main() {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } })
  const p = await ctx.newPage()
  await mock(p, false)

  await p.goto(BASE + '/', { waitUntil: 'networkidle' })
  const demo = await tabTo(p, (a) => a.text === 'Try the demo' && a.tag === 'A')
  check('landing: Tab reaches "Try the demo" (hero)', !!demo)
  check('landing: it shows a focus outline', !!demo && (demo.outline || demo.shadow), JSON.stringify(demo))
  const how = await tabTo(p, (a) => a.text === 'How it works' && a.tag === 'A', 4)
  check('landing: Tab reaches "How it works" next', !!how)

  await p.goto(BASE + '/app/fills?userId=demo-moderate', { waitUntil: 'networkidle' })
  await p.getByTestId('fills-row').first().waitFor({ timeout: 30000 })
  const chip = await tabTo(p, (a) => a.label.startsWith('Symbol:'))
  check('fills: Tab reaches the Symbol chip', !!chip)
  check('fills: the chip shows a focus outline', !!chip && (chip.outline || chip.shadow), JSON.stringify(chip))
  await p.keyboard.press('Enter')
  check('fills: Enter opens the chip menu', (await p.getByRole('menuitemradio').count()) >= 3)
  await p.waitForTimeout(300)
  // the mock answers every symbol with the same rows, so the filter is checked on the request the page sends
  const asked: string[] = []
  p.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/audit/trades')) asked.push(u.searchParams.get('symbol') ?? '') })
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter')
  await p.waitForTimeout(900)
  check('fills: arrow keys and Enter apply the filter (the request names one symbol)', asked.some((s) => s !== '' && s !== 'ALL'), JSON.stringify(asked))
  check('fills: the chip now names it', ((await p.getByRole('button', { name: /^Symbol: / }).first().getAttribute('aria-label')) ?? '').startsWith('Symbol: ') && !((await p.getByRole('button', { name: /^Symbol: / }).first().getAttribute('aria-label')) ?? '').endsWith('All'))
  const sell = await tabTo(p, (a) => a.text === 'Sell' && a.tag === 'BUTTON', 8)
  check('fills: Tab reaches the Side chips', !!sell)
  await p.keyboard.press('Space')
  await p.waitForTimeout(900)
  check('fills: Space presses "Sell"', (await p.getByRole('button', { name: 'Sell', pressed: true }).count()) === 1)
  await p.getByTestId('fills-row').first().focus()
  await p.keyboard.press('Enter')
  check('fills: Enter on a row opens the fill details', (await p.getByRole('dialog').count()) === 1)
  await p.keyboard.press('Escape')
  await p.waitForTimeout(400)
  check('fills: Escape closes them', (await p.getByRole('dialog').count()) === 0)

  await p.goto(BASE + '/app/check', { waitUntil: 'networkidle' })
  const choose = await tabTo(p, (a) => a.text === 'Choose a file')
  check('check: Tab reaches "Choose a file"', !!choose)
  check('check: it shows a focus outline', !!choose && (choose.outline || choose.shadow), JSON.stringify(choose))
  const sample = await tabTo(p, (a) => a.text === 'Try the sample file', 3)
  check('check: Tab reaches "Try the sample file" next', !!sample)
  const sel = await tabTo(p, (a) => a.tag === 'SELECT', 3)
  check('check: Tab reaches the format select', !!sel)
  await p.keyboard.press('ArrowDown')
  check('check: the arrow key changes the format (column mapping appears)', (await p.getByText('Map the columns').count()) >= 1)

  await b.close()
  console.log(failed ? `${failed} FAILED` : 'ALL PASS')
  process.exit(failed ? 1 : 0)
}
void main()
