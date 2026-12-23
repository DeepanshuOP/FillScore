import { describe, expect, it, vi } from 'vitest'
import { loadTile, TileError } from './loadTile'
import { INSIGHT_LEVELS, cellReadout, levelFacts, overlayFor, printReadout, readoutsFor, signedRows, sparkMarker, sparkPoints, splitWords, type InspectorManifest } from './inspectorModel'

// A small manifest with the same shape as the served one. Values are copied from the real manifest's strings, not computed.
const M = {
  figures: {
    effective: { bps: 0.76, usd: 0.0137 },
    horizons: { '1': { realizedBps: -2.39, impactBps: 3.15 }, '300': { realizedBps: 31.72, impactBps: -30.96 } },
    text: {
      fee: { usd: '$0.18', usd4: '$0.1805', bps: '10.00' },
      effective: { bps: '+0.76', usd: '+$0.0137', usd4: '+$0.0137' },
      horizons: {
        '1': { realizedBps: '\u22122.39', impactBps: '+3.15', realizedUsd4: '\u2212$0.0432', impactUsd4: '+$0.0569' },
        '300': { realizedBps: '+31.72', impactBps: '\u221230.96', realizedUsd4: '+$0.5724', impactUsd4: '\u2212$0.5587' },
      },
    },
  },
} as unknown as InspectorManifest

describe('readoutsFor: every string is a served string', () => {
  it('fee and effective do not depend on the horizon', () => {
    const r = readoutsFor(M, '1')
    expect(r.fee).toEqual({ main: '10.00 bps', sub: '$0.18' })
    expect(r.effective).toEqual({ main: '+0.76 bps', sub: '+$0.0137' })
  })
  it('realized and impact follow the horizon', () => {
    expect(readoutsFor(M, '1').realized).toEqual({ main: '\u22122.39 bps', sub: '\u2212$0.0432' })
    expect(readoutsFor(M, '300').impact).toEqual({ main: '\u221230.96 bps', sub: '\u2212$0.5587' })
  })
  it('a horizon the manifest does not hold reads "insufficient data", never a zero', () => {
    const r = readoutsFor(M, '15')
    expect(r.realized.main).toBe('insufficient data')
    expect(r.impact.main).toBe('insufficient data')
    expect(JSON.stringify(r.realized)).not.toMatch(/\b0\b/)
  })
})

describe('splitWords: impact is signed by the side', () => {
  it('the demo sale: the mid went from 42,555.415 to 42,687.165, so it rose and the impact is minus', () => {
    expect(splitWords('SELL', '5 min').impact).toBe('How far the mid had moved 5 min later. Minus means it rose.')
    expect(splitWords('BUY', '5 min').impact).toContain('Minus means it fell.')
    expect(splitWords('SELL', '5 min').realized).toBe('The same sale measured against that later mid.')
  })
})

describe('overlayFor: what is drawn at each level', () => {
  it('prints levels from 1 min down draw prints; the two wide levels draw density', () => {
    expect(INSIGHT_LEVELS.map((l) => [l, overlayFor(l).field])).toEqual([['24h', 'density'], ['1h', 'density'], ['1m', 'prints'], ['10s', 'prints'], ['1s', 'prints'], ['5m', 'prints']])
  })
  it('the caliper bracket appears at 1 s (effective) and at +5 min (signed), and nowhere else', () => {
    expect(INSIGHT_LEVELS.filter((l) => overlayFor(l).caliper !== null)).toEqual(['1s', '5m'])
    expect(overlayFor('1s').caliper).toBe('effective')
    expect(overlayFor('5m').caliper).toBe('signed')
  })
  it('the fill marker is drawn at every level; the mid and the two quote prints from 1 s', () => {
    for (const l of INSIGHT_LEVELS) expect(overlayFor(l).fill).toBe(true)
    expect(overlayFor('24h').mid).toBe(false)
    expect(overlayFor('1s').mid).toBe(true)
    expect(overlayFor('1s').quotePrints).toBe(true)
    expect(overlayFor('5m').quotePrints).toBe(false)
  })
})

describe('signedRows: the identity as lengths (no arithmetic here; the end points are served values)', () => {
  // effective +0.76; at 300 s impact -30.96 and realized +31.72. Impact runs 0 -> -30.96, realized runs -30.96 -> +0.76, effective 0 -> +0.76.
  const rows = signedRows(M.figures.effective.bps, M.figures.horizons['300']!.impactBps)
  it('impact starts at 0 and ends at its own value', () => { expect(rows.impact).toEqual({ from: 0, to: -30.96 }) })
  it('realized starts where impact ended and ends at the effective cost', () => { expect(rows.realized).toEqual({ from: -30.96, to: 0.76 }) })
  it('effective runs 0 -> effective, and the split point (-30.96) lies outside it', () => {
    expect(rows.effective).toEqual({ from: 0, to: 0.76 })
    expect(rows.splitOutside).toBe(true)
  })
  it('with same-sign parts the split point lies inside the bracket', () => { expect(signedRows(1.25, 0.5).splitOutside).toBe(false) })
})

