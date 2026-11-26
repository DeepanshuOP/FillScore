import { describe, expect, it } from 'vitest'
import { clockTick, niceDomain, niceTicks, niceTimeTicks, niceTimeTicksMin, padRange, priceAxis, priceDecimals, timeStep } from './ticks'

// Design v5 (orders of 2026-11-26, step 2): the receipt chart's time axis always carries at least 3 ticks, however narrow the fills'
// window is. `niceTimeTicksMin(lo, hi, 3)` takes the round step of `timeStep` and halves down the step list until 3 multiples fit.
// Hand values (epoch ms, steps from the list 1, 2, 5, 10, 20, 50, 100, 200, 500 ... ms):
//   1010..1190: range 180, raw 60 -> step 100 gives only 1100 (one tick); step 50 gives 1050, 1100, 1150 (three)
//   1000..1500: range 500, raw 167 -> step 200 gives 1000, 1200, 1400 (three already)
//   a range too narrow for any step to give 3 ticks (7..8: 1 ms, step 1 gives 7, 8 = two): returns the ticks it has, never invents one
describe('niceTimeTicksMin', () => {
  it('moves to a finer round step when the first step leaves fewer than 3 ticks', () => {
    expect(niceTimeTicks(1010, 1190, 3)).toEqual([1100])
    expect(niceTimeTicksMin(1010, 1190, 3)).toEqual({ ticks: [1050, 1100, 1150], step: 50 })
  })
  it('keeps the first step when it already gives 3', () => {
    expect(niceTimeTicksMin(1000, 1500, 3)).toEqual({ ticks: [1000, 1200, 1400], step: 200 })
    expect(timeStep(1000, 1500, 3)).toBe(200)
  })
  it('never invents a tick: a range of 1 ms returns the two it holds', () => {
    expect(niceTimeTicksMin(7, 8, 3).ticks).toEqual([7, 8])
  })
})

// Reviewer item (design v5 step 5): the receipt chart's time axis carried odd values (14:00:00.123) and its price axis a fixed two
// decimals. Time ticks are multiples of a round step (1, 2, 5 times a power of ten up to 500 ms, then 1, 2, 5, 10, 15, 30 s, 1, 2, 5
// min); price decimals are the decimals the stored public trades use, which is the symbol's tick size (trade prices are multiples of it).
// Hand values: day = Date.UTC(2024, 0, 15, 14, 0, 0) is a whole second, so a multiple of 200 ms from the epoch is a multiple of 200 ms after it.
// The step is the smallest round step at or above raw = range / target. The ticks are the multiples of the step inside the range.
//   14:00:00.123 to 14:00:00.987 is 864 ms; target 5: raw 172.8 ms -> step 200 ms -> .200 .400 .600 .800
//   0 to 42 s; target 4: raw 10.5 s -> step 15 s -> 0, 15 s, 30 s (45 s is past the end)
//   0 to 6 min; target 4: raw 90 s -> step 120 s -> 0, 2, 4, 6 min
const DAY = Date.UTC(2024, 0, 15, 14, 0, 0)
describe('niceTimeTicks', () => {
  it('picks the smallest round step at or above (range / target): 864 ms over 5 ticks is 200 ms', () => {
    expect(niceTimeTicks(DAY + 123, DAY + 987, 5)).toEqual([DAY + 200, DAY + 400, DAY + 600, DAY + 800])
  })
  it('seconds: 0 to 42 s over 4 ticks (raw 10.5 s) steps 15 s', () => {
    expect(niceTimeTicks(DAY, DAY + 42_000, 4)).toEqual([DAY, DAY + 15_000, DAY + 30_000])
  })
  it('a 6 minute range steps 2 minutes (raw 90 s; the next round step at or above it is 120 s)', () => {
    expect(niceTimeTicks(DAY, DAY + 360_000, 4)).toEqual([DAY, DAY + 120_000, DAY + 240_000, DAY + 360_000])
  })
  it('a flat or invalid range returns the one value or nothing', () => {
    expect(niceTimeTicks(DAY, DAY)).toEqual([DAY])
    expect(niceTimeTicks(NaN, DAY)).toEqual([])
  })
})

describe('clockTick', () => {
  it('prints milliseconds only when the step is under a second', () => {
    expect(clockTick(DAY + 200, 200)).toBe('14:00:00.200')
    expect(clockTick(DAY + 15_000, 15_000)).toBe('14:00:15')
  })
})

describe('priceDecimals', () => {
  it('is the most decimals any stored price uses: 42000.1 and 42000.25 need 2', () => {
    expect(priceDecimals([42000.1, 42000.25, 42001])).toBe(2)
  })
  it('whole prices need none; an 8-decimal price needs 8 (no float noise: 0.00001234 is 8, not 17)', () => {
    expect(priceDecimals([42000, 42001])).toBe(0)
    expect(priceDecimals([0.00001234, 0.00001235])).toBe(8)
  })
  it('no prices: 2 (the default)', () => {
    expect(priceDecimals([])).toBe(2)
  })
})

