import { describe, expect, it } from 'vitest'
import { describeSavedView, hrefForView, readLocalViews, viewParamsOf, writeLocalViews, VIEW_NAME_MAX, type SavedViewItem } from './savedViews'

/**
 * Saved views, the browser's half (server features 2, step 6): which address parameters a view holds, how it is worded, how it is applied to the
 * address, and how a demo account keeps its views in the browser. Hand values:
 *   Orders, text "btc", side Buy, period 2024-01-01 to 2024-02-01 with compare -> { q: btc, side: BUY, from, to, compare: previous }
 *   a filter at its "all" value is not a filter and is not stored.
 *   applying that view on /app/orders?userId=demo-moderate&sample=1&order=7 keeps userId and sample, drops the order, sets the rest.
 */
const WHOLE = { from: null, to: null, compare: false }
const JAN = { from: '2024-01-01', to: '2024-02-01', compare: true }

describe('viewParamsOf', () => {
  it('holds the page filters that are set and the period', () => {
    expect(viewParamsOf('orders', { q: 'btc', side: 'BUY' }, JAN)).toEqual({ q: 'btc', side: 'BUY', from: '2024-01-01', to: '2024-02-01', compare: 'previous' })
    expect(viewParamsOf('fills', { symbol: 'ETHUSDT', side: 'SELL', grade: 'A' }, WHOLE)).toEqual({ symbol: 'ETHUSDT', side: 'SELL', grade: 'A' })
  })
  it('leaves out a filter at "all", an empty text, and a period of the whole history', () => {
    expect(viewParamsOf('orders', { q: '  ', side: 'all' }, WHOLE)).toEqual({})
    expect(viewParamsOf('fills', { symbol: 'ALL', side: 'ALL', grade: 'ALL' }, WHOLE)).toEqual({})
  })
  it('keeps no key the page does not own', () => {
    expect(viewParamsOf('fills', { q: 'btc', userId: 'demo-moderate' } as Record<string, string>, WHOLE)).toEqual({})
  })
})

describe('describeSavedView', () => {
  it('words the filters and the period', () => {
    expect(describeSavedView('orders', { q: 'btc', side: 'BUY', from: '2024-01-01', to: '2024-02-01', compare: 'previous' })).toBe('Text "btc" · Buy · January 2024, with the previous period')
    expect(describeSavedView('fills', { symbol: 'ETHUSDT', grade: 'A' })).toBe('ETHUSDT · Grade A · Whole history')
    expect(describeSavedView('orders', {})).toBe('No filters · Whole history')
  })
})

describe('hrefForView', () => {
  it('keeps userId and sample, drops the other view parameters, and sets the saved ones', () => {
    const cur = new URLSearchParams('userId=demo-moderate&sample=1&order=7&q=old&from=2023-05-01&to=2023-06-01')
    expect(hrefForView('/app/orders', 'orders', { q: 'btc', side: 'BUY' }, cur)).toBe('/app/orders?userId=demo-moderate&sample=1&q=btc&side=BUY')
  })
  it('a view of the whole history clears the period of the address', () => {
    const cur = new URLSearchParams('from=2024-01-01&to=2024-02-01&compare=previous')
    expect(hrefForView('/app/fills', 'fills', { symbol: 'BTCUSDT' }, cur)).toBe('/app/fills?symbol=BTCUSDT')
    expect(hrefForView('/app/fills', 'fills', {}, cur)).toBe('/app/fills')
  })
})

describe('local views of a demo account', () => {
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m } }
  const v = (id: string, name: string, page: 'orders' | 'fills' = 'orders'): SavedViewItem => ({ id, page, name, params: { side: 'BUY' }, createdAt: '2026-12-03T10:00:00.000Z' })

  it('keeps the views per demo account and page, in the browser only', () => {
    const s = store()
    writeLocalViews('demo-moderate', 'orders', [v('a', 'One')], s)
    writeLocalViews('demo-aggressive', 'orders', [v('b', 'Two')], s)
    expect(readLocalViews('demo-moderate', 'orders', s).map((x) => x.name)).toEqual(['One'])
    expect(readLocalViews('demo-aggressive', 'orders', s).map((x) => x.name)).toEqual(['Two'])
    expect(readLocalViews('demo-moderate', 'fills', s)).toEqual([])
  })
  it('reads nothing from a store that holds something that is not a list of views, and drops an item that is not a view', () => {
    const s = store()
    s.setItem('fs-views:demo-moderate:orders', '{"x":1}')
    expect(readLocalViews('demo-moderate', 'orders', s)).toEqual([])
    s.setItem('fs-views:demo-moderate:orders', JSON.stringify([v('a', 'Ok'), { id: 1 }, { id: 'z', page: 'orders', name: '', params: {}, createdAt: 'x' }]))
    expect(readLocalViews('demo-moderate', 'orders', s).map((x) => x.name)).toEqual(['Ok'])
    s.setItem('fs-views:demo-moderate:orders', 'not json')
    expect(readLocalViews('demo-moderate', 'orders', s)).toEqual([])
  })
  it('has the same name limit as the server', () => {
    expect(VIEW_NAME_MAX).toBe(40)
  })
})
