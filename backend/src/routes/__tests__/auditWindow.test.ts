import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { createApp } from '../../app';
import { Trade } from '../../models/Trade';
import { Order } from '../../models/Order';
import { OrderMeasurement } from '../../models/OrderMeasurement';
import { loadEnv } from '../../config/env';
import { deleteAccountAggregates, rebuildAccount } from '../../services/orderAggregates/store';

// Server windowing (orders of 2026-12-03, step 1): GET /audit/orders-summary, /orders-ledger, /trades and /v2 accept
// from (inclusive) and to (exclusive), UTC. Window W = [2024-01-10, 2024-01-20) (10 days); previous window = [2023-12-31, 2024-01-10).
//
// Account fixture (BTCUSDT, one fill per order, fill notional = the order's intended notional, fill 1 s after placement
// except D, whose fill is after the window's end):
//   P0..P19  20 orders placed 2024-01-05   shortfall: execution 2 bps, fees 1 bp, total 3 bps, notional 100
//   A        placed 2024-01-09T23:59:59.999 (1 ms before W)    same shortfall as P (3 bps of 100)
//   B        placed 2024-01-10T00:00:00.000 (exactly W's start)  execution 3, fees 2, total 5 bps, notional 200
//   C        placed 2024-01-15T12:00:00                          execution 9, fees 1, total 10 bps, notional 100
//   D        placed 2024-01-19T23:59:59.999 (1 ms before W's end) execution -4, fees 0, total -4 bps, notional 100;
//            its fill is at 2024-01-20T00:00:02 (after W's end): the fill follows its order
//   E        placed 2024-01-20T00:00:00.000 (exactly W's end)     total 20 bps, notional 100 (execution 20, fees 0)
//   F        placed 2024-01-25                                    total 1 bp, notional 100 (execution 1, fees 0)
// usd = bps x notional / 10,000:
//   P or A: total 3 x 100 / 1e4 = 0.03, fees 0.01, execution 0.02          -> 21 orders: total 0.63, fees 0.21, execution 0.42
//   B: total 5 x 200 / 1e4 = 0.10, fees 2 x 200 / 1e4 = 0.04, execution 3 x 200 / 1e4 = 0.06
//   C: total 0.10, fees 0.01, execution 0.09
//   D: total -4 x 100 / 1e4 = -0.04, fees 0, execution -0.04
//   W (B + C + D): total 0.16, fees 0.05, execution 0.11; 3 orders, 3 fills (D's follows it)
//   E: 0.20, F: 0.01 -> the whole history: 0.63 + 0.16 + 0.20 + 0.01 = 1.00, 26 orders, 26 fills
const ACC = 'demo-moderate';
loadEnv();
const app = createApp();
const T = (s: string) => new Date(s);
type Spec = { id: string; at: string; fillAt?: string; notional: number; sf: { executionBps: number; feesBps: number; totalBps: number } };
const specs: Spec[] = [
    ...Array.from({ length: 20 }, (_, i) => ({ id: `P${i}`, at: '2024-01-05T00:00:00.000Z', notional: 100, sf: { executionBps: 2, feesBps: 1, totalBps: 3 } })),
    { id: 'A', at: '2024-01-09T23:59:59.999Z', notional: 100, sf: { executionBps: 2, feesBps: 1, totalBps: 3 } },
    { id: 'B', at: '2024-01-10T00:00:00.000Z', notional: 200, sf: { executionBps: 3, feesBps: 2, totalBps: 5 } },
    { id: 'C', at: '2024-01-15T12:00:00.000Z', notional: 100, sf: { executionBps: 9, feesBps: 1, totalBps: 10 } },
    { id: 'D', at: '2024-01-19T23:59:59.999Z', fillAt: '2024-01-20T00:00:02.000Z', notional: 100, sf: { executionBps: -4, feesBps: 0, totalBps: -4 } },
    { id: 'E', at: '2024-01-20T00:00:00.000Z', notional: 100, sf: { executionBps: 20, feesBps: 0, totalBps: 20 } },
    { id: 'F', at: '2024-01-25T00:00:00.000Z', notional: 100, sf: { executionBps: 1, feesBps: 0, totalBps: 1 } },
];
const W = 'from=2024-01-10&to=2024-01-20';
const get = (path: string) => request(app).get(`/api/audit/${path}${path.includes('?') ? '&' : '?'}userId=${ACC}`);

