import { describe, expect, it } from 'vitest'
import { clockLabel, easeInOut, lerpView, makeScale, nearestIndex, niceStep, niceTimeStep, priceTicks, timeTicks } from './geometry'

describe('nearestIndex: binary search over ascending times', () => {
  const ts = [10, 20, 20, 35]
  it('before the first and after the last time', () => {
    expect(nearestIndex(ts, -5)).toBe(0)
    expect(nearestIndex(ts, 100)).toBe(3)
  })
  it('an exact time takes the first of equal times: 20 -> index 1', () => { expect(nearestIndex(ts, 20)).toBe(1) })
  it('between two times it takes the closer: 19 -> 1 (1 from 20), 27 -> 2 (7 from 20, 8 from 35)', () => {
    expect(nearestIndex(ts, 19)).toBe(1)
    expect(nearestIndex(ts, 27)).toBe(2)
  })
  it('a tie takes the earlier: 15 is 5 from 10 and 5 from 20 -> 0', () => { expect(nearestIndex(ts, 15)).toBe(0) })
  it('an empty list has no nearest', () => { expect(nearestIndex([], 5)).toBe(-1) })
  it('works on a typed array', () => { expect(nearestIndex(Float64Array.from([1, 2, 3]), 2.4)).toBe(1) })
})

describe('lerpView: the zoom camera moves in log scale', () => {
  const a = { t0: 0, t1: 100, pLo: 0, pHi: 10 } // centre 50, span 100; price centre 5, span 10
  const b = { t0: 100, t1: 500, pLo: 20, pHi: 60 } // centre 300, span 400; price centre 40, span 40
  it('u = 0 is a and u = 1 is b', () => {
    expect(lerpView(a, b, 0)).toEqual(a)
    expect(lerpView(a, b, 1)).toEqual(b)
  })
  it('u = 0.5: span = sqrt(100 x 400) = 200, centre = (50 + 300) / 2 = 175, so 75 to 275; price span sqrt(10 x 40) = 20, centre 22.5, so 12.5 to 32.5', () => {
    const m = lerpView(a, b, 0.5)
    expect(m.t0).toBeCloseTo(75, 9); expect(m.t1).toBeCloseTo(275, 9)
    expect(m.pLo).toBeCloseTo(12.5, 9); expect(m.pHi).toBeCloseTo(32.5, 9)
  })
})

describe('easeInOut', () => {
  it('0, 1, the middle and a quarter: 4 x 0.25^3 = 0.0625', () => {
    expect(easeInOut(0)).toBe(0); expect(easeInOut(1)).toBe(1); expect(easeInOut(0.5)).toBe(0.5); expect(easeInOut(0.25)).toBeCloseTo(0.0625, 12)
  })
})

describe('makeScale: time and price to pixels', () => {
  // view t 1000..2000, price 100..200, plot rectangle x 50, y 20, 400 wide, 200 high. Price up is pixel up.
  const s = makeScale({ t0: 1000, t1: 2000, pLo: 100, pHi: 200 }, { x: 50, y: 20, w: 400, h: 200 })
  it('x: t 1000 -> 50, 1500 -> 250, 2000 -> 450', () => { expect(s.x(1000)).toBe(50); expect(s.x(1500)).toBe(250); expect(s.x(2000)).toBe(450) })
  it('y: price 100 -> 220 (bottom), 150 -> 120, 200 -> 20 (top)', () => { expect(s.y(100)).toBe(220); expect(s.y(150)).toBe(120); expect(s.y(200)).toBe(20) })
  it('inverse: pixel 250 -> t 1500', () => { expect(s.tAt(250)).toBe(1500) })
})

describe('ticks', () => {
  it('time step: a day gets 6 h, a second 200 ms, a minute 10 s, 305 s gets 60 s', () => {
    expect(niceTimeStep(86_400_000)).toBe(21_600_000) // 86,400,000 / 6 = 14,400,000; the first step at least that is 6 h
    expect(niceTimeStep(1000)).toBe(200) // 166.7 ms -> 200 ms
    expect(niceTimeStep(60_000)).toBe(10_000)
    expect(niceTimeStep(305_000)).toBe(60_000) // 50,833 ms -> 60 s
  })
  it('time ticks are the multiples of the step inside the window: 00:00, 06:00, 12:00, 18:00, 24:00 of 2024-01-03', () => {
    const t0 = 1704240000000
    expect(timeTicks(t0, t0 + 86_400_000, 21_600_000)).toEqual([0, 1, 2, 3, 4].map((i) => t0 + i * 21_600_000))
  })
  it('price step: range 20 aims at 5 ticks, raw 4, the nice step is 5', () => { expect(niceStep(20, 5)).toBe(5); expect(niceStep(18.89, 5)).toBe(5); expect(niceStep(532, 5)).toBe(200) })
  it('price ticks: 42540 to 42560 -> 42540, 42545, 42550, 42555, 42560', () => {
    expect(priceTicks(42540, 42560, 5)).toEqual([42540, 42545, 42550, 42555, 42560])
  })
  it('clock labels carry only the digits the step needs, in UTC', () => {
    const ms = 1704286906401 // 2024-01-03 13:01:46.401 UTC
    expect(clockLabel(ms, 60_000)).toBe('13:01')
    expect(clockLabel(ms, 1000)).toBe('13:01:46')
    expect(clockLabel(ms, 100)).toBe('13:01:46.4')
    expect(clockLabel(ms, 10)).toBe('13:01:46.40')
    expect(clockLabel(ms, 1)).toBe('13:01:46.401')
  })
})
