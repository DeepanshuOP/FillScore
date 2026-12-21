import { describe, expect, it } from 'vitest'
import { describeHeadline } from '../../../dashboard/headline'
import { kpiTiles } from '../../../dashboard/tiles'
import { describeBreakdown, divergingLayout, signed } from './breakdown'
import { ORDERS } from './fixtures'

// Hand fixture (fixtures.ts, the e2e "rebuilt demo"): execution -$18.50 (better than the market), unfilled +$3.50, fees +$30.00;
// 30 + 3.5 - 18.5 = 15, so the total is $15.00. The bar places the three served values on one axis around 0.
describe('divergingLayout: one axis, negative left of 0, positive right of 0, each part a segment (layout only)', () => {
  it('[-18.5, 3.5, 30]: span 18.5 + 33.5 = 52; zero at 18.5/52; execution fills 0 to zero; unfilled then fees stack to the right', () => {
    const l = divergingLayout([-18.5, 3.5, 30])
    expect(l.zero).toBeCloseTo(18.5 / 52, 12)
    expect(l.segs[0]).toEqual({ left: 0, width: 18.5 / 52 })
    expect(l.segs[1]!.left).toBeCloseTo(18.5 / 52, 12)
    expect(l.segs[1]!.width).toBeCloseTo(3.5 / 52, 12)
    expect(l.segs[2]!.left).toBeCloseTo(22 / 52, 12) // 18.5 + 3.5 = 22
    expect(l.segs[2]!.width).toBeCloseTo(30 / 52, 12)
    expect(l.segs[2]!.left + l.segs[2]!.width).toBeCloseTo(1, 12) // the bar ends at the right edge
  })
  it('only positive parts: zero is the left edge; [2, 3] gives 0 to 2/5 and 2/5 to 1', () => {
    const l = divergingLayout([2, 3])
    expect(l.zero).toBe(0)
    expect(l.segs[0]).toEqual({ left: 0, width: 2 / 5 })
    expect(l.segs[1]!.left).toBeCloseTo(2 / 5, 12)
    expect(l.segs[1]!.width).toBeCloseTo(3 / 5, 12)
  })
  it('only negative parts: zero is the right edge and the parts stack leftwards from it; [-2, -3]', () => {
    const l = divergingLayout([-2, -3])
    expect(l.zero).toBe(1)
    expect(l.segs[0]!.left).toBeCloseTo(3 / 5, 12) // 1 - 2/5
    expect(l.segs[0]!.width).toBeCloseTo(2 / 5, 12)
    expect(l.segs[1]!.left).toBeCloseTo(0, 12)
    expect(l.segs[1]!.width).toBeCloseTo(3 / 5, 12)
  })
  it('a part that was not measured has no segment; nothing at all or all zero has no width and no division by zero', () => {
    const l = divergingLayout([null, 3, 30])
    expect(l.segs[0]).toBeNull()
    expect(l.zero).toBe(0)
    expect(divergingLayout([null, null]).segs).toEqual([null, null])
    expect(divergingLayout([0, 0]).segs).toEqual([{ left: 0, width: 0 }, { left: 0, width: 0 }])
  })
})

describe('signed: the served amount with its sign printed', () => {
  it('a gain keeps the true minus, a cost gets a plus, zero and "<$0.01" stay as served', () => {
    expect(signed('−$18.50', -18.5)).toBe('−$18.50')
    expect(signed('$3.50', 3.5)).toBe('+$3.50')
    expect(signed('$0.00', 0)).toBe('$0.00')
    expect(signed('<$0.01', 0.004)).toBe('<$0.01')
  })
})

describe('describeBreakdown: the three served parts and the total', () => {
  const b = describeBreakdown(ORDERS, true)!
  it('three rows in the served order with the served words and a signed figure', () => {
    expect(b.rows.map((r) => [r.key, r.label, r.text, r.caption])).toEqual([
      ['execution', "Filled orders' execution, better than the market", '−$18.50', null],
      ['missed', 'Unfilled orders', '+$3.50', 'the market moved away from them'],
      ['fees', 'Fees', '+$30.00', 'at the published rate, not independently measured'],
    ])
  })
  it('the total row is the served total, formatted as the Total cost tile formats it, and equals that tile', () => {
    expect(b.total).toBe('$15.00')
    const tiles = kpiTiles(describeHeadline(ORDERS, true), ORDERS, null, null)
    expect(tiles[0].label).toBe('Total cost')
    expect(b.total).toBe(tiles[0].value)
  })
  it('the bar has one segment per measured part, with the same signed text', () => {
    expect(b.bar.segs.map((s) => s && s.text)).toEqual(['−$18.50', '+$3.50', '+$30.00'])
    expect(b.bar.zero).toBeCloseTo(18.5 / 52, 12)
  })
  it('an unfilled part that was not measured has no segment and no figure, only the served reason', () => {
    const body = { ...ORDERS, unfilledCost: { usd: null, count: 2, measured: 0 } }
    const r = describeBreakdown(body, true)!
    const missed = r.rows[1]
    expect(missed.text).toBeNull()
    expect(missed.caption).toBe('insufficient data: none of the 2 unfilled orders was measured')
    expect(r.bar.segs[1]).toBeNull()
  })
  it('a body without a strip gives nothing (the card then says "insufficient data")', () => {
    expect(describeBreakdown({ available: false }, false)).toBeNull()
    expect(describeBreakdown(null, false)).toBeNull()
  })
  it('the accessible name of the bar lists the served labels and figures', () => {
    expect(b.name).toBe("Filled orders' execution, better than the market −$18.50; Unfilled orders +$3.50; Fees +$30.00; total $15.00")
  })
})
