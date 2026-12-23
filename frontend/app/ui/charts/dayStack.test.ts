import { describe, expect, it } from 'vitest'
import { dayStack, type StackDay } from './dayStack'

// "Cost per day" (app polish, 2026-12-23): each day is one column whose segments are the three served parts. Parts of the same sign stack
// outwards from the zero line. Layout only: positions are fractions of the plot height from its top; no printed figure comes from here.
const day = (o: Partial<StackDay>): StackDay => ({ total: null, fees: null, unfilled: null, execution: null, prev: null, ...o })
const near = (b: { top: number; height: number }, top: number, height: number) => { expect(b.top).toBeCloseTo(top, 9); expect(b.height).toBeCloseTo(height, 9) }

describe('dayStack', () => {
  it('stacks fees, unfilled and execution upwards, and hangs a small gain under zero without giving it a tick step of its own', () => {
    // day 1: fees 2 + unfilled 1 = 3 up, execution 0.1 down.  day 2: fees 4 + execution 0.5 = 4.5 up.
    // niceDomain(0, 4.5): step 2 -> top 6. The gain 0.1 is under 8% of 6 (0.48), so the floor is max(0.1, 2% of 6 = 0.12) = 0.12 below zero.
    // span 6.12, zero at 6 / 6.12
    const s = dayStack([day({ total: 2.9, fees: 2, unfilled: 1, execution: -0.1 }), day({ total: 4.5, fees: 4, unfilled: 0, execution: 0.5 })], false)
    expect(s.ticks.map((t) => t.usd)).toEqual([0, 2, 4, 6])
    expect(s.zero).toBeCloseTo(6 / 6.12, 9)
    const [a, b] = s.days
    expect(a.boxes.map((x) => x.key)).toEqual(['fees', 'unfilled', 'execution'])
    near(a.boxes[0], 4 / 6.12, 2 / 6.12)        // 0..2
    near(a.boxes[1], 3 / 6.12, 1 / 6.12)        // 2..3
    near(a.boxes[2], 6 / 6.12, 0.1 / 6.12)      // 0..-0.1
    expect(b.boxes.map((x) => x.key)).toEqual(['fees', 'execution'])   // a zero part has no segment
    near(b.boxes[1], 1.5 / 6.12, 0.5 / 6.12)    // 4..4.5
  })

  it('gives a large gain its own ticks under zero', () => {
    // up 3.5, down 1.85: 1.85 is over 8% of the top, so the floor is niceDomain(-1.85, 3.5): step 2 -> -2..4
    const s = dayStack([day({ total: 1.65, fees: 3, unfilled: 0.5, execution: -1.85 })], false)
    expect(s.ticks.map((t) => t.usd)).toEqual([-2, 0, 2, 4])
    expect(s.zero).toBeCloseTo(4 / 6, 9)
  })

  it('a day with a total but a missing part is one plain column of the total; a day without a total has none', () => {
    const s = dayStack([day({ total: 3, fees: null, unfilled: 1, execution: 1 }), day({})], false)
    expect(s.days[0].boxes.map((b) => b.key)).toEqual(['total'])
    expect(s.days[1].boxes).toEqual([])
  })

  it('counts the previous period in the scale only when comparing', () => {
    const rows = [day({ total: 1, fees: 1, unfilled: 0, execution: 0, prev: 7 })]
    expect(dayStack(rows, false).days[0].prev).toBeNull()
    // comparing: top is niceDomain(0, 7) = 8 (step 2), the previous column is 7 of 8 high
    near(dayStack(rows, true).days[0].prev!, 1 / 8, 7 / 8)
  })

  it('a period of empty days still has an axis', () => {
    const s = dayStack([day({}), day({})], false)
    expect(s.zero).toBe(1)
    expect(s.ticks).toEqual([{ usd: 0, top: 1 }])
  })
})
