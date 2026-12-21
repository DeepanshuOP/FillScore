import { describe, expect, it } from 'vitest'
import { columnLayout, dateTickIndexes, tickTops } from './columns'

// Which days get a date under the chart: about six, evenly by position, the first always. Layout only; the labels are the served days'.
describe('dateTickIndexes: step = ceil(n / 6), every step-th day from the first', () => {
  it.each([
    [0, []], [1, [0]], [2, [0, 1]], [6, [0, 1, 2, 3, 4, 5]],
    [7, [0, 2, 4, 6]], // step ceil(7/6) = 2
    [14, [0, 3, 6, 9, 12]], // step ceil(14/6) = 3
    [31, [0, 6, 12, 18, 24, 30]], // step ceil(31/6) = 6; 30 is the last day
  ])('%i days', (n, want) => expect(dateTickIndexes(n)).toEqual(want))
})

// Layout only: where a served value sits in a box. The printed figures are the server's strings; nothing here is shown as a number.
describe('columnLayout: a column per served day, heights as fractions of the box', () => {
  it('[10, 20, null]: the zero line is at the bottom (1), 10 is half the box, 20 the whole box, a day with no figure has no column', () => {
    // lo = min(0, 10, 20) = 0, hi = max(0, 10, 20) = 20, span = 20; zero from the top = hi / span = 1
    // 10: height 10/20 = 0.5, top = 1 - 0.5 = 0.5; 20: height 1, top 0
    const l = columnLayout([10, 20, null])
    expect(l.zero).toBe(1)
    expect(l.cols).toEqual([{ top: 0.5, height: 0.5 }, { top: 0, height: 1 }, null])
  })
  it('[-5, 10]: span 15, zero 10/15 from the top; -5 hangs below it (height 1/3), 10 rises above it (height 2/3)', () => {
    const l = columnLayout([-5, 10])
    expect(l.zero).toBeCloseTo(2 / 3, 12)
    expect(l.cols[0]!.top).toBeCloseTo(2 / 3, 12)
    expect(l.cols[0]!.height).toBeCloseTo(1 / 3, 12)
    expect(l.cols[1]!.top).toBe(0)
    expect(l.cols[1]!.height).toBeCloseTo(2 / 3, 12)
  })
  it('on the served axis: [15] on -5..20 gives zero at 20/25 = 0.8, the column from 0.2 to 0.8; gridlines at 20/25 from the top for 0, 0 for 20', () => {
    // span 20 - (-5) = 25; zero from the top = 20/25 = 0.8; 15: height 15/25 = 0.6, top 0.8 - 0.6 = 0.2
    const l = columnLayout([15], { min: -5, max: 20 })
    expect(l.zero).toBeCloseTo(0.8, 12)
    expect(l.cols[0]!.top).toBeCloseTo(0.2, 12)
    expect(l.cols[0]!.height).toBeCloseTo(0.6, 12)
    expect(tickTops([{ usd: 20 }, { usd: 0 }, { usd: -5 }], { min: -5, max: 20 })).toEqual([0, 0.8, 1])
  })
  it('the axis reaches the highest column exactly: 15 on 0..15 fills the box', () => {
    const l = columnLayout([15], { min: 0, max: 15 })
    expect(l.cols[0]).toEqual({ top: 0, height: 1 })
    expect(l.zero).toBe(1)
  })
  it('all zero, or nothing: no column has any height (no division by zero)', () => {
    expect(columnLayout([0, 0]).cols).toEqual([{ top: 0, height: 0 }, { top: 0, height: 0 }])
    expect(columnLayout([]).cols).toEqual([])
    expect(columnLayout([null]).cols).toEqual([null])
  })
})
