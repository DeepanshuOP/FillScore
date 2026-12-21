import { describe, it, expect } from 'vitest'
import { costByDayView, legendBefore } from './costByDayView'

describe('legendBefore', () => {
  it('reads "The 15 days before", "The day before" for one day, "The days before" when no length was served, and one decimal for a part day', () => {
    expect(legendBefore(15)).toBe('The 15 days before, day by day')
    expect(legendBefore(1)).toBe('The day before, day by day')
    expect(legendBefore(null)).toBe('The days before, day by day')
    expect(legendBefore(14.5)).toBe('The 14.5 days before, day by day')
  })
})

// View model of "Cost per day" (orders of 2026-12-03, step 3). Every figure is served (GET /audit/cost-by-day sums on the server);
// this only labels days and formats money. A day with no order has no column; a figure not measured reads in words, never $0.
// Hand values (the server's own fixture in auditWindow.test.ts, window 2024-01-10 to 2024-01-12 here):
//   01-10: 1 order, total 0.10, fees 0.04, unfilled 0, execution 0.06; 01-11: no order.
//   previous (01-08, 01-09) by index: 01-08 no order; 01-09: 1 order, total 0.03.
const day = (d: string, index: number | null, orders: number, t: number | null, f: number | null, u: number | null, e: number | null) =>
  ({ day: d, index, orders, totalUsd: t, feesUsd: f, unfilledUsd: u, executionUsd: e })
const prevWindow = { from: '2024-01-08T00:00:00.000Z', to: '2024-01-10T00:00:00.000Z', days: 2 }

describe('costByDayView', () => {
  const body = {
    available: true, window: { from: '2024-01-10T00:00:00.000Z', to: '2024-01-12T00:00:00.000Z', days: 2 },
    days: [day('2024-01-10', 0, 1, 0.10, 0.04, 0, 0.06), day('2024-01-11', 1, 0, null, null, null, null)],
    previous: { available: true, orders: 21, window: prevWindow, days: [day('2024-01-08', 0, 0, null, null, null, null), day('2024-01-09', 1, 1, 0.03, 0.01, 0, 0.02)] },
  }
  it('one row per served day with a short date label and the served figures', () => {
    const v = costByDayView(body)
    expect(v.kind).toBe('rows')
    if (v.kind !== 'rows') return
    expect(v.rows.map((r) => r.label)).toEqual(['Jan 10', 'Jan 11'])
    expect(v.rows[0]).toMatchObject({ day: '2024-01-10', orders: 1, total: 0.10, fees: 0.04, unfilled: 0, execution: 0.06, totalText: '$0.10', feesText: '$0.04', unfilledText: '$0.00', executionText: '$0.06' })
  })
  it('the served y axis passes through as served (ticks with their dollar text); none served, none made up', () => {
    const axis = { min: 0, max: 0.1, step: 0.05, ticks: [{ usd: 0, text: '$0.00' }, { usd: 0.05, text: '$0.05' }, { usd: 0.1, text: '$0.10' }] }
    const v = costByDayView({ ...body, axis })
    if (v.kind !== 'rows') throw new Error('rows expected')
    expect(v.axis).toEqual({ min: 0, max: 0.1, ticks: axis.ticks }) // the step is the server's business; the chart needs the ends and the ticks
    const w = costByDayView(body)
    if (w.kind !== 'rows') throw new Error('rows expected')
    expect(w.axis).toBeNull()
    // a malformed axis (a tick without its text) is dropped whole, never patched
    const bad = costByDayView({ ...body, axis: { min: 0, max: 1, step: 1, ticks: [{ usd: 0 }] } })
    if (bad.kind !== 'rows') throw new Error('rows expected')
    expect(bad.axis).toBeNull()
  })
  it('a day with no order has no column value and the words "no orders", never $0.00', () => {
    const v = costByDayView(body)
    if (v.kind !== 'rows') throw new Error('rows expected')
    expect(v.rows[1]).toMatchObject({ orders: 0, total: null, totalText: 'no orders', feesText: 'no orders' })
  })
  it('the previous period lines up by index and names its own day: 01-09 is index 1, total $0.03', () => {
    const v = costByDayView(body)
    if (v.kind !== 'rows') throw new Error('rows expected')
    expect(v.compare).toBe(true)
    expect(v.rows[0]).toMatchObject({ prev: null, prevDay: '2024-01-08', prevText: 'no orders' })
    expect(v.rows[1]).toMatchObject({ prev: 0.03, prevDay: '2024-01-09', prevText: '$0.03' })
    expect(v.previousNote).toBeNull()
  })
  it('an unavailable previous period has no series and gives the server\'s reason in words', () => {
    const v = costByDayView({ ...body, previous: { available: false, reason: 'no_orders_before', orders: 0, minimum: 20, firstOrderAt: '2024-01-10T00:00:00.000Z', window: { from: '2024-01-08T00:00:00.000Z', to: '2024-01-10T00:00:00.000Z', days: 2 } } })
    if (v.kind !== 'rows') throw new Error('rows expected')
    expect(v.compare).toBe(false)
    expect(v.previousNote).toBe('insufficient data: no orders before Jan 10, 2024')
    expect(v.rows.every((r) => r.prev === null && r.prevDay === null)).toBe(true)
  })
  it('a day with orders whose figure was not measured says so', () => {
    const v = costByDayView({ available: true, window: null, days: [day('2024-01-20', null, 2, null, null, null, null)] })
    if (v.kind !== 'rows') throw new Error('rows expected')
    expect(v.rows[0]).toMatchObject({ orders: 2, total: null, totalText: 'not measured', executionText: 'not measured' })
  })
  it('a negative day prints with a true minus and no judging', () => {
    const v = costByDayView({ available: true, window: null, days: [day('2024-01-19', null, 1, -0.04, 0, 0, -0.04)] })
    if (v.kind !== 'rows') throw new Error('rows expected')
    expect(v.rows[0].totalText).toBe('−$0.04')
  })
  it('the year is in the label only when the days span two years', () => {
    const same = costByDayView({ available: true, window: null, days: [day('2024-01-20', null, 1, 1, 0, 0, 1), day('2024-03-02', null, 1, 1, 0, 0, 1)] })
    const span = costByDayView({ available: true, window: null, days: [day('2023-12-30', null, 1, 1, 0, 0, 1), day('2024-01-02', null, 1, 1, 0, 0, 1)] })
    if (same.kind !== 'rows' || span.kind !== 'rows') throw new Error('rows expected')
    expect(same.rows.map((r) => r.label)).toEqual(['Jan 20', 'Mar 2'])
    expect(span.rows.map((r) => r.label)).toEqual(['Dec 30, 2023', 'Jan 2, 2024'])
  })
  it('states, never zeros, when nothing was served', () => {
    expect(costByDayView(null)).toEqual({ kind: 'state', text: 'insufficient data: the server sent no daily costs' })
    expect(costByDayView({ available: false, reason: 'no_orders' })).toEqual({ kind: 'state', text: 'insufficient data: no orders' })
    expect(costByDayView({ available: false, reason: 'no_orders_in_window' })).toEqual({ kind: 'state', text: 'insufficient data: no orders were placed in this period' })
  })
  it('no arrow and no judging word in any text it makes', () => {
    const v = costByDayView(body)
    if (v.kind !== 'rows') throw new Error('rows expected')
    const text = JSON.stringify(v.rows.map((r) => [r.totalText, r.prevText])) + (v.previousNote ?? '')
    expect(text).not.toMatch(/[↑↓▲▼]|better|worse|improv|saved/i)
  })
})
