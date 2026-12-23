import { describe, expect, it } from 'vitest'
import { columnLevels, glyphRadius, hexToRgb,plotRect, printGlyphs, rgba } from './draw'

describe('printGlyphs: prints at their true time and price', () => {
  // view: t 1000..2000 ms, price 100..200 ticks. Plot rectangle x 50, y 20, 400 wide, 200 high.
  // print 1: t 1000, 100 ticks -> x 50, y 20 + 200 - 0 = 220 (bottom), bucket 0, buyer-initiated, span 1000 ms -> k = min(1, (1500/1000)^0.3 = 1.129) = 1, r = 1.2
  // print 2: t 1500, 150 ticks -> x 50 + 200 = 250, y 20 + 200 - 100 = 120, bucket 2, seller-initiated, r = 1.2 + 2 x 0.8 = 2.8
  // print 3: t 2500 is after the window and is not drawn.
  const p = { ts: Float64Array.from([1000, 1500, 2500]), ticks: Float64Array.from([100, 150, 120]), buy: Uint8Array.from([1, 0, 1]), bucket: Uint8Array.from([0, 2, 3]) }
  const g = printGlyphs(p, { t0: 1000, t1: 2000, pLo: 100, pHi: 200 }, { x: 50, y: 20, w: 400, h: 200 })
  it('keeps the two prints inside the window and drops the third', () => { expect(g.length).toBe(2) })
  it('x and y follow the linear scales', () => {
    expect([g[0].x, g[0].y]).toEqual([50, 220])
    expect([g[1].x, g[1].y]).toEqual([250, 120])
  })
  it('side and radius come from the tile', () => {
    expect(g.map((q) => q.buy)).toEqual([true, false])
    expect(g[0].r).toBeCloseTo(1.2, 12)
    expect(g[1].r).toBeCloseTo(2.8, 12)
  })
})

describe('glyphRadius', () => {
  it('bucket 3 in a 1.5 s window: (1.2 + 3 x 0.8) x 1 = 3.6', () => { expect(glyphRadius(3, 1500)).toBeCloseTo(3.6, 12) })
  it('is capped at 13 px', () => { expect(glyphRadius(20, 1500)).toBe(13) })
  it('shrinks in a wide window, never below 0.3 of the size: bucket 0 in 305 s is 1.2 x 0.3 = 0.36', () => { expect(glyphRadius(0, 305_000)).toBeCloseTo(0.36, 12) })
})

describe('columnLevels: the average price row of a time column', () => {
  it('column 3 has 3 trades on row 10 and 1 on row 14: (30 + 14) / 4 = 11; column 4 has one row', () => {
    const c = { ti: Int32Array.from([3, 3, 4]), pi: Int32Array.from([10, 14, 7]), buyN: Int32Array.from([1, 1, 2]), sellN: Int32Array.from([2, 0, 0]), buyVol: new Float64Array(3), sellVol: new Float64Array(3) }
    expect([...columnLevels(c)]).toEqual([11, 11, 7])
  })
})

describe('plotRect', () => {
  it('400 x 300 with no panel: x 62, y 12, width 400 - 62 - 14 = 324, height 300 - 12 - 28 = 260', () => {
    expect(plotRect(400, 300, 0)).toEqual({ x: 62, y: 12, w: 324, h: 260 })
  })
  it('a 0.42 panel leaves 58% of the plot height: 260 x 0.58 = 150.8', () => { expect(plotRect(400, 300, 0.42).h).toBeCloseTo(150.8, 9) })
})

describe('colour helpers', () => {
  it('hex to rgb and rgba text', () => { expect(hexToRgb('#1F5FD6')).toEqual([31, 95, 214]); expect(rgba('#FFFFFF', 0.5)).toBe('rgba(255,255,255,0.500)') })})
