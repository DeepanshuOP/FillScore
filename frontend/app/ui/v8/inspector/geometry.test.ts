import { describe, expect, it } from 'vitest'
import { clockLabel, colourShare, easeInOut, fitPrices, highLow, lerpAround, lerpView, makeScale, nearestIndex, niceStep, niceTimeStep, priceTicks, tileAlphas, timeTicks, tourAt } from './geometry'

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

describe('lerpAround: a zoom that keeps the fill in sight', () => {
  const a = { t0: 0, t1: 100, pLo: 0, pHi: 10 }
  const b = { t0: 70, t1: 74, pLo: 4, pHi: 6.5 }
  const focus = { t: 73, p: 5 }
  it('u = 0 is a and u = 1 is b', () => {
    expect(lerpAround(a, b, focus, 0)).toEqual(a)
    expect(lerpAround(a, b, focus, 1)).toEqual(b)
  })
  it('u = 0.5: time span sqrt(100 x 4) = 20, the fill at (0.73 + 0.75) / 2 = 0.74 of it, so 73 - 14.8 = 58.2 to 78.2; price span sqrt(10 x 2.5) = 5, place (0.5 + 0.4) / 2 = 0.45, so 2.75 to 7.75', () => {
    const m = lerpAround(a, b, focus, 0.5)
    expect(m.t0).toBeCloseTo(58.2, 9); expect(m.t1).toBeCloseTo(78.2, 9)
    expect(m.pLo).toBeCloseTo(2.75, 9); expect(m.pHi).toBeCloseTo(7.75, 9)
  })
  it('the fill is inside the window all the way (lerpView loses it: at 0.9 its span is 100^0.1 x 4^0.9 = 5.52 around 69.8, up to 72.56)', () => {
    for (let u = 0; u <= 1; u += 0.05) {
      const m = lerpAround(a, b, focus, u)
      expect(m.t0).toBeLessThan(73); expect(m.t1).toBeGreaterThan(73)
    }
    expect(lerpView(a, b, 0.9).t1).toBeLessThan(73)
  })
})

describe('tourAt: one camera through several views', () => {
  // spans 1000, 100, 10: two parts of ln 10 each, so half way is the middle view and a quarter is the middle of the first part
  const views = [{ t0: 0, t1: 1000, pLo: 0, pHi: 10 }, { t0: 450, t1: 550, pLo: 4, pHi: 6 }, { t0: 495, t1: 505, pLo: 4.9, pHi: 5.1 }]
  const focus = { t: 500, p: 5 }
  it('starts at the first view, passes the middle one, ends at the last', () => {
    expect(tourAt(views, focus, 0)).toEqual({ i: 0, v: 0, view: views[0] })
    const mid = tourAt(views, focus, 0.5)
    expect(mid.view.t1 - mid.view.t0).toBeCloseTo(100, 6)
    expect(tourAt(views, focus, 1).view).toEqual(views[2])
  })
  it('a quarter of the way: v = 0.5 of part 0, span sqrt(1000 x 100) = 316.23', () => {
    const q = tourAt(views, focus, 0.25)
    expect([q.i, +q.v.toFixed(9)]).toEqual([0, 0.5])
    expect(q.view.t1 - q.view.t0).toBeCloseTo(316.2278, 3)
  })
})

describe('tileAlphas', () => {
  it('going in: only the wide tile up to 0.55, both at 0.8, only the narrow one at the end', () => {
    expect(tileAlphas(0.5, false)).toEqual({ from: 1, to: 0 })
    // 0.8: (0.8 - 0.55) / 0.3 = 0.8333, smooth = 0.6944 x (3 - 1.6667) = 0.9259
    expect(tileAlphas(0.8, false).from).toBe(1); expect(tileAlphas(0.8, false).to).toBeCloseTo(0.9259, 3)
    expect(tileAlphas(1, false)).toEqual({ from: 0, to: 1 })
  })
  it('going out is the same way backwards', () => {
    expect(tileAlphas(0, true)).toEqual({ from: 1, to: 0 })
    expect(tileAlphas(0.5, true)).toEqual({ from: 0, to: 1 })
  })
})

describe('colourShare: the colours come in when the trades can be told apart', () => {
  it('the minute (3,969 trades) on a desktop plot of 1,044 px is 3.8 a pixel: full colour; on a phone plot of 286 px it is 13.9: none', () => {
    expect(colourShare(3969 / 1044)).toBe(1)
    expect(colourShare(3969 / 286)).toBe(0)
  })
  it('ten seconds (637 trades) are coloured on both; five minutes (12,225) on neither: 11.7 a pixel at 1,044', () => {
    expect([637 / 1044, 637 / 286].map(colourShare)).toEqual([1, 1])
    expect([12225 / 1044, 12225 / 286].map(colourShare)).toEqual([0, 0])
  })
  it('half way in log scale between 4 and 9, sqrt(36) = 6, is 0.5', () => { expect(colourShare(6)).toBeCloseTo(0.5, 9) })
})

describe('fitPrices: the price window of a zoom follows the prices on screen', () => {
  it('ends keep their own window; a step between is the geometric mean of its neighbours: above the fill 8, 2, 1 -> (8 x 2 x 1)^(1/3) = 2.5198', () => {
    const f = fitPrices([{ lo: 96, hi: 108 }, { lo: 98, hi: 102 }, { lo: 99, hi: 101 }], 100, 1)
    expect([f[0], f[2]].map((w) => [+w.lo.toFixed(9), +w.hi.toFixed(9)])).toEqual([[96, 108], [99, 101]])
    expect(f[1].hi).toBeCloseTo(102.5198, 4)
    expect(f[1].lo).toBeCloseTo(98, 9)   // below: 4, 2, 1 -> 8^(1/3) = 2
  })
})

describe('highLow: one line through many marks', () => {
  it('keeps the lowest and the highest of each bucket, the nearer one first', () => {
    // bucket 0: y 5, 9, 2 -> 2 then 9 (the line starts at the lowest); bucket 1: y 3, 8 -> 9 is nearer to 8, so 8 then 3; bucket 2: one mark
    const x = [0, 0, 0, 1, 1, 2], y = [5, 9, 2, 3, 8, 4]
    expect(highLow(6, (i) => x[i], (i) => x[i], (i) => y[i])).toEqual([[0, 2], [0, 9], [1, 8], [1, 3], [2, 4]])
  })
  it('no marks, no line', () => { expect(highLow(0, () => 0, () => 0, () => 0)).toEqual([]) })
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
