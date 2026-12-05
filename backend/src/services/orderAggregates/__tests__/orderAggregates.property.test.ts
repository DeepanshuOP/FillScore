import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { Order } from '../../../models/Order';
import { Trade } from '../../../models/Trade';
import { OrderMeasurement } from '../../../models/OrderMeasurement';
import { OrderAggregate, OrderAggregateDirty, OrderAggregateMeta } from '../../../models/OrderAggregate';
import { legacyCostByDay, legacyOrdersSummary, type WindowQuery } from '../../orderSummaryLegacy';
import { aggregateCostByDay, aggregateOrdersSummary } from '../read';
import { markDirty, rebuildAccount, refreshAccount } from '../store';
import { flushPending, queueOrder } from '../pending';

/**
 * Phase A, A2 (order of 2026-12-05). The answers of orders-summary and cost-by-day read from the aggregates must equal the answers the
 * read-time code gives (`orderSummaryLegacy.ts`, the old route bodies) over random accounts, windows and write histories.
 *
 * What "equal" means here (hand-stated, not tuned to pass): every count (orders, fills, unrecorded groups, n, index ...) is EXACTLY equal;
 * a dollar amount differs by less than 1e-6 dollars (the aggregate adds each day's partial sum, the old code adds one long sum, so the last
 * bits of a float can differ; a cent is 1e-2, so this is four orders below a cent); a basis-point figure differs by less than 1e-9 relative;
 * a median is a value of the data (both paths sort the same numbers and take the same quantile) and is held to that same 1e-9 relative
 * tolerance, except under the key `total`, which the exact-equality set also covers; a null is null on both sides.
 */
const STRICT = new Set(['orders', 'total', 'filled', 'partial', 'unfilled', 'open', 'withFills', 'fills', 'unrecorded', 'count', 'measured', 'n', 'unmeasured', 'index', 'minimum', 'days']);

function same(actual: unknown, expected: unknown, path: string) {
    if (expected === null || actual === null || typeof expected !== 'object') {
        if (typeof expected === 'number' && typeof actual === 'number') {
            const last = path.split('.').pop()!.replace(/\[\d+\]$/, '');
            if (STRICT.has(last)) {   // a count (and the key `total`, which is also the overall median): exactly equal; the other medians use the tolerance below
                expect(actual, path).toBe(expected);
            } else {
                const tol = /usd|Usd/.test(path) ? 1e-6 : 1e-9 * Math.max(1, Math.abs(expected));
                expect(Math.abs(actual - expected), `${path}: ${actual} vs ${expected}`).toBeLessThanOrEqual(tol);
            }
            return;
        }
        expect(actual, path).toEqual(expected);
        return;
    }
    if (Array.isArray(expected)) {
        expect(Array.isArray(actual), path).toBe(true);
        expect((actual as unknown[]).length, `${path}.length`).toBe(expected.length);
        expected.forEach((e, i) => same((actual as unknown[])[i], e, `${path}[${i}]`));
        return;
    }
    expect(Object.keys(actual as object).sort(), `${path} keys`).toEqual(Object.keys(expected).sort());
    for (const k of Object.keys(expected)) same((actual as Record<string, unknown>)[k], (expected as Record<string, unknown>)[k], `${path}.${k}`);
}
const j = (x: unknown) => JSON.parse(JSON.stringify(x));

function prng(seed: number) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const T0 = Date.parse('2024-06-01T00:00:00Z');
const DAY = 86_400_000;
const STATUSES = ['FILLED', 'FILLED', 'CANCELED', 'NEW', 'PARTIALLY_FILLED', 'EXPIRED', 'REJECTED'];
const TYPES = ['MARKET', 'LIMIT', 'LIMIT_MAKER', 'STOP_LOSS_LIMIT'];

