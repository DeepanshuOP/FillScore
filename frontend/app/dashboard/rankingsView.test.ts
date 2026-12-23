/**
 * The noise-aware rankings view (orders of 2026-11-20). Hand case, written before the code:
 *   groups as the API returns them (backend rankWithNoise: ranked first, cheapest median first, then the too-few groups)
 *     A  n 40  median 1.0  interval [0.5, 1.5]  rank 1  tied with B
 *     B  n 25  median 1.8  interval [1.2, 2.4]  rank 1  tied with A, C   (nothing lies entirely below 1.2: A's high 1.5 > 1.2)
 *     C  n 30  median 3.0  interval [2.2, 3.6]  rank 2  tied with B      (A's high 1.5 < C's low 2.2: one group clearly cheaper)
 *     D  n 12  too few
 *   Expected rows: ranks 1, 1, 2 (they start at 1); A and B read "not distinguishable from"; D comes after the ranked ones
 *   as "too few to tell (12 orders; 20 are needed)". Shared axis = [min low, max high] = [0.5, 3.6].
 * The part 1 screenshots showed ranks 2, 3, 4 with no rank 1: the cause was the screenshot fixture (cut-fixtures.ts), which
 * numbered groups by position (i + 1) and wrote status "too_few"; the backend always gives the lowest interval rank 1.
 */
import { describe, expect, it } from 'vitest'
import { describeRankPlot, rankAnswer } from './rankingsView'

const body = {
  by: 'symbol', level: 0.9, minOrders: 20,
  groups: [
    { key: 'A', n: 40, median: 1.0, low: 0.5, high: 1.5, status: 'ranked', rank: 1, tiedWith: ['B'] },
    { key: 'B', n: 25, median: 1.8, low: 1.2, high: 2.4, status: 'ranked', rank: 1, tiedWith: ['A', 'C'] },
    { key: 'C', n: 30, median: 3.0, low: 2.2, high: 3.6, status: 'ranked', rank: 2, tiedWith: ['B'] },
    { key: 'D', n: 12, median: null, low: null, high: null, status: 'too-few', rank: null, tiedWith: [] },
  ],
}

describe('describeRankPlot', () => {
  const v = describeRankPlot(body)
  it('ranks start at 1 and overlapping groups share a rank', () => {
    expect(v.ranked.map((r) => [r.key, r.rank])).toEqual([['A', 1], ['B', 1], ['C', 2]])
  })
  it('names the groups it cannot tell apart', () => {
    expect(v.ranked[0].tie).toBe('not distinguishable from B')
    expect(v.ranked[1].tie).toBe('not distinguishable from A, C')
  })
  it('lists too-few groups after the ranked ones, with what is needed', () => {
    expect(v.tooFew).toEqual([{ key: 'D', n: 12, text: 'too few to tell (12 orders; 20 are needed)' }])
  })
  it('the shared axis spans the lowest low and the highest high', () => {
    expect(v.domain).toEqual([0.5, 3.6])
  })
  it('re-sorts by rank then median if an answer arrives in another order, and never shows a rank below 1', () => {
    const shuffled = describeRankPlot({ ...body, groups: [body.groups[3], body.groups[2], body.groups[0], body.groups[1]] })
    expect(shuffled.ranked.map((r) => r.key)).toEqual(['A', 'B', 'C'])
    expect(shuffled.tooFew.map((r) => r.key)).toEqual(['D'])
  })
  it('a group whose status is not "ranked" (any spelling) is too few, never ranked', () => {
    const odd = describeRankPlot({ ...body, groups: [{ ...body.groups[3], status: 'too_few' }] })
    expect(odd.ranked).toEqual([])
    expect(odd.tooFew).toHaveLength(1)
  })
  it('no groups: says so', () => {
    expect(describeRankPlot({ ...body, groups: [] }).empty).toBe('Insufficient data: no measured orders.')
  })
})

