import { describe, expect, it } from 'vitest'
import { formatGap, placementLine } from './placementLine'

// Design v5 (orders of 2026-11-26, step 2): when the order was placed outside the chart's window, the receipt says so in words.
// The gap is the subtraction of two served timestamps (the order's createdAt and its first fill's time); nothing else is derived.
// Hand values, with t0 = 2024-01-24T09:03:20.000Z = Date.UTC(2024, 0, 24, 9, 3, 20):
//   first fill 09:09:01.000 -> 5 min 41 s = 341 000 ms   (09:09:01 - 09:03:20 = 6 min 41 s - 1 min = 5 min 41 s: 9*60+1 - (3*60+20) = 541 - 200 = 341 s)
//   6 900 ms -> "6.9 s";  170 000 ms -> "2 min 50 s";  300 000 ms -> "5 min";  3 725 000 ms -> "1 h 2 min" (3725 s = 62 min 5 s; hours drop seconds)
//   420 ms -> "420 ms";  42 000 ms -> "42 s";  a fill before the order was placed (negative gap) -> no sentence, nothing invented
const T0 = Date.UTC(2024, 0, 24, 9, 3, 20)
describe('formatGap', () => {
  it('words a duration with the units of the number-style table', () => {
    expect(formatGap(341_000)).toBe('5 min 41 s')
    expect(formatGap(6_900)).toBe('6.9 s')
    expect(formatGap(170_000)).toBe('2 min 50 s')
    expect(formatGap(300_000)).toBe('5 min')
    expect(formatGap(3_725_000)).toBe('1 h 2 min')
    expect(formatGap(420)).toBe('420 ms')
    expect(formatGap(42_000)).toBe('42 s')
  })
})
describe('placementLine', () => {
  it('names the placement time in UTC and how long before the first fill', () => {
    expect(placementLine(T0, T0 + 341_000)).toBe('Order placed 09:03:20 UTC, 5 min 41 s before the first fill')
  })
  it('says nothing when the gap is negative or a time is missing', () => {
    expect(placementLine(T0, T0 - 1)).toBeNull()
    expect(placementLine(Number.NaN, T0)).toBeNull()
  })
})