function makeAccount(accountId: string, seed: number, nOrders: number, span: number, tag = 'a') {
    const r = prng(seed);
    const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
    const orders: any[] = [], fills: any[] = [], ms: any[] = [];
    const at = () => {
        const roll = r();
        // some placements sit exactly on midnight or one millisecond either side of it, the places a window cut goes wrong
        if (roll < 0.1) return T0 + Math.floor(r() * span) * DAY;
        if (roll < 0.15) return T0 + Math.floor(r() * span) * DAY - 1;
        if (roll < 0.2) return T0 + Math.floor(r() * span) * DAY + 1;
        return T0 + Math.floor(r() * span * DAY);
    };
    for (let i = 0; i < nOrders; i++) {
        const status = pick(STATUSES), origQty = 1 + Math.floor(r() * 5);
        const executedQty = status === 'FILLED' ? origQty : status === 'PARTIALLY_FILLED' || (status === 'EXPIRED' && r() < 0.4) ? Math.max(0.5, origQty / 2) : 0;
        const symbol = r() < 0.7 ? 'BTCUSDT' : 'ETHUSDT';
        const orderId = r() < 0.1 ? `dup${tag}${i % 3}` : `${tag}${i}`;   // an order id repeats across symbols: only (exchange, symbol, orderId) is unique
        if (orders.some((o) => o.symbol === symbol && o.orderId === orderId)) continue;
        const createdAt = new Date(at());
        orders.push({ accountId, exchange: 'binance', symbol, orderId, side: 'BUY', type: pick(TYPES), origQty, executedQty, status, createdAt, updatedAt: createdAt,
            restingMs: r() < 0.4 ? Math.floor(r() * 5000) : null, dataSource: 'synthetic-demo' });
        const nf = executedQty > 0 ? 1 + Math.floor(r() * 3) : 0;
        for (let k = 0; k < nf; k++) {
            fills.push({ accountId, userId: accountId, exchange: 'binance', tradeId: `${tag}${i}-f${k}`, symbol, orderId, side: 'BUY', quantity: 1, executionPrice: 1,
                notional: r() < 0.9 ? 1 : null, executedAt: new Date(createdAt.getTime() + Math.floor(r() * 2 * DAY)), dataSource: 'synthetic-demo' });
        }
        if (r() < 0.75) {
            const unmeasured = r() < 0.15;
            const bps = () => (r() < 0.1 ? undefined : Math.round((r() * 30 - 8) * 1000) / 1000);
            const total = bps();
            ms.push({ accountId, exchange: 'binance', symbol, orderId, version: 'v', side: 1, tradeIds: [], arrivalMs: 0, measuredAt: new Date(),
                unmeasuredReason: unmeasured ? 'no_fills' : null,
                shortfall: unmeasured && r() < 0.5 ? null : { executionBps: bps(), spreadBps: bps(), impactTimingBps: bps(), opportunityBps: bps(), feesBps: bps(), totalBps: total,
                    intendedNotional: r() < 0.1 ? 0 : r() < 0.05 ? undefined : Math.round(r() * 5000 + 100) } });
        }
    }
    // fills whose order is not stored: some share an order id (one group, two days), some have no order id at all
    for (let k = 0; k < Math.floor(r() * 5); k++) {
        fills.push({ accountId, userId: accountId, exchange: 'binance', tradeId: `${tag}u${k}`, symbol: 'BTCUSDT', orderId: r() < 0.3 ? null : `${tag}U${k % 2}`, side: 'BUY', quantity: 1,
            executionPrice: 1, notional: 1, executedAt: new Date(at()), dataSource: 'synthetic-demo' });
    }
    // a measurement that follows no stored order
    if (r() < 0.4) ms.push({ accountId, exchange: 'binance', symbol: 'BTCUSDT', orderId: `${tag}ghost`, version: 'v', side: 1, tradeIds: [], arrivalMs: 0, measuredAt: new Date(), unmeasuredReason: null,
        shortfall: { executionBps: 1.5, spreadBps: 0.5, impactTimingBps: 0.25, opportunityBps: 0, feesBps: 0.75, totalBps: 2.25, intendedNotional: 1000 } });
    return { orders, fills, ms };
}

async function insert(a: { orders: any[]; fills: any[]; ms: any[] }) {
    if (a.orders.length) await Order.collection.insertMany(a.orders as never);
    if (a.fills.length) await Trade.collection.insertMany(a.fills as never);
    if (a.ms.length) await OrderMeasurement.collection.insertMany(a.ms as never);
}
const daysOf = (a: { orders: any[]; fills: any[]; ms: any[] }) => [...a.orders.map((o) => o.createdAt), ...a.fills.map((f) => f.executedAt), ...(a.ms.some((m) => /ghost/.test(m.orderId)) ? [null] : [])];

function windows(seed: number, span: number): WindowQuery[] {
    const r = prng(seed ^ 0x9e3779b9);
    const iso = (t: number) => new Date(t).toISOString();
    const out: WindowQuery[] = [{}, { compare: 'previous' }];
    for (let i = 0; i < 6; i++) {
        const from = T0 + Math.floor(r() * span * DAY), len = Math.floor((0.2 + r() * 6) * DAY);
        const aligned = r() < 0.4;
        const f = aligned ? Math.floor(from / DAY) * DAY : from, t = aligned ? Math.floor((from + len) / DAY) * DAY + (r() < 0.5 ? DAY : 0) : from + len;
        out.push({ from: iso(f), to: iso(t), compare: r() < 0.6 ? 'previous' : undefined });
    }
    out.push({ from: iso(T0 + 2 * DAY + 3 * 3600_000), compare: undefined });
    out.push({ to: iso(T0 + 3 * DAY + 13 * 3600_000 + 37 * 60_000 + 123), compare: undefined });
    out.push({ from: iso(T0 + 400 * DAY), to: iso(T0 + 405 * DAY) });   // after the data: empty
    return out;
}

