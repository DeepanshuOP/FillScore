// @vitest-environment jsdom
/**
 * F10: the coverage and gaps panel on Home and Costs. Every figure and every sentence is served by GET /api/audit/coverage; the fixture is
 * the hand-counted statement of backend/src/routes/__tests__/coverageRoute.test.ts (31 fills, 22 of 28 measured, 78.6 per cent).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { CoveragePanel } from './CoveragePanel'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const NO_PRINT = 'no fresh print within 5000 ms before the fill'
const measurement = {
  state: 'measured', minimumFills: 20, fillsOnMeasuredVenues: 28, measured: 22, awaiting: 2,
  notMeasured: [{ reason: NO_PRINT, fills: 3 }, { reason: 'another stored reason', fills: 1 }],
  measuredSharePct: 78.6, note: '22 of 28 fills on measured venues were measured against public trades.',
}
const body = {
  dataSource: 'real-user', fillsImported: 31,
  window: { first: '2024-02-01T00:00:00.000Z', last: '2024-03-05T09:30:15.250Z' },
  symbols: ['BNBUSDT', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
  venues: [
    { exchange: 'binance', fills: 28, status: 'measured against public trades' },
    { exchange: 'bybit', fills: 2, status: 'stored, not measured' },
    { exchange: 'okx', fills: 1, status: 'stored, not measured' },
  ],
  measurement,
  historyLimits: [{ exchange: 'okx', text: 'OKX answers fill history for the last 3 months.', source: 'https://app.okx.com/docs-v5/en/' }],
}

let root: ReturnType<typeof createRoot> | null = null
const host = document.createElement('div')
const paths: string[] = []
afterEach(() => { act(() => root?.unmount()); root = null; host.innerHTML = ''; paths.length = 0 })

async function mount(status: number, served: unknown, query = '') {
  document.body.appendChild(host)
  root = createRoot(host)
  const request = async (path: string) => { paths.push(path); return { status, body: served } }
  await act(async () => { root!.render(<CoveragePanel query={query} request={request} />) })
  await act(async () => { await Promise.resolve() })
}
const text = () => (host.textContent ?? '').replace(/\s+/g, ' ')

describe('CoveragePanel', () => {
  it('asks the coverage route for the account on screen', async () => {
    await mount(200, body, '?userId=demo-moderate')
    expect(paths).toEqual(['/audit/coverage?userId=demo-moderate'])
  })

  it('shows the served share as a measured value, with the served sentence', async () => {
    await mount(200, body)
    const v = host.querySelector('[data-state="measured"]')
    expect(v?.getAttribute('aria-label')).toContain('Fills measured: 78.6 %')
    expect(text()).toContain('22 of 28 fills on measured venues were measured against public trades.')
  })

  it('shows the imported count, the window in UTC and the symbols', async () => {
    await mount(200, body)
    expect(host.querySelector('[data-testid="coverage-imported"]')?.textContent).toBe('31')
    expect(text()).toContain('2024-02-01 00:00 UTC to 2024-03-05 09:30 UTC')
    expect(text()).toContain('BNBUSDT, BTCUSDT, ETHUSDT, SOLUSDT')
  })

  it('lists each stored reason with its count, and the fills awaiting measurement', async () => {
    await mount(200, body)
    const gaps = [...host.querySelectorAll('[data-testid="coverage-gap"]')].map((e) => e.textContent)
    expect(gaps).toEqual([`${NO_PRINT}: 3`, 'another stored reason: 1', 'awaiting measurement: 2'])
  })

  it('names Bybit and OKX as stored, not measured', async () => {
    await mount(200, body)
    const venues = [...host.querySelectorAll('[data-testid="coverage-venue"]')].map((e) => e.textContent)
    expect(venues).toEqual(['Binance: 28 fills, measured against public trades', 'Bybit: 2 fills, stored, not measured', 'OKX: 1 fill, stored, not measured'])
  })

  it('prints each history limit with a link to its source', async () => {
    await mount(200, body)
    const a = host.querySelector('[data-testid="coverage-limit"] a')
    expect(text()).toContain('OKX answers fill history for the last 3 months.')
    expect(a?.getAttribute('href')).toBe('https://app.okx.com/docs-v5/en/')
  })

  it('under the minimum sample: insufficient data, the served sentence, and no percentage anywhere', async () => {
    await mount(200, { ...body, measurement: { ...measurement, state: 'insufficient', measured: 7, measuredSharePct: null, note: 'Insufficient data: 7 fills were measured; the minimum sample is 20.' } })
    expect(host.querySelector('[data-state="insufficient"]')).not.toBeNull()
    expect(text()).toContain('7 fills were measured; the minimum sample is 20.')
    expect(host.querySelector('[data-state="measured"]')).toBeNull()
    expect(text()).not.toContain('%')
  })

  it('not computed (a demo): the not-computed state with the served reason, and no gap rows', async () => {
    await mount(200, { ...body, dataSource: 'synthetic-demo', historyLimits: [], measurement: { state: 'not-computed', minimumFills: 20, fillsOnMeasuredVenues: 31, measured: null, awaiting: null, notMeasured: [], measuredSharePct: null,
      note: 'Not computed for this data: the demo fills were measured in an offline build, and no per-fill measurement is stored.' } })
    expect(host.querySelector('[data-state="not-computed"]')).not.toBeNull()
    expect(text()).toContain('the demo fills were measured in an offline build, and no per-fill measurement is stored.')
    expect(host.querySelectorAll('[data-testid="coverage-gap"]')).toHaveLength(0)
    expect(text()).not.toMatch(/\b0 %|\b0%/)
  })

  it('a failed request says so and shows no figure', async () => {
    await mount(500, null)
    expect(text()).toContain('The coverage statement could not be loaded.')
    expect(host.querySelector('[data-testid="coverage-imported"]')).toBeNull()
  })
})
