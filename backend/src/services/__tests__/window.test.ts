import { describe, it, expect } from 'vitest';
import { windowQuerySchema } from '../../validation/schemas';
import { parseWindow, inWindow, previousOf, windowEcho, selectWindow, previousStatus, monthsWithOrders, MIN_WINDOW_ORDERS } from '../window';

// Server windowing (orders of 2026-12-03, step 1). A window is [from, to) in UTC: the start is inclusive, the end exclusive.
// An order belongs to a window by its placement time (createdAt); its fills follow the order. A fill with no stored order
// belongs by its own execution time. Hand-computed fixture, window W = [2024-01-10, 2024-01-20), length 10 days:
//   A 01-09 23:59:59.999  outside (1 ms before the start)
//   B 01-10 00:00:00.000  inside  (exactly the start: inclusive)
//   C 01-15 12:00:00      inside
//   D 01-19 23:59:59.999  inside  (1 ms before the end)
//   E 01-20 00:00:00.000  outside (exactly the end: exclusive)
//   F 01-25 00:00:00      outside
// So W holds B, C, D = 3 orders. The previous window of equal length is [2023-12-31, 2024-01-10): 10 days before the
// start, which holds A = 1 order.
const T = (s: string) => new Date(s);
const ord = (orderId: string, createdAt: string) => ({ exchange: 'binance', symbol: 'BTCUSDT', orderId, createdAt: T(createdAt) });
const ORDERS = [
    ord('A', '2024-01-09T23:59:59.999Z'), ord('B', '2024-01-10T00:00:00.000Z'), ord('C', '2024-01-15T12:00:00.000Z'),
    ord('D', '2024-01-19T23:59:59.999Z'), ord('E', '2024-01-20T00:00:00.000Z'), ord('F', '2024-01-25T00:00:00.000Z'),
];
const W = { from: T('2024-01-10T00:00:00.000Z'), to: T('2024-01-20T00:00:00.000Z') };

describe('windowQuerySchema (validation)', () => {
    it('absent from and to mean the whole history', () => {
        expect(windowQuerySchema.parse({})).toEqual({});
    });
    it('accepts a UTC date and a UTC instant', () => {
        expect(windowQuerySchema.parse({ from: '2024-01-10', to: '2024-01-20T00:00:00Z' })).toEqual({ from: '2024-01-10', to: '2024-01-20T00:00:00Z' });
        expect(windowQuerySchema.parse({ from: '2024-01-10T00:00:00.500Z' }).from).toBe('2024-01-10T00:00:00.500Z');
    });
    it.each([
        ['an impossible date', { from: '2024-02-30' }],
        ['a month number out of range', { from: '2024-13-01' }],
        ['text', { from: 'yesterday' }],
        ['an offset instead of Z', { from: '2024-01-10T00:00:00+02:00' }],
        ['an instant with no zone', { to: '2024-01-10T00:00:00' }],
        ['an empty string', { from: '' }],
        ['from after to', { from: '2024-01-20', to: '2024-01-10' }],
        ['from equal to to (an empty window)', { from: '2024-01-10', to: '2024-01-10' }],
        ['compare other than previous', { from: '2024-01-10', to: '2024-01-20', compare: 'next' }],
        ['compare without both ends', { from: '2024-01-10', compare: 'previous' }],
        ['compare with no window', { compare: 'previous' }],
    ])('refuses %s', (_name, q) => {
        expect(windowQuerySchema.safeParse(q).success).toBe(false);
    });
    it('accepts compare=previous with both ends', () => {
        expect(windowQuerySchema.parse({ from: '2024-01-10', to: '2024-01-20', compare: 'previous' }).compare).toBe('previous');
    });
});

describe('inWindow: inclusive start, exclusive end', () => {
    it.each([
        ['A', false], ['B', true], ['C', true], ['D', true], ['E', false], ['F', false],
    ])('order %s', (id, expected) => {
        const o = ORDERS.find(x => x.orderId === id)!;
        expect(inWindow(o.createdAt, W)).toBe(expected);
    });
    it('an open window takes everything', () => {
        expect(ORDERS.every(o => inWindow(o.createdAt, { from: null, to: null }))).toBe(true);
    });
    it('an open end and an open start', () => {
        expect(inWindow(T('2030-01-01'), { from: W.from, to: null })).toBe(true);
        expect(inWindow(T('2000-01-01'), { from: null, to: W.to })).toBe(true);
        expect(inWindow(T('2000-01-01'), { from: W.from, to: null })).toBe(false);
    });
});

