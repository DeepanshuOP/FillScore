import { describe, expect, it } from 'vitest'
import { columnLayout } from './columns'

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
  it('all zero, or nothing: no column has any height (no division by zero)', () => {
    expect(columnLayout([0, 0]).cols).toEqual([{ top: 0, height: 0 }, { top: 0, height: 0 }])
    expect(columnLayout([]).cols).toEqual([])
    expect(columnLayout([null]).cols).toEqual([null])
  })
})