// The page's answer in one sentence, picked from the served medians and intervals. Deepanshu's rule (2026-12-23, website polish): a lowest
// or a highest is named only when its printed value differs from every other group's and its 90% interval overlaps none of theirs.
describe('rankAnswer', () => {
  const g = (key: string, median: number, low: number, high: number, rank: number) => ({ key, n: 30, median, low, high, status: 'ranked', rank, tiedWith: [] as string[] })
  const answer = (...groups: ReturnType<typeof g>[]) => rankAnswer(describeRankPlot({ ...body, groups }))

  it('names the lowest and the highest group when each stands apart from every other', () => {
    expect(answer(g('A', 1, 0.5, 1.1, 1), g('B', 1.8, 1.2, 2.1, 2), g('C', 3, 2.2, 3.6, 3))).toBe('A had the lowest median execution cost, 1.0 bps. C had the highest, 3.0 bps.')
  })
  it('equal printed values: BTCUSDT (-0.002) and ETHUSDT (-0.02) both print 0.0 bps, so neither is named the highest although their intervals are apart', () => {
    // the demo's own figures: SOLUSDT -0.5 stands apart, the other two print the same value
    expect(answer(g('SOLUSDT', -0.5, -0.53, -0.46, 1), g('ETHUSDT', -0.02, -0.022, -0.018, 2), g('BTCUSDT', -0.002, -0.003, -0.001, 3)))
      .toBe('SOLUSDT had the lowest median execution cost, −0.5 bps. ETHUSDT and BTCUSDT were too close to separate for the highest.')
  })
  it('overlapping intervals: A [0.5, 1.5] and B [1.2, 2.4] share 1.2 to 1.5, B and C [2.2, 3.6] share 2.2 to 2.4, so no end is named', () => {
    expect(rankAnswer(describeRankPlot(body))).toBe('A and B were too close to separate for the lowest median execution cost, and B and C for the highest.')
  })
  it('an overlap at the low end only: the highest is still named', () => {
    expect(answer(g('A', 1, 0.5, 1.5, 1), g('B', 1.8, 1.2, 2.1, 1), g('C', 3, 2.2, 3.6, 3))).toBe('A and B were too close to separate for the lowest median execution cost. C had the highest, 3.0 bps.')
  })
  it('intervals that only touch share a value, so they overlap', () => {
    expect(answer(g('A', 1, 0.5, 1.5, 1), g('B', 2, 1.5, 2.5, 1))).toBe('The 90% intervals of the lowest and the highest median overlap, so they were too close to separate.')
  })
  it('the lowest and the highest overlap: one sentence, no name', () => {
    expect(rankAnswer(describeRankPlot({ ...body, groups: body.groups.slice(0, 2) }))).toBe('The 90% intervals of the lowest and the highest median overlap, so they were too close to separate.')
  })
  it('more than three groups at one end are counted, not listed', () => {
    const near = ['01', '02', '03', '04'].map((k, i) => g(k, 1 + i / 100, 0.9, 1.2, 1))
    expect(answer(...near, g('09', 3, 2.2, 3.6, 5))).toBe('4 groups were too close to separate for the lowest median execution cost. 09 had the highest, 3.0 bps.')
  })
  // By hour the demo's medians are e.g. -0.02 and 0.01: both print as 0.0 bps, so "lowest 0.0, highest 0.0" would say nothing.
  it('when the lowest and the highest print as the same value, it says so once', () => {
    const near = [{ ...body.groups[0], median: -0.02, low: -0.03, high: -0.01 }, { ...body.groups[2], median: 0.01, low: 0.005, high: 0.3 }]
    expect(rankAnswer(describeRankPlot({ ...body, groups: near }))).toBe('Every median rounds to 0.0 bps, so the groups were too close to separate.')
  })
  it('one ranked group is stated alone; none gives no sentence', () => {
    expect(rankAnswer(describeRankPlot({ ...body, groups: [body.groups[0], body.groups[3]] }))).toBe('A is the only group with enough orders: its median execution cost was 1.0 bps.')
    expect(rankAnswer(describeRankPlot({ ...body, groups: [body.groups[3]] }))).toBeNull()
  })
})

// Live-site fixes, step 6 (2026-12-03): when every ranked group's median and interval print as 0.0 bps, a chart of identical zeros says
// nothing; one sentence says it instead (the table stays). "Prints as 0.0" is one-decimal rounding: |v| < 0.05 (0.049 -> 0.0, 0.05 -> 0.1).
describe('allZero: every median and interval rounds to 0.0 bps', () => {
  const g = (key: string, median: number, low: number, high: number) => ({ key, n: 30, median, low, high, status: 'ranked', rank: 1, tiedWith: [] as string[] })
  const view = (...groups: ReturnType<typeof g>[]) => describeRankPlot({ by: 'symbol', level: 0.9, minOrders: 20, groups })

  it('true when all three figures of every ranked group round to 0.0 (a tiny negative included)', () => {
    expect(view(g('A', 0, 0, 0), g('B', 0.04, -0.04, 0.049)).allZero).toBe(true)
  })
  it('false as soon as any median or interval end prints as more than 0.0', () => {
    expect(view(g('A', 0, 0, 0), g('B', 0.05, 0, 0)).allZero).toBe(false)           // 0.05 prints 0.1
    expect(view(g('A', 0, 0, 0.06)).allZero).toBe(false)                           // the interval's end
    expect(view(g('A', 0, -0.06, 0)).allZero).toBe(false)
    expect(view(g('A', 2.5, 1.5, 3.5)).allZero).toBe(false)
  })
  it('false with no ranked group (too few is its own sentence) and with no groups', () => {
    expect(describeRankPlot({ ...body, groups: [body.groups[3]] }).allZero).toBe(false)
    expect(describeRankPlot({ ...body, groups: [] }).allZero).toBe(false)
  })
})
