/**
 * Console audit (orders of 2026-12-03, step 3). Opens every marketing and app page of the production build and lists what the browser
 * console printed (errors and warnings), uncaught page errors, requests that failed and responses with status 400 or more.
 * The API is answered from the offline demo fixtures (mock.ts); a response of 404 "not mocked" is a gap of the mock, listed apart.
 *
 * Run against a production build:  npm run build && PORT=3101 npm run start
 *   npx tsx e2e-shots/console5.ts [out.json]            (CONSOLE_BASE, default http://localhost:3101)
 * Chromium at 1440x900 (desktop) and 390x844 (phone), signed out for the marketing pages and the demo app pages, signed in for the rest.
 */
import { chromium, type Page } from 'playwright'
import { writeFileSync } from 'node:fs'
import { mock } from './mock'

const BASE = process.env.CONSOLE_BASE ?? 'http://localhost:3101'
const OUT = process.argv[2]
const D = '?userId=demo-moderate'

type Pg = { name: string; path: string; signedIn?: boolean }
const PAGES: Pg[] = [
  { name: 'landing', path: '/' }, { name: 'how-it-works', path: '/how-it-works' }, { name: 'demo', path: '/demo' }, { name: 'verify', path: '/verify' },
  { name: 'docs', path: '/docs' }, { name: 'methodology', path: '/methodology' }, { name: 'login', path: '/login' }, { name: 'signup', path: '/signup' },
  { name: 'docs-mcp', path: '/docs/mcp' }, { name: 'docs-package', path: '/docs/package' }, { name: 'reset-password', path: '/reset-password' },
  { name: 'verify-email', path: '/verify-email' }, { name: 'forgot-password', path: '/forgot-password' }, { name: 'terms', path: '/terms' }, { name: 'privacy', path: '/privacy' },
  { name: 'share', path: '/share/demo-moderate' },
  { name: 'app-home', path: `/app${D}` }, { name: 'app-costs', path: `/app/costs${D}` }, { name: 'app-orders', path: `/app/orders${D}` },
  { name: 'app-fills', path: `/app/fills${D}` }, { name: 'app-flagged', path: `/app/flagged${D}` }, { name: 'app-compare', path: `/app/compare${D}` },
  { name: 'app-review', path: `/app/review${D}` }, { name: 'app-reports', path: `/app/reports${D}` }, { name: 'app-check', path: `/app/check${D}` },
  { name: 'app-home-signed-in', path: '/app', signedIn: true },
  { name: 'app-settings', path: '/app/settings', signedIn: true }, { name: 'app-settings-keys', path: '/app/settings?section=api-keys', signedIn: true },
  { name: 'app-settings-usage', path: '/app/settings?section=usage', signedIn: true }, { name: 'app-settings-data', path: '/app/settings?section=data', signedIn: true },
  { name: 'app-settings-about', path: '/app/settings?section=about', signedIn: true }, { name: 'app-connect', path: '/app/connect', signedIn: true },
]
const VIEWPORTS = [{ name: 'desktop', viewport: { width: 1440, height: 900 } }, { name: 'phone', viewport: { width: 390, height: 844 } }]

type Hit = { page: string; viewport: string; kind: string; text: string; url?: string }

async function main() {
  const browser = await chromium.launch()
  const hits: Hit[] = []
  for (const vp of VIEWPORTS) {
    for (const pg of PAGES) {
      const ctx = await browser.newContext({ viewport: vp.viewport })
      const page: Page = await ctx.newPage()
      const add = (kind: string, text: string, url?: string) => hits.push({ page: pg.name, viewport: vp.name, kind, text: text.slice(0, 300), url })
      page.on('console', (m) => {
        if (m.type() === 'error' || m.type() === 'warning') add(`console.${m.type()}`, m.text(), m.location().url || undefined)
      })
      page.on('pageerror', (e) => add('pageerror', String(e.message ?? e)))
      page.on('requestfailed', (r) => add('requestfailed', `${r.method()} ${r.failure()?.errorText ?? ''}`, r.url()))
      page.on('response', async (r) => {
        if (r.status() >= 400) {
          let body = ''
          try { body = (await r.text()).slice(0, 80) } catch { /* no body */ }
          add(body.includes('not mocked') ? 'response.mock-gap' : 'response.error', `${r.status()} ${r.request().method()}${body ? ' ' + body : ''}`, r.url())
        }
      })
      await mock(page, !!pg.signedIn)
      try {
        await page.goto(BASE + pg.path, { waitUntil: 'networkidle', timeout: 60000 })
        await page.waitForTimeout(2500)
      } catch (e) { add('navigation', String((e as Error).message)) }
      await ctx.close()
    }
  }
  await browser.close()
  if (OUT) writeFileSync(OUT, JSON.stringify(hits, null, 2))
  // one line per distinct message, with the pages it appeared on
  const by = new Map<string, Set<string>>()
  for (const h of hits) {
    const k = `${h.kind} | ${h.text.replace(/https?:\/\/[^\s)]+/g, (u) => new URL(u).pathname)} | ${h.url ? new URL(h.url).pathname : ''}`
    if (!by.has(k)) by.set(k, new Set())
    by.get(k)!.add(`${h.page}/${h.viewport}`)
  }
  console.log(`pages: ${PAGES.length} x ${VIEWPORTS.length} viewports; hits: ${hits.length}; distinct: ${by.size}`)
  for (const [k, pages] of by) console.log(`\n${k}\n   on ${pages.size}: ${[...pages].slice(0, 6).join(', ')}${pages.size > 6 ? ', ...' : ''}`)
}
void main()
