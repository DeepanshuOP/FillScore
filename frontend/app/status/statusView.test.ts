import { describe, expect, it } from 'vitest'
import { findAdviceTerms, findConnectiveTerms } from '../../../backend/src/constants/adviceTerms'
import { describeAccountStatus, describeSources, STATUS_NOTE } from './statusView'

/**
 * The Status page words what `GET /api/preflight/exchanges` and `GET /api/account/status` served. Wording only: every state, number of
 * seconds and time is printed as served, and the page prints no percentage and no uptime. Hand values:
 *   Binance market data paused 388 s, read 2026-12-03T12:04:10Z -> "Paused, 388 s left", at "Dec 3, 2026, 12:04 UTC"
 *   Binance account API paused 120 s                            -> "Paused, 120 s left"
 *   Bybit reachable at 12:04:11, OKX unreachable at 12:04:12   -> "Reachable", "Unreachable" with the served detail
 */
const sources = (over: Record<string, unknown> = {}) => ({
  checkedAt: '2026-12-03T12:04:10.000Z', cached: false,
  exchanges: [
    { exchange: 'binance', status: 'rate_limited', httpStatus: 418, latencyMs: 0, checkedAt: '2026-12-03T12:04:10.000Z', detail: 'HTTP 418 received earlier; paused, no request sent',
      source: 'governor_paused', pauseRemainingS: 388, retryAfterS: 600, accountApi: { host: 'api.binance.com', paused: true, httpStatus: 429, pauseRemainingS: 120, retryAfterS: 120 },
      storedPause: { until: '2026-12-03T12:10:38.000Z', renewals: 0 } },
    { exchange: 'bybit', status: 'reachable', httpStatus: 200, latencyMs: 80, checkedAt: '2026-12-03T12:04:11.000Z', detail: 'HTTP 200' },
    { exchange: 'okx', status: 'unreachable', httpStatus: null, latencyMs: 5000, checkedAt: '2026-12-03T12:04:12.000Z', detail: 'request failed or timed out' },
    { exchange: 'bybit-alt', status: 'reachable', httpStatus: 200, latencyMs: 90, checkedAt: '2026-12-03T12:04:11.000Z', detail: 'HTTP 200' },
  ],
  ...over,
})
const row = (v: ReturnType<typeof describeSources>, key: string) => v.rows.find((r) => r.key === key)!

