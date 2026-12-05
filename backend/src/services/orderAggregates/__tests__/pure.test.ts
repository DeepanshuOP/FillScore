import { describe, it, expect } from 'vitest';
import { contribute, emptyBucket } from '../contribution';
import { mergeBuckets } from '../merge';
import { summaryOf, dayFiguresOf } from '../finalize';
import { summaryFigures } from '../../orderSummary';
import { costByDay } from '../../costByDay';

// Hand-computed fixture: five orders placed on 2024-06-10, one fill set, one orphan set.
//   O1 MARKET  FILLED     total 3.0 bps, fees 1.0, execution 2, notional 1,000   -> total usd 3*1000/1e4 = 0.3, fees usd 0.1
//   O2 LIMIT   FILLED     total -0.5,    fees 0.5, execution -1, notional 2,000   -> total usd -0.5*2000/1e4 = -0.1, fees usd 0.1, resting 1000 ms
//   O3 LIMIT   CANCELED   executed 0, total 4.0 (opportunity 4), fees 0, notional 500 -> total usd 4*500/1e4 = 0.2 (an unfilled order, measured)
//   O4 MARKET  CANCELED   executed 0, no measurement (unfilled, not measured)
//   O5 STOP    NEW        open; its measurement says unmeasured
// Counts: total 5, filled 2, unfilled 2 (O3, O4), partial 0, open 1.
// All terms, total: usd 0.3 - 0.1 + 0.2 = 0.4 over notional 3,500 -> 0.4/3500*1e4 = 1.142857... bps, n 3. Fees: 0.1 + 0.1 + 0 = 0.2 -> 0.5714285... bps.
// Median total bps of [3, -0.5, 4] = 3; median execution of [2, -1, 0] = 0.
// By type: market (O1) total usd 0.3, 3 bps, n 1; limit (O2, O3) total usd 0.1 over notional 2,500 -> 0.4 bps, n 2; other: nothing measured -> null.
// Unfilled cost: 2 unfilled, 1 measured, usd 0.2; unfilled median opportunity 4.
// Ledger: fills F1, F1b (O1), F2 (O2) = 3 stored; orphans U1, U2 (same orderId "U1": one group) and U3 (no order id, trade t9) = 3. fills 6, withFills 2, unrecorded 2.
const D = '2024-06-10T10:00:00Z';
const ord = (orderId: string, type: string, status: string, executedQty: number, extra: Record<string, unknown> = {}) =>
    ({ exchange: 'binance', symbol: 'BTCUSDT', orderId, type, status, origQty: 1, executedQty, createdAt: new Date(D), restingMs: null, ...extra });
const orders = [ord('O1', 'MARKET', 'FILLED', 1), ord('O2', 'LIMIT', 'FILLED', 1, { restingMs: 1000 }), ord('O3', 'LIMIT', 'CANCELED', 0),
    ord('O4', 'MARKET', 'CANCELED', 0), ord('O5', 'STOP_LOSS', 'NEW', 0)];
const m = (orderId: string, shortfall: Record<string, number> | null, unmeasuredReason: string | null = null) =>
    ({ exchange: 'binance', symbol: 'BTCUSDT', orderId, shortfall, unmeasuredReason });
const measurements = [
    m('O1', { executionBps: 2, spreadBps: 1, impactTimingBps: 1, opportunityBps: 0, feesBps: 1, totalBps: 3, intendedNotional: 1000 }),
    m('O2', { executionBps: -1, spreadBps: 0, impactTimingBps: -1, opportunityBps: 0, feesBps: 0.5, totalBps: -0.5, intendedNotional: 2000 }),
    m('O3', { executionBps: 0, spreadBps: 0, impactTimingBps: 0, opportunityBps: 4, feesBps: 0, totalBps: 4, intendedNotional: 500 }),
    m('O5', null, 'no_fills'),
];
const fill = (tradeId: string, orderId: string | null, extra: Record<string, unknown> = {}) =>
    ({ exchange: 'binance', symbol: 'BTCUSDT', tradeId, orderId, quantity: 1, executedAt: new Date(D), ...extra });