// Hand values (target 4 ticks): the step is 1, 2 or 5 times a power of ten, chosen from raw = (hi - lo) / 4.
//   0..8:    raw 2     -> mantissa 2   -> step 2   -> 0, 2, 4, 6, 8
//   0..9.6:  raw 2.4   -> mantissa 2.4 -> step 5   -> 0, 5
//   0..1:    raw 0.25  -> pow 0.1, mantissa 2.5 -> step 0.5 -> 0, 0.5, 1
//   0..3:    raw 0.75  -> pow 0.1, mantissa 7.5 -> step 1   -> 0, 1, 2, 3
//   0..4.4:  raw 1.1   -> mantissa 1.1 -> step 2   -> 0, 2, 4
//   -1.3..4.2: raw 1.375 -> step 2 -> first multiple at or above -1.3 is 0 (not -0) -> 0, 2, 4
describe('niceTicks', () => {
  it('ticks are multiples of 1, 2 or 5 times a power of ten', () => {
    expect(niceTicks(0, 8)).toEqual([0, 2, 4, 6, 8])
    expect(niceTicks(0, 9.6)).toEqual([0, 5])
    expect(niceTicks(0, 1)).toEqual([0, 0.5, 1])
    expect(niceTicks(0, 3)).toEqual([0, 1, 2, 3])
  })
  it('a dollar axis starts at $0 with round ticks', () => {
    expect(niceTicks(0, 4.4)).toEqual([0, 2, 4])
  })
  it('crosses zero cleanly, with no -0', () => {
    const t = niceTicks(-1.3, 4.2)
    expect(t).toEqual([0, 2, 4])
    expect(t.some((v) => Object.is(v, -0))).toBe(false)
  })
  it('small ranges carry no float noise (review fix): 0..0.8 gives 0, 0.2, 0.4, 0.6, 0.8', () => {
    expect(niceTicks(0, 0.8)).toEqual([0, 0.2, 0.4, 0.6, 0.8])
    expect(niceTicks(0, 0.3)).toEqual([0, 0.1, 0.2, 0.3])
  })
  it('a flat or invalid domain returns the single value or nothing', () => {
    expect(niceTicks(2, 2)).toEqual([2])
    expect(niceTicks(NaN, 2)).toEqual([])
  })
})

// Design v5 order, step 1 (receipt chart): price ticks at round steps that are multiples of the symbol's tick size, and the x range padded
// around the first and last mark so no trade sits on an edge. The tick size is the decimals of the stored trades (see priceDecimals).
// priceAxis(prices, decimals): tick = 10^-decimals; pad = max(10% of the span, one tick); step = max(round step for the padded range / 4, tick);
// domain = the padded span widened to multiples of the step; ticks = every step inside it.
//   310.4 .. 310.5, 1 decimal: tick .1, span .1, pad max(.01, .1) = .1 -> [310.3, 310.6]; range .3, raw .075 -> step .1 -> 310.3 310.4 310.5 310.6
//   100, 100.25, 108, 2 decimals: tick .01, span 8, pad .8 -> [99.2, 108.8]; range 9.6, raw 2.4 -> step 5 -> domain [95, 110] -> 95 100 105 110
//   100 and 100, 0 decimals: tick 1, span 0, pad 1 -> [99, 101]; range 2, raw .5 -> step .5 is below the tick -> step 1 -> 99 100 101
describe('priceAxis', () => {
  it('310.4 to 310.5 on a 0.1 tick: four distinct round ticks around the prices (the first build printed 310.5 three times)', () => {
    const a = priceAxis([310.4, 310.5], 1)
    expect(a.ticks).toEqual([310.3, 310.4, 310.5, 310.6])
    expect(a.domain).toEqual([310.3, 310.6])
  })
  it('a wide span uses 1, 2, 5 steps and ends the domain on step multiples', () => {
    const a = priceAxis([100, 100.25, 108], 2)
    expect(a.ticks).toEqual([95, 100, 105, 110])
    expect(a.domain).toEqual([95, 110])
  })
  it('the step is never below the tick size, and no price sits on the domain edge', () => {
    const a = priceAxis([100, 100], 0)
    expect(a.ticks).toEqual([99, 100, 101])
    expect(a.domain[0]).toBeLessThan(100)
    expect(a.domain[1]).toBeGreaterThan(100)
  })
  it('every tick is a multiple of the tick size and the labels at that many decimals are distinct', () => {
    const a = priceAxis([2305.14, 2305.14, 2305.3], 2)
    const labels = a.ticks.map((t) => t.toFixed(2))
    expect(new Set(labels).size).toBe(labels.length)
    for (const t of a.ticks) expect(Math.abs(t * 100 - Math.round(t * 100))).toBeLessThan(1e-6)
  })
  it('no price: an empty axis', () => {
    expect(priceAxis([], 2).ticks).toEqual([])
  })
})

// padRange(lo, hi): 8% of the span each side; a flat range gets 500 ms.   0..1000 -> [-80, 1080]   5000..5000 -> [4500, 5500]
describe('padRange', () => {
  it('widens the range by 8% of the span on each side', () => {
    expect(padRange(0, 1000)).toEqual([-80, 1080])
  })
  it('a single instant gets half a second each side', () => {
    expect(padRange(5000, 5000)).toEqual([4500, 5500])
  })
})

// niceDomain(1.3, 7.2): holds zero -> 0..7.2, step 2, upper end ceil(7.2 / 2) * 2 = 8.   niceDomain(-1.3, 4.2): step 2, [-2, ceil(2.1) * 2 = 6].
describe('niceDomain', () => {
  it('holds zero and the served values, ending on tick multiples', () => {
    expect(niceDomain(1.3, 7.2)).toEqual([0, 8])
    expect(niceDomain(-1.3, 4.2)).toEqual([-2, 6])
  })
})
