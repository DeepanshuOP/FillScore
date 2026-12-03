import { describe, expect, it } from 'vitest'
import { kpiTiles } from './tiles'
import type { Headline } from './headline'

/**
 * Hand values (demo-moderate, served by /audit/orders-summary): total $52.0785604695634 = 11.726294159111706 bps over 245 orders,
 * of which $10.63 modelled for 11 unfilled orders; fees $13.4 at 3.0 bps (published rate). 52.0785... prints $52.08; 11.726... prints
 * 11.7 bps; 10.63 prints $10.63. A grade of 93.4056 with the band [92.5, 94.1] prints "A, 93.4" and "range 92.5 to 94.1".
 */
const headline: Headline = { orders: 245, totalUsd: 52.0785604695634, totalBps: 11.726294159111706, measuredUsd: 41.45, feesUsd: 13.4, feesNotMeasured: true, unmeasuredOrders: 0, unfilledUsd: 10.63, unfilledOrders: 11 }
const ordersBody = { shortfall: { totals: { fees: { usd: 13.4, bps: 3.0, n: 234 } } } }

describe('kpiTiles', () => {
  it('prints the four served figures in the v5 words', () => {
    const t = kpiTiles(headline, ordersBody, { kind: 'graded', letter: 'A', score: 93.4056, scoringVersion: 'v2.3.0' }, [92.5, 94.1])
    expect(t.map((x) => x.label)).toEqual(['Total cost', 'Fees', 'Unfilled orders (modelled)', 'Execution grade'])
    expect(t[0]).toMatchObject({ value: '$52.08', sub: '11.7 bps, 245 orders, includes $10.63 modelled for unfilled orders' })
    expect(t[1]).toMatchObject({ value: '$13.40', sub: 'published rate, not independently measured' })
    expect(t[2]).toMatchObject({ value: '$10.63', sub: '11 orders that never filled' })
    expect(t[3]).toMatchObject({ value: 'A, 93.4', sub: 'of 100, measured (score 2.3.0), range 92.5 to 94.1' })
  })
  it('a missing figure reads "not computed" or "insufficient data", never a zero', () => {
    const t = kpiTiles(null, null, null, null)
    expect(t[0].value).toBe('not computed')
    expect(t[1].value).toBe('insufficient data')
    expect(t[2].value).toBe('insufficient data')
    expect(t[3].value).toBe('not computed')
    for (const x of t) expect(x.value).not.toMatch(/\$0|^0/)
  })
  it('a grade that is not given keeps the server\'s sentence under "not computed"', () => {
    const t = kpiTiles(headline, ordersBody, { kind: 'none', text: 'No letter grade: fewer than 20 fills (12 so far).' }, null)
    expect(t[3]).toEqual({ id: 'grade', label: 'Execution grade', value: 'not computed', sub: 'No letter grade: fewer than 20 fills (12 so far).' })
  })
  // moved from the removed orders panel (ordersTotals.test.ts, "grammar: one unfilled order takes its, many take their"), design v5 step 6:
  // the Unfilled tile counts with the right noun: 1 order that never filled, 2 orders that never filled
  it('the unfilled tile uses the singular for one order and the plural for more', () => {
    expect(kpiTiles({ ...headline, unfilledUsd: 3.5, unfilledOrders: 1 }, ordersBody, null, null)[2].sub).toBe('1 order that never filled')
    expect(kpiTiles({ ...headline, unfilledUsd: 7, unfilledOrders: 2 }, ordersBody, null, null)[2].sub).toBe('2 orders that never filled')
  })
  it('no unfilled dollars in the total sub-line when none were modelled; a measured fee shows its bps', () => {
    const t = kpiTiles({ ...headline, unfilledUsd: null, unfilledOrders: null, feesNotMeasured: false }, ordersBody, null, null)
    expect(t[0].sub).toBe('11.7 bps, 245 orders')
    expect(t[1].sub).toBe('3.0 bps')
  })
  it('without a window or a comparison no tile carries an "against" line and the grade label is unchanged', () => {
    const t = kpiTiles(headline, ordersBody, { kind: 'graded', letter: 'A', score: 93.4056, scoringVersion: 'v2.3.0' }, null)
    for (const x of t) expect(x.against).toBeUndefined()
    expect(t[3].label).toBe('Execution grade')
  })
})

