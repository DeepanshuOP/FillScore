import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decodeDensity, decodePrints } from './decode'
import type { InspectorManifest } from './inspectorModel'
import { LINE_TILES, joinTiles, lineBand, outline, windowOf, type LineTile } from './priceLine'

const cells = (rows: Array<[number, number]>) => ({ ti: Int32Array.from(rows, (r) => r[0]), pi: Int32Array.from(rows, (r) => r[1]), buyN: new Int32Array(rows.length).fill(1), sellN: new Int32Array(rows.length), buyVol: new Float64Array(rows.length), sellVol: new Float64Array(rows.length) })
const prints = (rows: Array<[number, number]>) => ({ ts: Float64Array.from(rows, (r) => r[0]), ticks: Float64Array.from(rows, (r) => r[1]), buy: new Uint8Array(rows.length), bucket: new Uint8Array(rows.length) })

describe('joinTiles: one line, each stretch from the finest tile', () => {
  // coarse: columns of 100 ms from t 0, price rows of 10 ticks from 0 (row r is at 10r + 5)
  //   col 0: rows 1..3 -> 15 to 35 at 50; col 1: rows 2..5 -> 25 to 55 at 150
  //   col 2: its middle, 250, lies in the prints' time (210 to 290): left out; col 3: row 4 only -> 45 to 45 at 350
  // prints: 40 at 210, 42 at 290
  const coarse: LineTile = { kind: 'density', grid: { t0Ms: 0, dtMs: 100, p0Ticks: 0, dpTicks: 10 }, cells: cells([[0, 1], [0, 2], [0, 3], [1, 2], [1, 5], [2, 9], [3, 4]]) }
  const fine: LineTile = { kind: 'prints', prints: prints([[210, 40], [290, 42]]) }
  const line = joinTiles([fine, coarse])
  it('keeps the range and the average of every column and every single trade, in time order', () => {
    // one trade in every cell: col 0 averages row (1 + 2 + 3) / 3 = 2 -> 25; col 1 row (2 + 5) / 2 = 3.5 -> 40
    expect([...line.t].map((t, i) => [t, line.lo[i], line.hi[i], line.avg[i], line.ms[i]])).toEqual([[50, 15, 35, 25, 100], [150, 25, 55, 40, 100], [210, 40, 40, 40, 0], [290, 42, 42, 42, 0], [350, 45, 45, 45, 100]])
  })
  it('a window takes one more step on each side: 100 to 200 -> from 50 to 210', () => {
    expect(windowOf(line, 100, 200)).toEqual([0, 3])
  })
  it('each pixel keeps its lowest and highest price, in its middle', () => {
    // one pixel for 100 ms, and y = price: pixel 2 holds 210 and 290 -> x (2.1 + 2.9) / 2 = 2.5, from 40 to 42
    const band = lineBand(line, 0, 400, (t) => t / 100, (p) => p)
    expect(band.line.map((p) => [p.top, p.bottom])).toEqual([[35, 15], [55, 25], [42, 40], [45, 45]])
    expect(band.range).toEqual(band.line)
    expect(band.line[2].x).toBeCloseTo(2.5, 12)
  })
  it('magnified, the line closes in on the average and the range stays', () => {
    // 100 ms are 3.25 pixels: (3.25 - 2) / 2.5 = 0.5, half way: col 0 is 15 + 5 = 20 to 35 - 5 = 30; col 1 is 32.5 to 47.5
    const half = lineBand(line, 0, 200, (t) => t * 0.0325, (p) => p)
    expect(half.line.slice(0, 2).map((p) => [p.top, p.bottom])).toEqual([[30, 20], [47.5, 32.5]])
    expect(half.range.slice(0, 2).map((p) => [p.top, p.bottom])).toEqual([[35, 15], [55, 25]])
    // 10 pixels: only the average
    expect(lineBand(line, 0, 200, (t) => t / 10, (p) => p).line.slice(0, 2).map((p) => [p.top, p.bottom])).toEqual([[25, 25], [40, 40]])
  })
  it('the outline goes along the tops and back along the bottoms', () => {
    expect(outline([{ x: 0, top: 3, bottom: 1 }, { x: 1, top: 4, bottom: 4 }])).toEqual([[0, 3], [1, 4], [1, 4], [0, 1]])
  })
  it('no tiles, no line', () => { expect(joinTiles([]).t.length).toBe(0); expect(lineBand(joinTiles([]), 0, 1, (t) => t, (p) => p).line).toEqual([]) })
})

describe('the stored tiles as one line', () => {
  const DIR = join(__dirname, '../../../../public/trade')
  const m = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')) as InspectorManifest
  const tile = (name: string): LineTile => {
    const meta = m.tiles[name], b = readFileSync(join(DIR, meta.file)), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
    return meta.kind === 'density' ? { kind: 'density', cells: decodeDensity(buf), grid: meta.grid! } : { kind: 'prints', prints: decodePrints(buf, meta.t0Ms!, meta.refTicks!) }
  }
  const line = joinTiles(LINE_TILES.map(tile))
  it('runs forward in time, once', () => {
    for (let i = 1; i < line.t.length; i++) if (line.t[i] < line.t[i - 1]) throw new Error(`goes back at ${i}`)
  })
  it('holds every single trade of the minute around the fill and of the five minutes after it', () => {
    // manifest: prints1min has 3,969 trades from 13:01:16.901; act34 has 12,225 from 13:01:41.901 (id 2811532315), which is trade
    // 2811532315 - 2811530356 = 1,959 of the minute. So 1,959 + 12,225 = 14,184 single trades.
    const [a, b] = [m.tiles.prints1min.t0Ms!, 1704287206901]
    let n = 0
    for (const t of line.t) if (t >= a && t <= b) n++
    expect(n).toBe(14184)
  })
  it('reaches the lowest and the highest price of the day', () => {
    // manifest source: day low 4,075,000 and high 4,550,000 ticks; the day tile's rows are 1,000 ticks high, a point is a row's middle
    let lo = Infinity, hi = -Infinity
    for (let i = 0; i < line.t.length; i++) { lo = Math.min(lo, line.lo[i]); hi = Math.max(hi, line.hi[i]) }
    expect(Math.abs(lo - 4075000)).toBeLessThanOrEqual(500)
    expect(Math.abs(hi - 4550000)).toBeLessThanOrEqual(500)
  })
})
