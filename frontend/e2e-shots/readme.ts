/**
 * The images of README.md and docs/launch (docs/design/v9/release). They are taken from a production build with nothing behind it: the demo
 * accounts are answered by the stored API answers (app/lib/demo), so every figure on them is one the API code returned.
 *
 *   npm run build && npx next start -p 3233
 *   BASE=http://localhost:3233 OUT=../docs/design/v9/release npx tsx e2e-shots/readme.ts
 */
import { chromium, type Page } from '@playwright/test'

const base = process.env.BASE ?? 'http://localhost:3000', out = process.env.OUT ?? '../docs/design/v9/release'
const q = 'userId=demo-moderate'
const SHOTS: Array<[name: string, width: number, height: number, path: string, ready?: (p: Page) => Promise<unknown>]> = [
  ['home', 1440, 900, '/', (p) => p.waitForTimeout(1500)],
  ['home', 390, 844, '/', (p) => p.waitForTimeout(1500)],
  ['demo', 1440, 900, '/demo', (p) => p.getByText('Measured score').first().waitFor()],
  ['account', 1440, 900, `/app?${q}`, (p) => p.getByText('Total cost').first().waitFor()],
  ['costs', 1440, 900, `/app/costs?${q}`, (p) => p.getByText('Where the cost came from').first().waitFor()],
  ['orders', 390, 844, `/app/orders?${q}`, (p) => p.getByLabel('Sort the orders').selectOption({ label: 'Highest cost first' })],
  ['receipt', 1440, 900, `/app/orders?${q}&order=ord-moderate-BTCUSDT-319184`, (p) => p.getByRole('dialog').getByText('TOTAL').waitFor()],
  ['flagged', 1440, 900, `/app/flagged?${q}`, (p) => p.getByTestId('rule-facts').waitFor()],
  ['verify', 1440, 900, '/verify'],
]

async function main() {
  const browser = await chromium.launch()
  await Promise.all(SHOTS.map(async ([name, width, height, path, ready]) => {
    const phone = width < 500
    const page = await (await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', colorScheme: 'light', isMobile: phone, hasTouch: phone })).newPage()
    await page.goto(base + path)
    await ready?.(page)
    await page.waitForTimeout(1000)
    await page.screenshot({ path: `${out}/${name}-${width}.jpg`, type: 'jpeg', quality: 84 })
  }))
  await browser.close()
}
void main()