// Phase A (2026-12-05): the same hand-valued cases run twice, once on the read-time computation (no aggregate build) and once with the
// account's order aggregates built; both must give the hand values.
describe.each([[false], [true]])('server windowing (aggregates built: %s)', (built) => {
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        for (const m of [Trade, Order, OrderMeasurement]) await (m as any).deleteMany({ accountId: ACC });
        await deleteAccountAggregates(ACC);
        await Order.collection.insertMany(specs.map(s => ({ accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: s.id, side: 'BUY', type: 'MARKET',
            origQty: 1, executedQty: 1, status: 'FILLED', restingMs: null, createdAt: T(s.at), updatedAt: T(s.at), dataSource: 'synthetic-demo' })) as any);
        await Trade.collection.insertMany(specs.map(s => ({ accountId: ACC, userId: ACC, dataSource: 'synthetic-demo', exchange: 'binance', symbol: 'BTCUSDT',
            tradeId: `t-${s.id}`, orderId: s.id, side: 'BUY', orderType: 'MARKET', isMaker: false, quantity: 1, executionPrice: s.notional, notional: s.notional,
            fee: 0.01, feeAsset: 'USDT', feeUsd: 0.01, executedAt: s.fillAt ? T(s.fillAt) : new Date(T(s.at).getTime() + 1000) })) as any);
        await OrderMeasurement.collection.insertMany(specs.map(s => ({ accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: s.id, version: '1.0.0', side: 1,
            arrivalMs: 1, shortfall: { ...s.sf, intendedNotional: s.notional }, unmeasuredReason: null, measuredAt: T('2024-03-01') })) as any);
        if (built) await rebuildAccount(ACC);
    });
    afterAll(async () => {
        for (const m of [Trade, Order, OrderMeasurement]) await (m as any).deleteMany({ accountId: ACC });
        await deleteAccountAggregates(ACC);
    });

    describe('orders-summary', () => {
        it('no window: the whole history, unchanged in meaning (window null, 26 orders, total 1.00)', async () => {
            const res = await get('orders-summary');
            expect(res.status).toBe(200);
            expect(res.body.window).toBeNull();
            expect(res.body.previous).toBeUndefined();
            expect(res.body.orders.total).toBe(26);
            expect(res.body.counts).toEqual({ orders: 26, withFills: 26, fills: 26, unrecorded: 0 });
            expect(res.body.shortfall.totals.total.usd).toBeCloseTo(1.0, 10);
        });

        it('a window sums only its orders: B, C, D (total 0.16, fees 0.05, execution 0.11)', async () => {
            const res = await get(`orders-summary?${W}`);
            expect(res.status).toBe(200);
            expect(res.body.window).toEqual({ from: '2024-01-10T00:00:00.000Z', to: '2024-01-20T00:00:00.000Z', days: 10 });
            expect(res.body.orders.total).toBe(3);
            expect(res.body.counts).toEqual({ orders: 3, withFills: 3, fills: 3, unrecorded: 0 });   // D's fill (after the end) follows D
            const t = res.body.shortfall.totals;
            expect(t.total.usd).toBeCloseTo(0.16, 10);
            expect(t.fees.usd).toBeCloseTo(0.05, 10);
            expect(t.execution.usd).toBeCloseTo(0.11, 10);
            expect(t.total.n).toBe(3);
            expect(res.body.strip.totalUsd).toBeCloseTo(0.16, 10);
            expect(res.body.byType.all.total.usd).toBeCloseTo(0.16, 10);
        });

        it('inclusive start and exclusive end to the millisecond', async () => {
            // [B's instant, D's instant): B and C; D is exactly at the end and out. total 0.10 + 0.10 = 0.20
            const a = await get('orders-summary?from=2024-01-10T00:00:00.000Z&to=2024-01-19T23:59:59.999Z');
            expect(a.body.orders.total).toBe(2);
            expect(a.body.shortfall.totals.total.usd).toBeCloseTo(0.2, 10);
            // one millisecond later D is in: 0.10 + 0.10 - 0.04 = 0.16
            const b = await get('orders-summary?from=2024-01-10T00:00:00.000Z&to=2024-01-20T00:00:00.000Z');
            expect(b.body.orders.total).toBe(3);
            // starting at 00:00:00.001 drops B (placed at .000): C and D = 0.10 - 0.04 = 0.06
            const c = await get('orders-summary?from=2024-01-10T00:00:00.001Z&to=2024-01-20T00:00:00.000Z');
            expect(c.body.orders.total).toBe(2);
            expect(c.body.shortfall.totals.total.usd).toBeCloseTo(0.06, 10);
        });

        it('open ends: from only (C, D, E, F placed on or after 01-15), to only', async () => {
            const from = await get('orders-summary?from=2024-01-15');
            // C 0.10, D -0.04, E 0.20, F 0.01 = 0.27
            expect(from.body.orders.total).toBe(4);
            expect(from.body.shortfall.totals.total.usd).toBeCloseTo(0.27, 10);
            expect(from.body.window).toEqual({ from: '2024-01-15T00:00:00.000Z', to: null, days: null });
            const to = await get('orders-summary?to=2024-01-10');
            // the 21 orders placed before the 10th: 0.63
            expect(to.body.orders.total).toBe(21);
            expect(to.body.shortfall.totals.total.usd).toBeCloseTo(0.63, 10);
        });

        it('an empty window says so (never zeros)', async () => {
            const res = await get('orders-summary?from=2024-03-01&to=2024-03-08');
            expect(res.status).toBe(200);
            expect(res.body.available).toBe(false);
            expect(res.body.reason).toBe('no_orders_in_window');
            expect(res.body.window.days).toBe(7);
            expect(res.body.shortfall).toBeUndefined();
        });

        it('compare=previous: the same figures for [2023-12-31, 2024-01-10): 21 orders, total 0.63, fees 0.21, execution 0.42', async () => {
            const res = await get(`orders-summary?${W}&compare=previous`);
            expect(res.status).toBe(200);
            expect(res.body.shortfall.totals.total.usd).toBeCloseTo(0.16, 10);   // the current figures are unchanged by compare
            const p = res.body.previous;
            expect(p.available).toBe(true);
            expect(p.window).toEqual({ from: '2023-12-31T00:00:00.000Z', to: '2024-01-10T00:00:00.000Z', days: 10 });
            expect(p.orders).toBe(21);
            expect(p.figures.orders.total).toBe(21);
            expect(p.figures.shortfall.totals.total.usd).toBeCloseTo(0.63, 10);
            expect(p.figures.shortfall.totals.fees.usd).toBeCloseTo(0.21, 10);
            expect(p.figures.shortfall.totals.execution.usd).toBeCloseTo(0.42, 10);
            expect(p.figures.counts.fills).toBe(21);
        });

        it('compare=previous with too few orders before: insufficient data with both numbers', async () => {
            // window [2024-01-20, 2024-01-30) holds E and F; its previous window is W with 3 orders (< 20)
            const res = await get('orders-summary?from=2024-01-20&to=2024-01-30&compare=previous');
            expect(res.body.orders.total).toBe(2);
            expect(res.body.previous).toEqual({
                window: { from: '2024-01-10T00:00:00.000Z', to: '2024-01-20T00:00:00.000Z', days: 10 },
                available: false, reason: 'too_few_orders', orders: 3, minimum: 20, firstOrderAt: '2024-01-05T00:00:00.000Z',
            });
        });

        it('compare=previous with a previous window before the first order: no orders before', async () => {
            // window [2023-12-31, 2024-01-10) holds the 21 orders; the 10 days before it hold none, and the account's first order is 01-05
            const res = await get('orders-summary?from=2023-12-31&to=2024-01-10&compare=previous');
            expect(res.body.orders.total).toBe(21);
            expect(res.body.previous).toEqual({
                window: { from: '2023-12-21T00:00:00.000Z', to: '2023-12-31T00:00:00.000Z', days: 10 },
                available: false, reason: 'no_orders_before', orders: 0, minimum: 20, firstOrderAt: '2024-01-05T00:00:00.000Z',
            });
        });

        it.each([
            ['an impossible date', 'from=2024-02-30&to=2024-03-01'],
            ['from after to', 'from=2024-01-20&to=2024-01-10'],
            ['compare without a window', 'compare=previous'],
            ['compare with one end', 'from=2024-01-10&compare=previous'],
            ['an offset', 'from=2024-01-10T00:00:00%2B02:00&to=2024-01-20'],
        ])('refuses %s with 400', async (_n, qs) => {
            const res = await get(`orders-summary?${qs}`);
            expect(res.status).toBe(400);
            expect(res.body.error).toBe('invalid_request');
        });
    });

    describe('orders-ledger', () => {
        it('a window lists its own orders with their cost: B 0.10, C 0.10, D -0.04; counts over the window', async () => {
            const res = await get(`orders-ledger?${W}`);
            expect(res.status).toBe(200);
            expect(res.body.window.days).toBe(10);
            expect(res.body.counts).toEqual({ orders: 3, withFills: 3, fills: 3, unrecorded: 0 });
            const byId = Object.fromEntries(res.body.orders.map((o: any) => [o.orderId, o.cost.usd]));
            expect(Object.keys(byId).sort()).toEqual(['B', 'C', 'D']);
            expect(byId.B).toBeCloseTo(0.1, 10);
            expect(byId.C).toBeCloseTo(0.1, 10);
            expect(byId.D).toBeCloseTo(-0.04, 10);
        });
        it('no window: all 26 orders', async () => {
            const res = await get('orders-ledger');
            expect(res.body.window).toBeNull();
            expect(res.body.orders).toHaveLength(26);
        });
        it('an empty window', async () => {
            const res = await get('orders-ledger?from=2024-03-01&to=2024-03-08');
            expect(res.body).toMatchObject({ available: false, reason: 'no_orders_in_window' });
        });
        it('compare=previous: the previous window\'s counts (21 orders, 21 fills)', async () => {
            const res = await get(`orders-ledger?${W}&compare=previous`);
            expect(res.body.previous).toMatchObject({ available: true, orders: 21, counts: { orders: 21, withFills: 21, fills: 21, unrecorded: 0 } });
            const none = await get('orders-ledger?from=2023-12-31&to=2024-01-10&compare=previous');
            expect(none.body.previous).toMatchObject({ available: false, reason: 'no_orders_before', orders: 0, minimum: 20 });
        });
        it('refuses a bad window', async () => {
            expect((await get('orders-ledger?from=nope')).status).toBe(400);
        });
    });

    describe('trades (fills)', () => {
        it('a window filters fills by their own execution time: A, B and C (A filled at 01-10 00:00:00.999, inside; D filled 2 s after the end)', async () => {
            // A was placed 1 ms before the window but its fill (1 s later) is inside it: the fills page and the orders views differ here on purpose
            const res = await get(`trades?${W}&limit=100`);
            expect(res.status).toBe(200);
            expect(res.body.total).toBe(3);
            expect(res.body.trades.map((t: any) => t.tradeId).sort()).toEqual(['t-A', 't-B', 't-C']);
            expect(res.body.window.days).toBe(10);
        });
        it('a window also serves the figures of ALL its fills (not only the page): 3 fills in 3 orders, notional 100 + 200 + 100 = 400, maker share 0', async () => {
            const res = await get(`trades?${W}&limit=1`);          // one row on the page, three fills in the window
            expect(res.body.trades).toHaveLength(1);
            expect(res.body.windowFigures).toEqual({ fills: 3, orders: 3, notionalUsd: 400, makerRatio: 0 });
        });
        it('an empty window: no fills, notional and maker share null (never zero)', async () => {
            const res = await get('trades?from=2024-03-01&to=2024-03-08');
            expect(res.body.windowFigures).toEqual({ fills: 0, orders: 0, notionalUsd: null, makerRatio: null });
        });
        it('no window: 26 fills, window null, no window figures', async () => {
            expect((await get('trades?limit=1')).body.windowFigures).toBeUndefined();
        });
        it('no window: 26 fills, window null', async () => {
            const res = await get('trades?limit=100');
            expect(res.body.total).toBe(26);
            expect(res.body.window).toBeNull();
        });
        it('inclusive start and exclusive end by execution time (B filled at 00:00:01)', async () => {
            expect((await get('trades?from=2024-01-10T00:00:01.000Z&to=2024-01-10T00:00:01.001Z')).body.total).toBe(1);
            expect((await get('trades?from=2024-01-10T00:00:01.001Z&to=2024-01-10T00:00:02.000Z')).body.total).toBe(0);
        });
        it('refuses a bad window', async () => {
            expect((await get('trades?from=2024-01-20&to=2024-01-10')).status).toBe(400);
        });
    });

    // cost-by-day: the same fixture. Day figures (usd = bps x notional / 1e4): 01-05 holds the 20 P orders: total 20 x 0.03 = 0.60,
    // fees 20 x 0.01 = 0.20, execution 0.40; 01-09 holds A (0.03, 0.01, 0.02); 01-10 holds B (0.10, 0.04, 0.06); 01-15 holds C
    // (0.10, 0.01, 0.09); 01-19 holds D (-0.04, 0, -0.04); 01-20 holds E (0.20, 0, 0.20); 01-25 holds F (0.01, 0, 0.01).
    describe('cost-by-day', () => {
        const dayOf = (days: any[], d: string) => days.find((x: any) => x.day === d);
        it('no window: only the days that hold orders, 7 of them, no index', async () => {
            const res = await get('cost-by-day');
            expect(res.status).toBe(200);
            expect(res.body.window).toBeNull();
            expect(res.body.days.map((d: any) => d.day)).toEqual(['2024-01-05', '2024-01-09', '2024-01-10', '2024-01-15', '2024-01-19', '2024-01-20', '2024-01-25']);
            const d5 = dayOf(res.body.days, '2024-01-05');
            expect(d5).toMatchObject({ orders: 20, index: null, unfilledUsd: 0 });
            expect(d5.totalUsd).toBeCloseTo(0.6, 10); expect(d5.feesUsd).toBeCloseTo(0.2, 10); expect(d5.executionUsd).toBeCloseTo(0.4, 10);
        });
        it('a window lists each of its 10 days with its index; an empty day is null; the figures are the server\'s sums', async () => {
            const res = await get(`cost-by-day?${W}`);
            expect(res.body.window.days).toBe(10);
            expect(res.body.days).toHaveLength(10);
            const b = res.body.days[0], empty = res.body.days[1], c = res.body.days[5], d = res.body.days[9];
            expect(b).toMatchObject({ day: '2024-01-10', index: 0, orders: 1 });
            expect(b.totalUsd).toBeCloseTo(0.10, 10); expect(b.feesUsd).toBeCloseTo(0.04, 10); expect(b.executionUsd).toBeCloseTo(0.06, 10);
            expect(empty).toEqual({ day: '2024-01-11', index: 1, orders: 0, totalUsd: null, feesUsd: null, unfilledUsd: null, executionUsd: null });
            expect(c).toMatchObject({ day: '2024-01-15', index: 5, orders: 1 });
            expect(c.totalUsd).toBeCloseTo(0.10, 10); expect(c.executionUsd).toBeCloseTo(0.09, 10);
            expect(d).toMatchObject({ day: '2024-01-19', index: 9, orders: 1 });
            expect(d.totalUsd).toBeCloseTo(-0.04, 10); expect(d.executionUsd).toBeCloseTo(-0.04, 10);
            // the days add up to what orders-summary says for the same window: 0.10 + 0.10 - 0.04 = 0.16
            const sum = res.body.days.reduce((s: number, x: any) => s + (x.totalUsd ?? 0), 0);
            expect(sum).toBeCloseTo(0.16, 10);
        });
        // the y axis of the chart, from the server (dayAxis.ts): day totals 0.10, 0.10, -0.04 in this window: span 0.14, raw 0.14/3 = 0.0467,
        // mag 0.01, step 0.05 (5 x 0.01 >= raw); from floor(-0.04/0.05) = -1 to ceil(0.10/0.05) = 2: -0.05, 0, 0.05, 0.10
        it('a window with days carries the axis of its chart: nice ticks with their dollar text, none without days', async () => {
            const res = await get(`cost-by-day?${W}`);
            expect(res.body.axis).toEqual({
                min: -0.05, max: 0.1, step: 0.05,
                ticks: [{ usd: -0.05, text: '−$0.05' }, { usd: 0, text: '$0.00' }, { usd: 0.05, text: '$0.05' }, { usd: 0.1, text: '$0.10' }],
            });
            expect((await get('cost-by-day?from=2024-03-01&to=2024-03-08')).body.axis).toBeUndefined();
        });
        it('compare=previous: the 10 days before, day by day (01-05 is index 5: 20 orders, 0.60; 01-09 is index 9: 0.03)', async () => {
            const res = await get(`cost-by-day?${W}&compare=previous`);
            const p = res.body.previous;
            expect(p.available).toBe(true);
            expect(p.window).toEqual({ from: '2023-12-31T00:00:00.000Z', to: '2024-01-10T00:00:00.000Z', days: 10 });
            expect(p.days).toHaveLength(10);
            expect(p.days[5]).toMatchObject({ day: '2024-01-05', index: 5, orders: 20 });
            expect(p.days[5].totalUsd).toBeCloseTo(0.6, 10); expect(p.days[5].feesUsd).toBeCloseTo(0.2, 10);
            expect(p.days[9]).toMatchObject({ day: '2024-01-09', index: 9, orders: 1 });
            expect(p.days[9].totalUsd).toBeCloseTo(0.03, 10);
            expect(p.days[0]).toMatchObject({ day: '2023-12-31', index: 0, orders: 0, totalUsd: null });
        });
        it('compare=previous with too few orders before: the reason, no days', async () => {
            const res = await get('cost-by-day?from=2024-01-20&to=2024-01-30&compare=previous');
            expect(res.body.previous).toEqual({
                window: { from: '2024-01-10T00:00:00.000Z', to: '2024-01-20T00:00:00.000Z', days: 10 },
                available: false, reason: 'too_few_orders', orders: 3, minimum: 20, firstOrderAt: '2024-01-05T00:00:00.000Z',
            });
        });
        it('an empty window says so', async () => {
            const res = await get('cost-by-day?from=2024-03-01&to=2024-03-08');
            expect(res.body).toMatchObject({ available: false, reason: 'no_orders_in_window' });
        });
        it.each(['from=2024-02-30&to=2024-03-01', 'compare=previous', 'from=2024-01-20&to=2024-01-10'])('refuses %s with 400', async (qs) => {
            expect((await get(`cost-by-day?${qs}`)).status).toBe(400);
        });
    });

    describe('order-months (the period picker\'s list)', () => {
        it('lists each UTC month that holds orders, with the order count: January 2024, 26 orders', async () => {
            const res = await get('order-months');
            expect(res.status).toBe(200);
            expect(res.body).toEqual({ months: [{ month: '2024-01', from: '2024-01-01', to: '2024-02-01', orders: 26 }] });
        });
        it('the month range, used as a window, selects exactly its orders', async () => {
            const m = (await get('order-months')).body.months[0];
            const res = await get(`orders-summary?from=${m.from}&to=${m.to}`);
            expect(res.body.orders.total).toBe(m.orders);
        });
    });

    describe('v2 figures', () => {
        it('the grade is not recomputed per window: the same result, labelled whole history, with the window and its order count', async () => {
            const whole = await get('v2');
            expect(whole.status).toBe(200);
            const win = await get(`v2?${W}`);
            expect(win.status).toBe(200);
            expect(win.body.result).toEqual(whole.body.result);
            expect(win.body.integrityHash).toBe(whole.body.integrityHash);
            expect(win.body.gradeScope).toBe('whole-history');
            expect(win.body.window).toEqual({ from: '2024-01-10T00:00:00.000Z', to: '2024-01-20T00:00:00.000Z', days: 10 });
            expect(win.body.ordersInWindow).toBe(3);
            expect(whole.body.window).toBeNull();
            expect(whole.body.gradeScope).toBe('whole-history');
        });
        it('refuses a bad window', async () => {
            expect((await get('v2?from=2024-02-30')).status).toBe(400);
        });
    });
});