async function expectEqual(accountId: string, q: WindowQuery, label: string) {
    const [aS, lS] = [await aggregateOrdersSummary(accountId, q), await legacyOrdersSummary(accountId, q)];
    expect(aS, `${label} summary ready`).not.toBeNull();
    same(j(aS), j(lS), `${label}:summary`);
    const [aC, lC] = [await aggregateCostByDay(accountId, q), await legacyCostByDay(accountId, q)];
    expect(aC, `${label} cost-by-day ready`).not.toBeNull();
    same(j(aC), j(lC), `${label}:costByDay`);
}

const IDS: string[] = [];
beforeAll(async () => { await mongoose.connect(process.env.MONGODB_URI!); });
afterAll(async () => {
    for (const id of IDS) await Promise.all([Order.deleteMany({ accountId: id }), Trade.deleteMany({ accountId: id }), OrderMeasurement.deleteMany({ accountId: id }),
        OrderAggregate.deleteMany({ accountId: id }), OrderAggregateMeta.deleteMany({ accountId: id }), OrderAggregateDirty.deleteMany({ accountId: id })]);
});

describe('aggregate-backed answers equal the read-time answers', () => {
    it('over 40 random accounts, windows that cut a day, empty days, open ends, and writes after the first build', async () => {
        for (let i = 0; i < 40; i++) {
            const accountId = `prop-${i}`; IDS.push(accountId);
            const span = 4 + (i % 9), n = [0, 3, 12, 40, 70][i % 5];
            const first = makeAccount(accountId, 1000 + i, n, span, 'a');
            await insert(first);
            await rebuildAccount(accountId);
            // later writes: more orders, fills and measurements (a measurement for an order that was already synced, new orphan fills, a ghost)
            const later = makeAccount(accountId, 5000 + i, Math.floor(n / 2), span, 'b');
            await insert(later);
            await markDirty(accountId, daysOf(later));
            if (i % 2 === 0) await refreshAccount(accountId);   // half refreshed, half left dirty: both paths must agree with the old code
            for (const [wi, q] of windows(i, span).entries()) await expectEqual(accountId, q, `account ${i} window ${wi} ${JSON.stringify(q)}`);
        }
    }, 240_000);

    describe('fixed cases', () => {
        const ACC = 'prop-fixed';
        beforeAll(async () => { IDS.push(ACC); });

        it('an account with no build is not answered by the aggregates', async () => {
            expect(await aggregateOrdersSummary('prop-none', {})).toBeNull();
            expect(await aggregateCostByDay('prop-none', {})).toBeNull();
        });

        it('a window starting at 13:37:00.123 keeps the order placed at 13:37:00.123 and drops the one a millisecond before', async () => {
            const at = (ms: number) => new Date(Date.parse('2024-06-03T13:37:00.000Z') + ms);
            const o = (id: string, d: Date) => ({ accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: id, side: 'BUY', type: 'MARKET', origQty: 1, executedQty: 1, status: 'FILLED', restingMs: null, createdAt: d, updatedAt: d, dataSource: 'synthetic-demo' });
            const m = (id: string, bps: number) => ({ accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: id, version: 'v', side: 1, tradeIds: [], arrivalMs: 0, measuredAt: new Date(), unmeasuredReason: null,
                shortfall: { executionBps: bps, spreadBps: 0, impactTimingBps: 0, opportunityBps: 0, feesBps: 0, totalBps: bps, intendedNotional: 10_000 } });
            // before = 122 ms, edge = 123 ms, after = 124 ms past 13:37:00; each costs bps x 10,000 / 10,000 = bps dollars
            await insert({ orders: [o('before', at(122)), o('edge', at(123)), o('after', at(124)), o('nextday', new Date('2024-06-04T01:00:00Z'))], fills: [],
                ms: [m('before', 1), m('edge', 2), m('after', 4), m('nextday', 8)] });
            await rebuildAccount(ACC);
            const q = { from: '2024-06-03T13:37:00.123Z', to: '2024-06-04T00:00:00Z' };
            const s: any = await aggregateOrdersSummary(ACC, q);
            expect(s.orders.total).toBe(2);                              // edge and after
            expect(s.shortfall.totals.total.usd).toBeCloseTo(2 + 4, 9);  // 2 + 4 dollars; the 1 dollar before the edge and the 8 next day are out
            await expectEqual(ACC, q, 'cut at 13:37:00.123');
        });

        it('an empty middle day is listed with null figures, as before', async () => {
            const q: WindowQuery = { from: '2024-06-02T00:00:00Z', to: '2024-06-06T00:00:00Z' };
            const c: any = await aggregateCostByDay(ACC, q);
            expect(c.days.map((d: any) => [d.day, d.orders])).toEqual([['2024-06-02', 0], ['2024-06-03', 3], ['2024-06-04', 1], ['2024-06-05', 0]]);
            expect(c.days[0].totalUsd).toBeNull();
            await expectEqual(ACC, q, 'empty days');
        });

        it('an order measured after its first sync: the dirty day is read raw, and the refreshed bucket agrees', async () => {
            const id = 'late';
            const d = new Date('2024-06-05T10:00:00Z');
            await Order.collection.insertOne({ accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: id, side: 'BUY', type: 'MARKET', origQty: 1, executedQty: 1, status: 'FILLED', restingMs: null, createdAt: d, updatedAt: d, dataSource: 'synthetic-demo' } as never);
            await markDirty(ACC, [d]);
            const before: any = await aggregateOrdersSummary(ACC, { from: '2024-06-05T00:00:00Z', to: '2024-06-06T00:00:00Z' });
            expect(before.shortfall).toBeNull();                          // first sync: no measurement yet
            await OrderMeasurement.collection.insertOne({ accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: id, version: 'v', side: 1, tradeIds: [], arrivalMs: 0, measuredAt: new Date(), unmeasuredReason: null,
                shortfall: { executionBps: 5, spreadBps: 0, impactTimingBps: 0, opportunityBps: 0, feesBps: 0, totalBps: 5, intendedNotional: 20_000 } } as never);
            await markDirty(ACC, [d]);                                    // the measurement job marks the order's day
            const q = { from: '2024-06-05T00:00:00Z', to: '2024-06-06T00:00:00Z' };
            const raw: any = await aggregateOrdersSummary(ACC, q);
            expect(raw.shortfall.totals.total.usd).toBeCloseTo(10, 9);    // 5 bps x 20,000 / 10,000 = 10 dollars
            await expectEqual(ACC, q, 'measured later, dirty');
            expect(await refreshAccount(ACC)).toBeGreaterThan(0);
            expect(await OrderAggregateDirty.countDocuments({ accountId: ACC })).toBe(0);
            await expectEqual(ACC, q, 'measured later, refreshed');
        });

        it('an order stored after its measurement (an orphan until then) is counted once in the whole history (reviewer, phase A)', async () => {
            const id = 'orphan-then-order';
            const d = new Date('2024-06-08T10:00:00Z');
            await OrderMeasurement.collection.insertOne({ accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: id, version: 'v', side: 1, tradeIds: [], arrivalMs: 0, measuredAt: new Date(), unmeasuredReason: null,
                shortfall: { executionBps: 7, spreadBps: 0, impactTimingBps: 0, opportunityBps: 0, feesBps: 0, totalBps: 7, intendedNotional: 10_000 } } as never);
            await markDirty(ACC, [null]);                                 // the measurement job: no stored order, so the whole-history day
            await refreshAccount(ACC);
            await expectEqual(ACC, {}, 'orphan measurement, before its order');
            await Order.collection.insertOne({ accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: id, side: 'BUY', type: 'MARKET', origQty: 1, executedQty: 1, status: 'FILLED', restingMs: null, createdAt: d, updatedAt: d, dataSource: 'synthetic-demo' } as never);
            queueOrder(ACC, d, true);                                     // what the order sync does for a newly stored order
            await flushPending(ACC);
            await refreshAccount(ACC);
            await expectEqual(ACC, {}, 'orphan measurement, after its order is stored');
        });

        it('a mark bumped during a refresh survives it (the race the sequence number guards)', async () => {
            const d = new Date('2024-06-07T10:00:00Z');
            await markDirty(ACC, [d]);
            const mark = await OrderAggregateDirty.findOne({ accountId: ACC, day: '2024-06-07' }).lean();
            await markDirty(ACC, [d]);                                    // a second write lands after the refresh read the mark
            const del = await OrderAggregateDirty.deleteOne({ accountId: ACC, day: '2024-06-07', seq: mark!.seq });
            expect(del.deletedCount).toBe(0);                             // the refresh's delete (by the seq it read) does nothing
            expect((await OrderAggregateDirty.findOne({ accountId: ACC, day: '2024-06-07' }).lean())!.seq).toBe(mark!.seq + 1);
        });
    });
});
