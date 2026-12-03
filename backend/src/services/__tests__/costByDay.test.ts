import { describe, it, expect } from 'vitest';
import { costByDay } from '../costByDay';

// Cost per UTC day (orders of 2026-12-03, step 3). An order belongs to the UTC day it was placed. Per day: its orders, and the
// same three parts the Costs strip uses, summed on the server: fees; unfilled = the modelled cost of orders that never filled;
// execution = total - fees - unfilled (orderSummary.costStrip). usd = bps x intended notional / 10,000.
// Hand fixture (notional 100 each):
//   O1 01-15 23:59:59.999  filled      total 10 bps, fees 2 bps   -> total 0.10, fees 0.02
//   O2 01-16 00:00:00.000  filled      total 20 bps, fees 1 bp    -> total 0.20, fees 0.01
//   O3 01-16 12:00         CANCELED, nothing executed: total 7 bps, fees 0 -> total 0.07, fees 0, unfilled 0.07
//   O4 01-16 13:00         filled, not measured (no measurement) -> counts as an order, adds no cost
// Day 01-15: orders 1, total 0.10, fees 0.02, unfilled 0 (no unfilled order), execution 0.10 - 0.02 - 0 = 0.08
// Day 01-16: orders 3, total 0.20 + 0.07 = 0.27, fees 0.01, unfilled 0.07, execution 0.27 - 0.01 - 0.07 = 0.19
// Day 01-17: no order: orders 0 and every figure null (nothing was measured: never zero)
const D = (s: string) => new Date(s);
const order = (orderId: string, createdAt: string, status = 'FILLED', executedQty = 1) =>
    ({ exchange: 'binance', symbol: 'BTCUSDT', orderId, type: 'MARKET', origQty: 1, executedQty, status, createdAt: D(createdAt) });
const meas = (orderId: string, totalBps: number, feesBps: number) =>
    ({ exchange: 'binance', symbol: 'BTCUSDT', orderId, unmeasuredReason: null, shortfall: { totalBps, feesBps, intendedNotional: 100 } });
const ORDERS = [
    order('O1', '2024-01-15T23:59:59.999Z'), order('O2', '2024-01-16T00:00:00.000Z'),
    order('O3', '2024-01-16T12:00:00.000Z', 'CANCELED', 0), order('O4', '2024-01-16T13:00:00.000Z'),
];
const MEAS = [meas('O1', 10, 2), meas('O2', 20, 1), meas('O3', 7, 0)];

describe('costByDay', () => {
    it('a closed window lists every UTC day in it, in order, with its index; an empty day is null, not zero', () => {
        const days = costByDay(ORDERS as any, MEAS as any, { from: D('2024-01-15'), to: D('2024-01-18') });
        expect(days.map(d => [d.day, d.index, d.orders])).toEqual([['2024-01-15', 0, 1], ['2024-01-16', 1, 3], ['2024-01-17', 2, 0]]);
        const [a, b, c] = days;
        expect(a.totalUsd).toBeCloseTo(0.10, 12); expect(a.feesUsd).toBeCloseTo(0.02, 12);
        expect(a.unfilledUsd).toBe(0); expect(a.executionUsd).toBeCloseTo(0.08, 12);
        expect(b.totalUsd).toBeCloseTo(0.27, 12); expect(b.feesUsd).toBeCloseTo(0.01, 12);
        expect(b.unfilledUsd).toBeCloseTo(0.07, 12); expect(b.executionUsd).toBeCloseTo(0.19, 12);
        expect(c).toEqual({ day: '2024-01-17', index: 2, orders: 0, totalUsd: null, feesUsd: null, unfilledUsd: null, executionUsd: null });
    });
    // A window that does not start at midnight: [01-01 12:00, 01-03 06:00) touches three UTC days (01-01 from 12:00, all of 01-02,
    // 01-03 until 06:00), though it is 42 hours long: ceil(42 / 24) = 2 would drop 01-03, whose 03:00 order is inside the window.
    it('a window that starts and ends inside a day lists every UTC day it touches (review of server features 1)', () => {
        const orders = [order('A', '2024-01-01T13:00:00.000Z'), order('B', '2024-01-03T03:00:00.000Z')];
        const days = costByDay(orders as any, [meas('A', 10, 0), meas('B', 20, 0)] as any, { from: D('2024-01-01T12:00:00Z'), to: D('2024-01-03T06:00:00Z') });
        expect(days.map(d => [d.day, d.index, d.orders])).toEqual([['2024-01-01', 0, 1], ['2024-01-02', 1, 0], ['2024-01-03', 2, 1]]);
    });
    it('the three parts add up to the day\'s total (0.01 + 0.07 + 0.19 = 0.27)', () => {
        const b = costByDay(ORDERS as any, MEAS as any, { from: D('2024-01-16'), to: D('2024-01-17') })[0];
        expect(b.feesUsd! + b.unfilledUsd! + b.executionUsd!).toBeCloseTo(b.totalUsd!, 12);
    });
    it('the day is the UTC day: 23:59:59.999 is still the 15th, 00:00:00.000 is the 16th', () => {
        const days = costByDay(ORDERS as any, MEAS as any, null);
        expect(days.map(d => d.day)).toEqual(['2024-01-15', '2024-01-16']);
        expect(days.map(d => d.orders)).toEqual([1, 3]);
    });
    it('no window: only the days that hold orders, no index', () => {
        const days = costByDay(ORDERS as any, MEAS as any, null);
        expect(days[0].index).toBeNull();
    });
    it('a day whose orders were not measured has its order count and null figures', () => {
        const days = costByDay([order('X', '2024-01-20T10:00:00Z')] as any, [], null);
        expect(days).toEqual([{ day: '2024-01-20', index: null, orders: 1, totalUsd: null, feesUsd: null, unfilledUsd: null, executionUsd: null }]);
    });
    it('an unfilled order that was never measured leaves the unfilled part null (not 0) and the day\'s execution as the strip reads it', () => {
        const days = costByDay([order('U', '2024-01-20T10:00:00Z', 'CANCELED', 0), order('V', '2024-01-20T11:00:00Z')] as any, [meas('V', 10, 2)] as any, null);
        expect(days[0].unfilledUsd).toBeNull();
        expect(days[0].totalUsd).toBeCloseTo(0.10, 12);
        expect(days[0].executionUsd).toBeCloseTo(0.08, 12);   // total - fees - 0 (the strip counts an unmeasured missed part as 0)
    });
    it('a window longer than 400 days lists only the days that hold orders', () => {
        const days = costByDay(ORDERS as any, MEAS as any, { from: D('2023-01-01'), to: D('2024-03-01') });
        expect(days.map(d => d.day)).toEqual(['2024-01-15', '2024-01-16']);
    });
});