describe('describeSources', () => {
  it('lists Binance market data, Binance account API, Bybit and OKX, in that order', () => {
    expect(describeSources(200, sources()).rows.map((r) => [r.key, r.name])).toEqual([
      ['binance-market', 'Binance market data'], ['binance-account', 'Binance account API'], ['bybit', 'Bybit'], ['okx', 'OKX'],
    ])
  })

  it('a paused market-data host: the seconds left as served, the time of the reading, the stored pause', () => {
    const r = row(describeSources(200, sources()), 'binance-market')
    expect(r).toMatchObject({ state: 'paused', text: 'Paused, 388 s left', at: 'Dec 3, 2026, 12:04 UTC' })
    expect(r.note).toBe('This pause was stored before a restart and ends Dec 3, 2026, 12:10 UTC.')
  })

  it('a paused account API reads the pause our signed calls hold; no request is sent to probe it', () => {
    const r = row(describeSources(200, sources()), 'binance-account')
    expect(r).toMatchObject({ state: 'paused', text: 'Paused, 120 s left', at: 'Dec 3, 2026, 12:04 UTC' })
  })

  it('an account API with no pause says no pause is held, never "reachable"', () => {
    const body = sources()
    ;(body.exchanges[0] as { accountApi: unknown }).accountApi = { host: 'api.binance.com', paused: false, httpStatus: null, pauseRemainingS: 0, retryAfterS: null }
    const r = row(describeSources(200, body), 'binance-account')
    expect(r).toMatchObject({ state: 'no-pause', text: 'No pause held' })
    expect(r.note).toBe('No request is sent to this host to probe it; this is the pause our signed calls hold.')
  })

  it('reachable and unreachable, each at its own reading time, the unreachable with the served detail', () => {
    const v = describeSources(200, sources())
    expect(row(v, 'bybit')).toMatchObject({ state: 'reachable', text: 'Reachable', at: 'Dec 3, 2026, 12:04 UTC' })
    expect(row(v, 'okx')).toMatchObject({ state: 'unreachable', text: 'Unreachable', note: 'request failed or timed out' })
  })

  it('a market-data host that answered fine and holds no pause is reachable', () => {
    const body = sources()
    Object.assign(body.exchanges[0], { status: 'reachable', httpStatus: 200, source: 'binance_sent', pauseRemainingS: 0, detail: 'HTTP 200', storedPause: undefined })
    expect(row(describeSources(200, body), 'binance-market')).toMatchObject({ state: 'reachable', text: 'Reachable' })
  })

  it('an HTTP 429 from Bybit or OKX is unreachable with the served detail, not a pause (only Binance holds a stored pause)', () => {
    const body = sources()
    Object.assign(body.exchanges[1], { status: 'rate_limited', httpStatus: 429, detail: 'HTTP 429 (rate limited)' })
    expect(row(describeSources(200, body), 'bybit')).toMatchObject({ state: 'unreachable', note: 'HTTP 429 (rate limited)' })
  })

  it('a venue missing from the answer is insufficient data, never reachable', () => {
    const body = sources()
    body.exchanges = body.exchanges.filter((e) => e.exchange !== 'okx')
    expect(row(describeSources(200, body), 'okx')).toMatchObject({ state: 'unknown', text: 'Insufficient data: not read.', at: null })
  })

  it('an unreadable answer is insufficient data for the whole page; nothing before it arrives', () => {
    for (const [s, b] of [[500, null], [200, {}], [200, { exchanges: 'x' }]] as const) {
      const v = describeSources(s, b)
      expect(v.rows).toEqual([])
      expect(v.unreadable).toBe('Insufficient data: the readings could not be taken.')
    }
    expect(describeSources(null, null)).toEqual({ rows: [], unreadable: null })
  })

  it('prints no percentage and no uptime, and no advice or cause', () => {
    const text = JSON.stringify(describeSources(200, sources())) + STATUS_NOTE
    expect(text).not.toMatch(/%|uptime/i)
    expect(findAdviceTerms(text)).toEqual([])
    expect(findConnectiveTerms(text)).toEqual([])
    expect(STATUS_NOTE).toMatch(/readings taken/)
  })
})

describe('describeAccountStatus', () => {
  const body = { connections: [
    { exchange: 'binance', status: 'ok', lastSyncAt: '2026-12-03T09:05:00.000Z', lastSyncPartial: false },
    { exchange: 'okx', status: 'needs_attention', lastSyncAt: null, lastSyncPartial: false },
    { exchange: 'bybit', status: 'ok', lastSyncAt: '2026-12-02T08:00:00.000Z', lastSyncPartial: true },
  ], lastMeasurementAt: '2026-12-03T09:30:00.000Z' }

  it("prints each connection's last successful sync as served, in part when it was, and a connection that never synced as having none", () => {
    const v = describeAccountStatus(200, body)
    expect(v.connections).toEqual([
      { key: 'binance', name: 'Binance', text: 'Last successful sync Dec 3, 2026, 09:05 UTC.', note: null },
      { key: 'okx', name: 'OKX', text: 'No sync has finished.', note: 'The connection needs attention.' },
      { key: 'bybit', name: 'Bybit', text: 'Last successful sync Dec 2, 2026, 08:00 UTC, in part.', note: null },
    ])
    expect(v.measurement).toBe('Last measurement Dec 3, 2026, 09:30 UTC.')
  })

  it('no connection and no measured order are said so', () => {
    const v = describeAccountStatus(200, { connections: [], lastMeasurementAt: null })
    expect(v.connections).toEqual([])
    expect(v.empty).toBe('No exchange is connected.')
    expect(v.measurement).toBe('No order has been measured.')
  })

  it('signed out (401) says what signing in shows; any other failure is insufficient data', () => {
    expect(describeAccountStatus(401, null)).toMatchObject({ connections: [], signedOut: 'Sign in to see your connections and the time of your last measurement.' })
    expect(describeAccountStatus(500, null).unreadable).toBe('Insufficient data: the account status could not be read.')
    expect(describeAccountStatus(200, { connections: 'x' }).unreadable).toBe('Insufficient data: the account status could not be read.')
    expect(describeAccountStatus(null, null)).toMatchObject({ connections: [], unreadable: null, signedOut: null })
  })
})