describe('parseWindow and previousOf', () => {
    it('a date is that day at 00:00:00 UTC', () => {
        const w = parseWindow({ from: '2024-01-10', to: '2024-01-20' });
        expect(w.from?.toISOString()).toBe('2024-01-10T00:00:00.000Z');
        expect(w.to?.toISOString()).toBe('2024-01-20T00:00:00.000Z');
    });
    it('absent ends are null', () => {
        expect(parseWindow({})).toEqual({ from: null, to: null });
    });
    it('the previous window has the same length and ends where this one starts', () => {
        // 01-20 minus 01-10 = 10 days = 864,000,000 ms; the start 01-10 minus 10 days = 2023-12-31
        const p = previousOf({ from: W.from, to: W.to });
        expect(p.from.toISOString()).toBe('2023-12-31T00:00:00.000Z');
        expect(p.to.toISOString()).toBe('2024-01-10T00:00:00.000Z');
    });
    it('January 2024 (31 days): the previous window starts 2023-12-01', () => {
        const p = previousOf({ from: T('2024-01-01'), to: T('2024-02-01') });
        expect(p.from.toISOString()).toBe('2023-12-01T00:00:00.000Z');
    });
    it('echo carries the instants and the length in days', () => {
        expect(windowEcho(W)).toEqual({ from: '2024-01-10T00:00:00.000Z', to: '2024-01-20T00:00:00.000Z', days: 10 });
        expect(windowEcho({ from: null, to: null })).toBeNull();
        // a half-open window has no length
        expect(windowEcho({ from: W.from, to: null })).toEqual({ from: '2024-01-10T00:00:00.000Z', to: null, days: null });
    });
});

describe('selectWindow: the orders, fills and measurements of a window', () => {
    const fill = (tradeId: string, orderId: string | null, at: string) =>
        ({ exchange: 'binance', symbol: 'BTCUSDT', tradeId, orderId, executedAt: T(at) });
    const meas = (orderId: string) => ({ exchange: 'binance', symbol: 'BTCUSDT', orderId });
    // The fills of D run past the window's end (placed 01-19 23:59:59.999, filled 01-20 00:00:02): they follow their order.
    // fill u has no stored order: it belongs by its own time (01-12 inside; v 01-21 outside).
    const FILLS = [
        fill('b1', 'B', '2024-01-10T00:00:01Z'), fill('c1', 'C', '2024-01-15T12:00:01Z'), fill('c2', 'C', '2024-01-15T12:00:02Z'),
        fill('d1', 'D', '2024-01-20T00:00:02Z'), fill('a1', 'A', '2024-01-10T00:00:00Z'), fill('e1', 'E', '2024-01-20T00:00:03Z'),
        fill('u', null, '2024-01-12T00:00:00Z'), fill('v', null, '2024-01-21T00:00:00Z'),
    ];
    const MEAS = ['A', 'B', 'C', 'D', 'E', 'F'].map(meas);
    it('keeps orders B, C, D; their fills (b1, c1, c2, d1) and the unrecorded fill u; measurements B, C, D', () => {
        const s = selectWindow(ORDERS, FILLS, MEAS, W);
        expect(s.orders.map(o => o.orderId)).toEqual(['B', 'C', 'D']);
        expect(s.fills.map(f => f.tradeId).sort()).toEqual(['b1', 'c1', 'c2', 'd1', 'u']);
        expect(s.measurements.map(m => m.orderId)).toEqual(['B', 'C', 'D']);
    });
    it('an open window returns everything', () => {
        const s = selectWindow(ORDERS, FILLS, MEAS, { from: null, to: null });
        expect(s.orders).toHaveLength(6);
        expect(s.fills).toHaveLength(8);
        expect(s.measurements).toHaveLength(6);
    });
    it('an empty window (no order placed in it) returns nothing', () => {
        const s = selectWindow(ORDERS, FILLS, MEAS, { from: T('2024-02-01'), to: T('2024-02-08') });
        expect(s.orders).toEqual([]);
        expect(s.fills).toEqual([]);
        expect(s.measurements).toEqual([]);
    });
});

