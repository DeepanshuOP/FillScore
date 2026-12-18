import { describe, it, expect } from 'vitest';
import { monthCostByDay } from '../monthCostByDay';

// Design v7, Act 6: the month's cost by day for the demo account, produced by the product's own costByDay (not re-implemented).
// Orders and measurements arrive as parsed JSON, so createdAt is a string.
// Hand fixture (window 2024-01-01 to 2024-01-04, three UTC days):
//   X1 2024-01-02 10:00 filled, intended notional $200, total 12 bps, fees 10 bps
//     total = 12 x 200 / 10,000 = 0.24; fees = 10 x 200 / 10,000 = 0.20; unfilled 0 (no unfilled order); execution = 0.24 - 0.20 - 0 = 0.04
//   X2 2024-01-02 15:00 filled, intended notional $100, total -3 bps, fees 10 bps
//     total = -3 x 100 / 10,000 = -0.03; fees = 10 x 100 / 10,000 = 0.10
//   Day 01-02: orders 2, total 0.24 - 0.03 = 0.21, fees 0.20 + 0.10 = 0.30, execution 0.21 - 0.30 - 0 = -0.09
//   Days 01-01 and 01-03 hold no order: every figure null, never zero.
const order = (orderId: string, createdAt: string) =>
    ({ exchange: 'binance', symbol: 'BTCUSDT', orderId, type: 'MARKET', origQty: 1, executedQty: 1, status: 'FILLED', createdAt });
const meas = (orderId: string, totalBps: number, feesBps: number, intendedNotional: number) =>
    ({ exchange: 'binance', symbol: 'BTCUSDT', orderId, unmeasuredReason: null, shortfall: { totalBps, feesBps, intendedNotional } });

describe('monthCostByDay', () => {
    it('sums per UTC day with the product function and keeps empty days null', () => {
        const out = monthCostByDay(
            [order('X1', '2024-01-02T10:00:00.000Z'), order('X2', '2024-01-02T15:00:00.000Z')],
            [meas('X1', 12, 10, 200), meas('X2', -3, 10, 100)],
            '2024-01-01T00:00:00.000Z', '2024-01-04T00:00:00.000Z');
        expect(out.window).toEqual({ from: '2024-01-01T00:00:00.000Z', to: '2024-01-04T00:00:00.000Z' });
        expect(out.days.map(d => [d.day, d.orders])).toEqual([['2024-01-01', 0], ['2024-01-02', 2], ['2024-01-03', 0]]);
        const d = out.days[1];
        expect(d.totalUsd).toBeCloseTo(0.21, 12);
        expect(d.feesUsd).toBeCloseTo(0.30, 12);
        expect(d.unfilledUsd).toBe(0);
        expect(d.executionUsd).toBeCloseTo(-0.09, 12);
        expect(out.days[0].totalUsd).toBeNull();
        expect(out.days[2].totalUsd).toBeNull();
    });
    it('refuses a window whose end is not after its start', () => {
        expect(() => monthCostByDay([], [], '2024-01-04T00:00:00.000Z', '2024-01-04T00:00:00.000Z')).toThrow(/window/);
    });
});
