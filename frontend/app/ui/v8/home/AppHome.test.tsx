import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppHome } from './AppHome'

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

// Hand fixtures (the arithmetic is the server's; these are the figures of the e2e "rebuilt demo": 5 orders, 3 measured).
//   total $15.00 = fees $30.00 + unfilled (modelled) $3.50 + execution -$18.50 (better than the market): 30 + 3.5 - 18.5 = 15
//   total 4.2857 bps prints "4.3 bps"; fees 8.5714 bps prints "8.6 bps"
const STRIP = { totalUsd: 15, segments: [{ key: 'execution', usd: -18.5, share: 0, below: 0.5522388059701493 }, { key: 'missed', usd: 3.5, share: 0.1044776119402985, below: 0 }, { key: 'fees', usd: 30, share: 0.8955223880597015, below: 0 }] }
const ORDERS = {
  available: true, orders: { total: 5, filled: 3 },
  shortfall: { n: 3, unmeasured: 1, totals: { total: { usd: 15, bps: 4.285714285714286, n: 3 }, fees: { usd: 30, bps: 8.571428571428571, n: 3 } } },
  unfilledCost: { usd: 3.5, count: 1, measured: 1 }, strip: STRIP,
}
const DAYS = { available: true, window: null, days: [{ day: '2024-01-15', index: null, orders: 5, totalUsd: 15, feesUsd: 30, unfilledUsd: 3.5, executionUsd: -18.5 }] }
const SCORE = { dataSource: 'synthetic-demo', exchange: 'binance', fillGrade: 'D', avgFillScore: 59.5, period: { start: '2024-01-15T14:00:00.000Z', end: '2024-01-15T14:00:00.000Z' }, totalTrades: 3 }
const COVERAGE = { dataSource: 'synthetic-demo', fillsImported: 3, window: { first: '2024-01-15T14:00:00.500Z', last: '2024-01-15T14:00:00.500Z' }, symbols: ['BTCUSDT'], venues: [{ exchange: 'binance', fills: 3, status: 'demo fills, measured in an offline build' }], measurement: { state: 'not-computed', notMeasured: [], awaiting: null, measuredSharePct: null, note: 'Not computed for this data: the demo fills were measured in an offline build, and no per-fill measurement is stored.' }, historyLimits: [] }
const EXC = { items: [], total: 0, checked: 3, skipped: 1, thresholds: null, note: "Insufficient data: fewer than 20 measured orders, so no order is compared with the account's own distribution.", listed: 0, offset: 0, limit: 20, reviewCounts: { open: 0, reviewed: 0, dismissed: 0 } }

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