describe('previousStatus: when the previous window can be shown', () => {
    const many = (n: number, at: string) => Array.from({ length: n }, (_, i) => ord(`P${i}`, at));
    it('the minimum is 20 orders (the floor the ranking and the measured grade use)', () => {
        expect(MIN_WINDOW_ORDERS).toBe(20);
    });
    it('available at exactly the minimum: 20 orders in [2023-12-31, 2024-01-10)', () => {
        // 20 on 01-05 and the fixture without A (A is before the start too: with it the count is 21)
        const s = previousStatus([...many(20, '2024-01-05T00:00:00Z'), ...ORDERS.filter(o => o.orderId !== 'A')], W);
        expect(s).toEqual({ available: true, orders: 20 });
        expect(previousStatus([...many(20, '2024-01-05T00:00:00Z'), ...ORDERS], W)).toEqual({ available: true, orders: 21 });
    });
    it('19 orders is one short: insufficient data, with both numbers', () => {
        // 19 orders on 01-05 and the fixture without A (A is also before the start and would make 20)
        const s = previousStatus([...many(19, '2024-01-05T00:00:00Z'), ...ORDERS.filter(o => o.orderId !== 'A')], W);
        expect(s).toEqual({ available: false, reason: 'too_few_orders', orders: 19, minimum: 20, firstOrderAt: '2024-01-05T00:00:00.000Z' });
    });
    it('19 orders on 01-05 plus A (01-09 23:59:59.999) make 20: available', () => {
        const s = previousStatus([...many(19, '2024-01-05T00:00:00Z'), ...ORDERS], W);
        expect(s).toEqual({ available: true, orders: 20 });
    });
    it('the fixture itself holds 1 order before the start (A): too few, and names the first order', () => {
        const s = previousStatus(ORDERS, W);
        expect(s).toEqual({ available: false, reason: 'too_few_orders', orders: 1, minimum: 20, firstOrderAt: '2024-01-09T23:59:59.999Z' });
    });
    it('a previous window before the first order: no orders before the start', () => {
        // first order B is at the start of W: nothing exists before it
        const s = previousStatus(ORDERS.filter(o => ['B', 'C', 'D'].includes(o.orderId)), W);
        expect(s).toEqual({ available: false, reason: 'no_orders_before', orders: 0, minimum: 20, firstOrderAt: '2024-01-10T00:00:00.000Z' });
    });
    it('an account with no orders at all', () => {
        expect(previousStatus([], W)).toEqual({ available: false, reason: 'no_orders_before', orders: 0, minimum: 20, firstOrderAt: null });
    });
});

// The months an account has orders in (UTC calendar months, by placement time), for the period picker. Hand values:
//   2023-12-31 23:59:59.999 -> December 2023 (1 ms before January)
//   2024-01-01 00:00:00.000 and 2024-01-31 12:00 -> January 2024 (2 orders)
//   2024-02-29 23:00 -> February 2024 (a leap year: the month ends at 2024-03-01)
// December's end is 2024-01-01 (not 2023-13-01). An unreadable date is left out, never counted.
describe('monthsWithOrders', () => {
    it('groups by UTC month, oldest first, with the month start and the next month start', () => {
        const at = (s: string) => ({ createdAt: T(s) });
        const months = monthsWithOrders([
            at('2024-02-29T23:00:00Z'), at('2024-01-31T12:00:00Z'), at('2023-12-31T23:59:59.999Z'), at('2024-01-01T00:00:00.000Z'),
            { createdAt: 'not a date' },
        ]);
        expect(months).toEqual([
            { month: '2023-12', from: '2023-12-01', to: '2024-01-01', orders: 1 },
            { month: '2024-01', from: '2024-01-01', to: '2024-02-01', orders: 2 },
            { month: '2024-02', from: '2024-02-01', to: '2024-03-01', orders: 1 },
        ]);
    });
    it('no orders, no months', () => {
        expect(monthsWithOrders([])).toEqual([]);
    });
});