const fills = [fill('F1', 'O1'), fill('F1b', 'O1'), fill('F2', 'O2')];
const orphanFills = [fill('U1', 'U1'), fill('U2', 'U1'), fill('t9', null)];

describe('a bucket of one day equals the figures the routes computed on read', () => {
    const b = contribute({ orders: orders as any, fills: fills as any, measurements: measurements as any, orphanFills: orphanFills as any });

    it('the hand values', () => {
        const s: any = summaryOf(b);
        expect(s.orders).toEqual({ total: 5, filled: 2, partial: 0, unfilled: 2, open: 1 });
        expect(s.restingMs).toEqual({ n: 1, medianMs: 1000, p90Ms: 1000 });
        expect(s.shortfall.n).toBe(3);
        expect(s.shortfall.unmeasured).toBe(1);
        expect(s.shortfall.medianBps.total).toBe(3);
        expect(s.shortfall.medianBps.execution).toBe(0);
        expect(s.shortfall.totals.total.usd).toBeCloseTo(0.4, 12);
        expect(s.shortfall.totals.total.bps).toBeCloseTo(1.142857142857143, 9);
        expect(s.shortfall.totals.fees.usd).toBeCloseTo(0.2, 12);
        expect(s.byType.market.total.usd).toBeCloseTo(0.3, 12);
        expect(s.byType.limit.total.bps).toBeCloseTo(0.4, 12);
        expect(s.byType.other).toBeNull();
        expect(s.unfilledCost).toEqual({ usd: expect.closeTo(0.2, 12), count: 2, measured: 1 });
        expect(s.unfilled).toEqual({ n: 1, medianOpportunityBps: 4 });
        expect(s.counts).toEqual({ orders: 5, withFills: 2, fills: 6, unrecorded: 2 });
    });

    it('equals summaryFigures over the same documents', () => {
        const legacy = summaryFigures(orders as any, [...fills, ...orphanFills] as any, measurements as any);
        expect(JSON.parse(JSON.stringify(summaryOf(b)))).toEqual(JSON.parse(JSON.stringify(legacy)));
    });

    it('merging two halves equals the whole (counts exact, dollars within float order)', () => {
        const a = contribute({ orders: orders.slice(0, 2) as any, fills: fills as any, measurements: measurements.slice(0, 2) as any, orphanFills: orphanFills.slice(0, 1) as any });
        const c = contribute({ orders: orders.slice(2) as any, fills: [], measurements: measurements.slice(2) as any, orphanFills: orphanFills.slice(1) as any });
        const merged: any = summaryOf(mergeBuckets([a, c]));
        const whole: any = summaryOf(b);
        expect(merged.counts).toEqual(whole.counts);   // the orphan group "U1" is in both halves: the union counts it once
        expect(merged.orders).toEqual(whole.orders);
        expect(merged.shortfall.medianBps).toEqual(whole.shortfall.medianBps);
        expect(merged.shortfall.totals.total.usd).toBeCloseTo(whole.shortfall.totals.total.usd, 12);
    });

    it('an empty bucket has no figures', () => {
        const s: any = summaryOf(emptyBucket());
        expect(s.orders.total).toBe(0);
        expect(s.shortfall).toBeNull();
        expect(s.restingMs).toBeNull();
        expect(s.strip).toBeNull();
    });

    it('a day row equals costByDay for that day', () => {
        const legacy = costByDay(orders as any, measurements as any, null);
        expect(legacy).toHaveLength(1);
        const row = { day: '2024-06-10', index: null, ...dayFiguresOf(b) };
        expect(JSON.parse(JSON.stringify(row))).toEqual(JSON.parse(JSON.stringify(legacy[0])));
        expect(row.orders).toBe(5);
        expect(row.unfilledUsd).toBeCloseTo(0.2, 12);
    });
});
