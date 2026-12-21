import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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

  describe('Where the cost came from (v8.1 item 5): one signed bar and a table that ends in the total', () => {
    const css = readFileSync(join(__dirname, 'home.css'), 'utf8')
    it('no striped bars and no prose paragraph: the old bar, its legend and its sentence are gone', async () => {
      await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
      await until(() => q('[data-testid="cost-breakdown"]'))
      expect(host.querySelector('.v8-bar, .v8-bar-part, .v8-legend, .v8-strip-sentence, .v8-swatch[data-dashed]')).toBeNull()
      expect(host.textContent).not.toContain('Fees, at the published rate, were')
      expect(css).not.toContain('repeating-linear-gradient')
    })
    it('one bar around a labelled 0: three segments with their signed served figures, execution left of 0 and the two costs right of it', async () => {
      await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
      await until(() => q('[data-testid="cost-bar"]'))
      const segs = [...host.querySelectorAll('[data-testid="cost-bar"] .v8-div-seg')]
      expect(segs.map((s) => [s.getAttribute('data-part'), s.textContent])).toEqual([['execution', '−$18.50'], ['missed', '+$3.50'], ['fees', '+$30.00']])
      const zero = q('[data-testid="cost-bar"] .v8-div-zero') as HTMLElement
      expect(zero.textContent).toBe('0')
      // layout from the served values: zero at 18.5/52 of the track; execution ends at it, unfilled starts at it
      const pct = (el: Element, p: 'left' | 'width') => parseFloat((el as HTMLElement).style[p])
      expect(pct(zero, 'left')).toBeCloseTo((18.5 / 52) * 100, 3)
      expect(pct(segs[0], 'left') + pct(segs[0], 'width')).toBeCloseTo(pct(zero, 'left'), 3)
      expect(pct(segs[1], 'left')).toBeCloseTo(pct(zero, 'left'), 3)
      expect(q('[data-testid="cost-bar"]')?.getAttribute('aria-label')).toBe("Filled orders' execution, better than the market −$18.50; Unfilled orders +$3.50; Fees +$30.00; total $15.00")
    })
    it('ink and greys only: no buyer blue and no seller orange (the colours of the two print sides elsewhere in the product)', () => {
      const rules = css.split('\n').filter((l) => l.includes('.v8-div'))
      expect(rules.length).toBeGreaterThan(5)
      for (const r of rules) expect(r).not.toMatch(/--v8-(buy|sell|focus|ok|warn)\b|#[0-9a-f]{3,6}\b|rgb\(/i)
    })
    it('under it, the three-row table and a Total row that equals the Total cost tile', async () => {
      await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
      await until(() => q('[data-testid="cost-breakdown"] table'))
      const rows = [...host.querySelectorAll('[data-testid="cost-breakdown"] tbody tr')].map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent))
      expect(rows).toEqual([
        ["Filled orders' execution, better than the market", '−$18.50'],
        ['Unfilled ordersthe market moved away from them', '+$3.50'],
        ['Feesat the published rate, not independently measured', '+$30.00'],
      ])
      const foot = host.querySelector('[data-testid="cost-breakdown"] tfoot tr')!
      expect([...foot.querySelectorAll('th, td')].map((c) => c.textContent)).toEqual(['Total', '$15.00'])
      expect(foot.querySelector('td')?.textContent).toBe(text('[data-testid="tile-total"] .v8-kpi-value'))
      expect(css).toMatch(/\.v8-div-table tfoot[^{]*\{[^}]*border-top: 1px solid/)
    })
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

  describe('Cost per day (v8.1 item 6): gridlines, served ticks, dates, narrow bars, the table button in the header', () => {
    const css = readFileSync(join(__dirname, 'home.css'), 'utf8')
    const dayRows = (n: number) => Array.from({ length: n }, (_, i) => ({ day: `2024-01-${String(i + 1).padStart(2, '0')}`, index: i, orders: 1, totalUsd: 15, feesUsd: 1, unfilledUsd: 0, executionUsd: 14 }))
    it('a faint gridline and a muted mono tick per served tick: the text is the served text, the place is the served value on the axis', async () => {
      // texts that no browser rule would produce: proves the labels are printed as served, not formatted here
      const axis = { min: 0, max: 15, step: 5, ticks: [{ usd: 0, text: 'zero' }, { usd: 5, text: 'five' }, { usd: 10, text: 'ten' }, { usd: 15, text: 'fifteen' }] }
      await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server({ 'cost-by-day': { status: 200, body: { ...DAYS, axis } } })} />)
      await until(() => q('[data-testid="cost-by-day"] [data-day]'))
      const ticks = [...host.querySelectorAll('[data-testid="cost-by-day"] .v8-days-ytick')]
      expect(ticks.map((t) => t.textContent)).toEqual(['zero', 'five', 'ten', 'fifteen']) // in the order served
      // 0..15 on the box: 0 at the bottom (100%), 5 at 10/15 = 66.667% from the top, 10 at 5/15 = 33.333%, 15 at the top (0%)
      const tops = ticks.map((t) => parseFloat((t as HTMLElement).style.top))
      expect(tops[0]).toBeCloseTo(100, 3); expect(tops[1]).toBeCloseTo(66.667, 2); expect(tops[2]).toBeCloseTo(33.333, 2); expect(tops[3]).toBeCloseTo(0, 3)
      expect(host.querySelectorAll('[data-testid="cost-by-day"] .v8-days-grid').length).toBe(4)
      expect(css).toMatch(/\.v8-days-ytick[^{]*\{[^}]*font-family: var\(--v8-font-mono\)[^}]*color: var\(--v8-muted\)/)
      expect(css).toMatch(/\.v8-days-grid[^{]*\{[^}]*border-top: 1px solid var\(--v8-hairline\)/)
    })
    it('without a served axis there are no ticks and no gridlines (none is made up)', async () => {
      await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server({ 'cost-by-day': { status: 200, body: { ...DAYS, axis: undefined } } })} />)
      await until(() => q('[data-testid="cost-by-day"] [data-day]'))
      expect(host.querySelectorAll('.v8-days-ytick, .v8-days-grid').length).toBe(0)
    })
    it('date ticks on the x axis: the one served day is labelled', async () => {
      await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
      await until(() => q('[data-testid="cost-by-day"] [data-day]'))
      expect([...host.querySelectorAll('[data-testid="cost-by-day"] .v8-days-xtick')].map((t) => t.textContent)).toEqual(['Jan 15'])
    })
    it('date ticks on the x axis: 14 days give 5 labels, from the first', async () => {
      await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server({ 'cost-by-day': { status: 200, body: { ...DAYS, days: dayRows(14) } } })} />)
      await until(() => q('[data-testid="cost-by-day"] [data-day]'))
      expect([...host.querySelectorAll('[data-testid="cost-by-day"] .v8-days-xtick')].map((t) => t.textContent)).toEqual(['Jan 1', 'Jan 4', 'Jan 7', 'Jan 10', 'Jan 13'])
    })
    it('a bar is 24 px at most, with a 4 px radius on its top (its bottom for a day below 0); one day is one narrow bar, not a slab', () => {
      expect(css).toMatch(/\.v8-day-bar\s*\{[^}]*max-width: 24px/)
      expect(css).toMatch(/\.v8-day-bar\s*\{[^}]*border-radius: 4px 4px 0 0/)
      expect(css).toMatch(/\.v8-day-bar\[data-negative="true"\]\s*\{[^}]*border-radius: 0 0 4px 4px/)
      // the plot is a grid of equal columns, so a day never stretches over the box and 31 days still fit
      expect(css).toMatch(/\.v8-days-plot\s*\{[^}]*display: grid/)
    })
    it('"Show table" is a button in the card header, expanded state announced; the table is not a <details>', async () => {
      await mount(<AppHome account="demo-aggressive" apiBase="/api" fetchImpl={server()} />)
      await until(() => q('[data-testid="cost-by-day"] [data-day]'))
      const head = [...host.querySelectorAll('.v8-appcard')].find((c) => c.querySelector('.v8-appcard-title')?.textContent === 'Cost per day')!
      const btn = head.querySelector('.v8-appcard-controls button') as HTMLButtonElement
      expect(btn.textContent).toBe('Show table')
      expect(btn.getAttribute('aria-expanded')).toBe('false')
      expect(head.querySelector('details')).toBeNull()
      expect(head.querySelector('table')).toBeNull()
      await act(async () => { btn.click() })
      expect(btn.getAttribute('aria-expanded')).toBe('true')
      expect(btn.textContent).toBe('Hide table')
      expect(btn.getAttribute('aria-controls')).toBe(head.querySelector('[role="region"]')!.id)
      expect([...head.querySelectorAll('tbody td')].map((c) => c.textContent)).toEqual(['2024-01-15', '5', '$15.00', '$30.00', '$3.50', '−$18.50'])
    })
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
