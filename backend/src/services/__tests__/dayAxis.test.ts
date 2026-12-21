import { describe, it, expect } from 'vitest';
import { dayAxis } from '../dayAxis';

// The y axis of "Cost per day", computed on the server so the browser prints ticks and computes none. Pure: the day totals in, a
// "nice" axis out: a step of 1, 2 or 5 times a power of ten, giving about three intervals, from the tick at or below the lowest
// value (never above 0) to the tick at or above the highest value (never below 0). Each tick carries its dollar text.
// Hand cases (raw = span / 3; mag = 10^floor(log10 raw); step = the smallest of 1, 2, 5, 10 times mag that is >= raw):
//   [15]            lo 0, hi 15: raw 5, mag 1, step 5 (5 >= 5): ticks 0, 5, 10, 15
//   [0.6, 0.2]      hi 0.6: raw 0.2, mag 0.1, step 0.2 (2 x 0.1 >= 0.2): ticks 0, 0.2, 0.4, 0.6
//   [-18.5, 30]     span 48.5: raw 16.17, mag 10, step 20 (2 x 10 >= 16.17): from floor(-18.5/20) x 20 = -20 to ceil(30/20) x 20 = 40
//   [1234]          raw 411.33, mag 100, step 500: ticks 0, 500, 1,000, 1,500
//   [7.5, 12]       hi 12: raw 4, mag 1, step 5: 0, 5, 10, 15
describe('dayAxis', () => {
    const t = (a: ReturnType<typeof dayAxis>) => a && a.ticks.map(x => [x.usd, x.text]);
    it('[15]: 0, 5, 10, 15 dollars, whole dollars on the labels', () => {
        const a = dayAxis([15])!;
        expect(t(a)).toEqual([[0, '$0'], [5, '$5'], [10, '$10'], [15, '$15']]);
        expect([a.min, a.max]).toEqual([0, 15]);
    });
    it('[0.6, 0.2, null]: a step of 20 cents, cents on every label', () => {
        const a = dayAxis([0.6, 0.2, null])!;
        expect(t(a)).toEqual([[0, '$0.00'], [0.2, '$0.20'], [0.4, '$0.40'], [0.6, '$0.60']]);
        expect([a.min, a.max]).toEqual([0, 0.6]);
    });
    it('[-18.5, 30]: a negative day reaches below 0, with a true minus sign: -20, 0, 20, 40', () => {
        const a = dayAxis([-18.5, 30])!;
        expect(t(a)).toEqual([[-20, '−$20'], [0, '$0'], [20, '$20'], [40, '$40']]);
        expect([a.min, a.max]).toEqual([-20, 40]);
    });
    it('[1234]: thousands separators: 0, 500, 1,000, 1,500', () => {
        expect(t(dayAxis([1234]))).toEqual([[0, '$0'], [500, '$500'], [1000, '$1,000'], [1500, '$1,500']]);
    });
    it('[7.5, 12]: step 5, 0 to 15', () => {
        expect(t(dayAxis([7.5, 12]))).toEqual([[0, '$0'], [5, '$5'], [10, '$10'], [15, '$15']]);
    });
    it('floating-point steps are exact: step 0.1 gives 0.3, not 0.30000000000000004', () => {
        // [0.3]: raw 0.1, mag 0.1, step 0.1 (>= raw within rounding): ticks 0, 0.1, 0.2, 0.3
        expect(t(dayAxis([0.3]))!.map(x => x[0])).toEqual([0, 0.1, 0.2, 0.3]);
    });
    it('nothing measured, or only zeros: no axis (never an invented scale)', () => {
        expect(dayAxis([])).toBeNull();
        expect(dayAxis([null, null])).toBeNull();
        expect(dayAxis([0, 0])).toBeNull();
    });
});
