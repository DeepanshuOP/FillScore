import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppHome } from './AppHome'
import { COVERAGE, DAYS, EXC, ORDERS, SCORE, STRIP } from './fixtures'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
const mount = async (el: ReactElement) => { await act(async () => { root.render(el) }) }
const settle = (ms = 15) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const until = async (test: () => unknown, ms = 3000) => { const t0 = Date.now(); while (!test()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting for the page'); await settle() } }
const q = (sel: string) => host.querySelector(sel)
const text = (sel: string) => q(sel)?.textContent ?? ''

// Hand fixtures live in ./fixtures (the figures of the e2e "rebuilt demo": 5 orders, 3 measured; 30 + 3.5 - 18.5 = 15).

type Route = { status: number; body: unknown } | 'hang' | 'refuse'
function server(over: Record<string, Route> = {}) {
  const routes: Record<string, Route> = {
    score: { status: 200, body: SCORE }, v2: { status: 404, body: { error: 'v2_not_available_for_demo' } }, 'orders-summary': { status: 200, body: ORDERS },
    'cost-by-day': { status: 200, body: DAYS }, coverage: { status: 200, body: COVERAGE }, exceptions: { status: 200, body: EXC }, ...over,
  }
  return vi.fn(async (url: string, init?: RequestInit) => {
    const name = /\/audit\/([a-z0-9-]+)/.exec(url)![1]
    const r = routes[name]
    if (r === 'refuse') throw new TypeError('Failed to fetch')
    if (r === 'hang') return new Promise<Response>((_res, rej) => { init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))) })
    return new Response(JSON.stringify(r.body), { status: r.status })
  }) as unknown as typeof fetch
}

describe('AppHome: the Home of the app, restyled, from the demo API', () => {
  it('while the first answer has not come it shows a loading status, and no figure', async () => {
    await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server({ score: 'hang' })} />)
    expect(q('[role="status"][aria-label="Loading the audit"]')).toBeTruthy()
    expect(q('[data-testid="kpi-tiles"]')).toBeNull()
    expect(host.textContent).not.toMatch(/\$/)
  })

  it('shows the four tiles with the served strings', async () => {
    await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
    await until(() => q('[data-testid="kpi-tiles"]'))
    const tiles = text('[data-testid="kpi-tiles"]')
    expect(tiles).toContain('$15.00')
    expect(tiles).toContain('4.3 bps, 3 orders')
    expect(tiles).toContain('includes $3.50 modelled for unfilled orders')
    expect(tiles).toContain('$30.00')
    // a demo's fees are at the published rate, which no market data checks: the tile says so instead of a bps figure (tiles.ts)
    expect(tiles).toContain('published rate, not independently measured')
    // the v2 grade of a demo answered 404: the tile says so in words and prints no letter
    expect(tiles).toContain('not computed')
  })

  it('every module is an AppCard with a visible title and one subtitle (Coverage and Flagged orders included); none is the marketing Card', async () => {
    await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
    await until(() => q('[data-testid="kpi-tiles"]'))
    const cards = [...host.querySelectorAll('section.v8-appcard')]
    expect(cards.map((c) => c.querySelector('.v8-appcard-title')?.textContent)).toEqual([
      'Where the cost came from', 'Cost per day', 'Coverage', 'Flagged orders', 'Ask about past orders',
    ])
    for (const c of cards) {
      expect(c.querySelector('header .v8-appcard-sub')?.textContent?.length ?? 0).toBeGreaterThan(0)
      expect(c.querySelector(':scope > .v8-appcard-body')).toBeTruthy()
    }
    expect(host.querySelector('.v8-card, .v8-stage')).toBeNull()
  })

  it('the UI | API switch sits in the header of the cost card, not in its body', async () => {
    await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
    await until(() => q('[data-testid="kpi-tiles"]'))
    const cost = host.querySelectorAll('section.v8-appcard')[0]
    expect(cost.querySelector('header .v8-appcard-controls [role="tablist"][aria-label="View"]')).toBeTruthy()
    expect(cost.querySelector('.v8-appcard-body [role="tablist"]')).toBeNull()
  })

  it('names the provenance as stored, on top of the page', async () => {
    await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
    await until(() => q('[data-testid="provenance"]'))
    const banner = text('[data-testid="provenance"]')
    expect(banner).toContain('Demo account')
    expect(banner).toContain('synthetic trader')
    expect(banner).toContain('read-only')
  })

  it('cost per day: one column for the one served day, with its served words', async () => {
    await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
    await until(() => q('[data-testid="cost-by-day"] [data-day]'))
    expect(host.querySelectorAll('[data-testid="cost-by-day"] [data-day]').length).toBe(1)
    expect(q('[data-testid="cost-by-day"] [data-day="2024-01-15"]')?.getAttribute('aria-label')).toBe('Jan 15: $15.00, 5 orders')
  })

  it('the cost card toggles to the real JSON of the same object, character for character', async () => {
    await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
    await until(() => q('[data-testid="kpi-tiles"]'))
    const api = [...host.querySelectorAll('[role="tab"]')].find((t) => t.textContent === 'API') as HTMLElement
    await act(async () => { api.click() })
    const pre = q('pre[aria-label^="JSON returned by GET /api/audit/orders-summary"]')
    expect(pre).toBeTruthy()
    expect(pre!.textContent).toBe(JSON.stringify(ORDERS, null, 2))
  })

  it('an account without measured orders says "insufficient data", never a zero', async () => {
    const empty = { status: 200, body: { available: false, reason: 'no_orders' } }
    await mount(<AppHome account="demo-moderate" apiBase="/api" fetchImpl={server({ 'orders-summary': empty, 'cost-by-day': empty })} />)
    await until(() => q('[data-testid="kpi-tiles"]'))
    const tiles = text('[data-testid="kpi-tiles"]')
    expect(tiles).toContain('not computed')
    expect(tiles).toContain('insufficient data')
    expect(tiles).not.toMatch(/\$0\.00/)
    await until(() => q('[data-testid="cost-by-day-state"]'))
    expect(text('[data-testid="cost-by-day-state"]')).toBe('insufficient data: no orders')
  })

  it("exceptions with fewer than 20 measured orders print the server's sentence, not an empty list", async () => {
    await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
    await until(() => q('[data-testid="exceptions"] p'))
    const card = text('[data-testid="exceptions"]')
    expect(card).toContain('Insufficient data: fewer than 20 measured orders')
    expect(card).toContain('0 of 3 measured orders met a rule (1 order without a measurement was not checked).')
  })

  it('coverage prints the served state and counts', async () => {
    await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
    await until(() => text('[data-testid="coverage"]').includes('BTCUSDT'))
    expect(text('[data-testid="coverage"]')).toContain('Not computed for this data')
  })

  it('a server that does not answer ends in a plain fallback with a retry, after the limit', async () => {
    await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server({ score: 'hang' })} timeoutMs={40} />)
    await until(() => host.textContent?.includes('The audit did not load.'))
    expect(host.textContent).toContain('did not answer within')
    expect([...host.querySelectorAll('button')].some((b) => b.textContent === 'Try again')).toBe(true)
  })

  it('a refused connection says so and offers the retry', async () => {
    await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server({ score: 'refuse' })} />)
    await until(() => host.textContent?.includes('The audit did not load.'))
    expect(host.textContent).toContain('could not be reached')
  })
})