describe('sparkPoints', () => {
  it('every point, scaled: t 0..3 over width 100, price 9..12 over height 20 (up is smaller y)', () => {
    const p = sparkPoints([0, 1, 2, 3], [10, 12, 11, 9], 100, 20, 10)
    const want = [[0, 20 - (1 / 3) * 20], [100 / 3, 0], [200 / 3, 20 - (2 / 3) * 20], [100, 20]]
    p.forEach(([x, y], i) => { expect(x).toBeCloseTo(want[i][0], 9); expect(y).toBeCloseTo(want[i][1], 9) })
  })
  it('over the limit it keeps each bin\'s lowest and highest point in time order: 6 points, limit 4, 2 bins', () => {
    // bins [0,1,2] prices [5, 9, 7] -> low 5 (t0), high 9 (t1); [3,4,5] prices [8, 2, 6] -> low 2 (t4), high 8 (t3) -> in time order 3 then 4
    const p = sparkPoints([0, 1, 2, 3, 4, 5], [5, 9, 7, 8, 2, 6], 50, 10, 4)
    expect(p.length).toBe(4)
    expect(p.map((q) => q[0])).toEqual([0, 10, 30, 40])
  })
})

describe('sparkMarker', () => {
  it('the print nearest to t = 2.2 is the third (index 2, price 11): x = 2/3 of 100, y = 20 - (11 - 9)/3 x 20', () => {
    const m = sparkMarker([0, 1, 2, 3], [10, 12, 11, 9], 100, 20, 2.2)!
    expect(m[0]).toBeCloseTo(200 / 3, 9)
    expect(m[1]).toBeCloseTo(20 - (2 / 3) * 20, 9)
  })
  it('no prints, no marker', () => { expect(sparkMarker([], [], 100, 20, 1)).toBeNull() })
})

describe('crosshair lines', () => {
  it('a print: 1704286901901 ms is 13:01:41.901 UTC; 4255364 ticks is 42,553.64', () => {
    expect(printReadout(1704286901901, 4255364, true)).toBe('13:01:41.901 UTC: buyer-initiated print at 42,553.64')
    expect(printReadout(1704286901901, 4255364, false)).toBe('13:01:41.901 UTC: seller-initiated print at 42,553.64')
  })
  it('a cell: column 1 of 15 s from 12:00:00 is 12:00:15 to 12:00:30; row 2 of 300 ticks from 4,074,900 is 4,075,500 to 4,075,800 ticks = $40,755 to $40,758', () => {
    const grid = { t0Ms: 1704283200000, dtMs: 15000, p0Ticks: 4074900, dpTicks: 300 }
    expect(cellReadout(grid, 1, 2, 3, 5)).toBe('12:00:15 to 12:00:30 UTC, $40,755 to $40,758: 3 buyer-initiated and 5 seller-initiated prints')
  })
})

describe('levelFacts: the text equivalent of a level', () => {
  const real = {
    provenance: 'Synthetic trader, real Binance prints of 2024-01-03',
    levels: [{ id: '1s', view: { windowText: '13:01:46.401 to 13:01:47.401 UTC', prints: 85 } }],
    figures: { sideLabel: 'SELL', text: { qty: '0.004241', avgPrice: '42,552.18', fillTime: '13:01:46.901', mid: '42,555.415', ask: '42,557.19', askTime: '13:01:46.862', bid: '42,553.64', bidTime: '13:01:46.888', effective: { bps: '+0.76', usd4: '+$0.0137' }, horizons: {} } },
  } as unknown as InspectorManifest
  it('the 1 s level names the fill, the two prints that set the mid, and the cost', () => {
    const f = levelFacts(real, '1s')
    expect(f).toContain('Synthetic trader, real Binance prints of 2024-01-03.')
    expect(f).toContain('Window 13:01:46.401 to 13:01:47.401 UTC, 85 public prints.')
    expect(f).toContain('The fill: SELL 0.004241 BTC at 42,552.18, 13:01:46.901 UTC.')
    expect(f).toContain('The mid before the fill: 42,555.415, set by the last buyer-initiated print 42,557.19 at 13:01:46.862 UTC and the last seller-initiated print 42,553.64 at 13:01:46.888 UTC.')
    expect(f).toContain('Effective cost +0.76 bps, +$0.0137.')
  })
  it('the wide levels do not name a cost', () => { expect(levelFacts(real, '24h').join(' ')).not.toMatch(/bps/) })
})

describe('loadTile: a time limit and a plain error', () => {
  it('returns the bytes', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(4) })
    expect((await loadTile('/t.bin', { fetchImpl: f as unknown as typeof fetch, timeoutMs: 1000 })).byteLength).toBe(4)
  })
  it('a 404 is an http error with the status', async () => {
    const f = vi.fn().mockResolvedValue({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) })
    await expect(loadTile('/t.bin', { fetchImpl: f as unknown as typeof fetch, timeoutMs: 1000 })).rejects.toMatchObject({ kind: 'http', status: 404 })
  })
  it('an answer slower than the limit is a timeout', async () => {
    vi.useFakeTimers()
    const f = vi.fn((_u: string, init?: RequestInit) => new Promise((_res, rej) => { init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))) }))
    const p = loadTile('/t.bin', { fetchImpl: f as unknown as typeof fetch, timeoutMs: 8000 })
    const assertion = expect(p).rejects.toBeInstanceOf(TileError)
    await vi.advanceTimersByTimeAsync(8001)
    await assertion
    await expect(p).rejects.toMatchObject({ kind: 'timeout' })
    vi.useRealTimers()
  })
  it('a network failure is a network error', async () => {
    const f = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(loadTile('/t.bin', { fetchImpl: f as unknown as typeof fetch, timeoutMs: 1000 })).rejects.toMatchObject({ kind: 'network' })
  })
})