// Period comparison (orders of 2026-12-03, step 2). The server serves the previous window's figures; a tile prints them as
// "against $Y in the N days before". The browser subtracts nothing and says nothing about better or worse.
// Hand values (the server's own test, auditWindow.test.ts): previous window of 10 days, 21 orders: total 21 x 0.03 = $0.63,
// fees 21 x 0.01 = $0.21; its unfilled cost $0.06.
describe('kpiTiles with a comparison', () => {
  const prevWindow = { from: '2023-12-31T00:00:00.000Z', to: '2024-01-10T00:00:00.000Z', days: 10 }
  const windowed = {
    available: true, window: { from: '2024-01-10T00:00:00.000Z', to: '2024-01-20T00:00:00.000Z', days: 10 },
    shortfall: { totals: { fees: { usd: 0.05, bps: 2.1, n: 3 } } },
    previous: { available: true, orders: 21, window: prevWindow,
      figures: { shortfall: { totals: { total: { usd: 0.63, bps: 3, n: 21 }, fees: { usd: 0.21, bps: 1, n: 21 } } }, unfilledCost: { usd: 0.06, count: 2, measured: 2 } } },
  }
  const grade = { kind: 'graded', letter: 'A', score: 93.4056, scoringVersion: 'v2.3.0' } as const
  it('the total, fees and unfilled tiles print the served previous figures; the grade tile has none and says whole history', () => {
    const t = kpiTiles(headline, windowed, grade, null)
    expect(t[0].against).toBe('against $0.63 in the 10 days before')
    expect(t[1].against).toBe('against $0.21 in the 10 days before')
    expect(t[2].against).toBe('against $0.06 in the 10 days before')
    expect(t[3].against).toBeUndefined()
    expect(t[3].label).toBe('Execution grade (whole history)')
  })
  it('an unavailable previous window gives every money tile the server\'s reason (a demo\'s January: no orders before Jan 1, 2024)', () => {
    const body = { ...windowed, previous: { available: false, reason: 'no_orders_before', orders: 0, minimum: 20, firstOrderAt: '2024-01-01T00:00:00.000Z',
      window: { from: '2023-12-01T00:00:00.000Z', to: '2024-01-01T00:00:00.000Z', days: 31 } } }
    const t = kpiTiles(headline, body, grade, null)
    for (const i of [0, 1, 2]) expect(t[i].against).toBe('insufficient data: no orders before Jan 1, 2024')
  })
  it('a previous figure that was not measured reads insufficient data, never $0.00', () => {
    const body = { ...windowed, previous: { ...windowed.previous, figures: { shortfall: { totals: { total: { usd: 0.63, bps: 3, n: 21 }, fees: null } }, unfilledCost: { usd: null, count: 2, measured: 0 } } } }
    const t = kpiTiles(headline, body, grade, null)
    expect(t[0].against).toBe('against $0.63 in the 10 days before')
    expect(t[1].against).toBe('insufficient data: this figure was not measured in the 10 days before')
    expect(t[2].against).toBe('insufficient data: this figure was not measured in the 10 days before')
  })
  it('a window without compare has no "against" line, but the grade says whole history', () => {
    const { previous: _p, ...noPrev } = windowed
    const t = kpiTiles(headline, noPrev, grade, null)
    for (const x of t) expect(x.against).toBeUndefined()
    expect(t[3].label).toBe('Execution grade (whole history)')
  })
  it('a window with no orders: the money tiles say insufficient data and why', () => {
    const empty = { available: false, reason: 'no_orders_in_window', window: { from: '2024-03-01T00:00:00.000Z', to: '2024-03-08T00:00:00.000Z', days: 7 } }
    const t = kpiTiles(null, empty, grade, null)
    for (const i of [0, 1, 2]) { expect(t[i].value).toBe('insufficient data'); expect(t[i].sub).toBe('no orders were placed in this period') }
  })
  it('no arrow and no judging word in any comparison line', () => {
    const t = kpiTiles(headline, windowed, grade, null)
    for (const x of t) expect(`${x.sub ?? ''} ${x.against ?? ''}`).not.toMatch(/[↑↓▲▼]|better|worse|improv|saved|up |down /i)
  })
})
