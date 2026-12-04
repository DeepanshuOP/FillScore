import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { Order } from '../../models/Order';
import { Trade } from '../../models/Trade';
import { OrderMeasurement } from '../../models/OrderMeasurement';
import { selectWindow } from '../window';
import { coveringRange, fillQuery, measurementQuery, orderIdsIn } from '../windowedReads';

// B3 review: the windowed read (database subset + selectWindow) must equal the old full read + selectWindow, on a real database, for the cases a
// superset query can get wrong. Window W = [2024-06-01, 2024-07-01); previous window P = [2024-05-02, 2024-06-01).
//   orders:  A placed May 31 (in P), B placed Jun 10 (in W), C placed Jun 20 (in W, BTC), D placed Jun 21 (in W, ETH, SAME orderId "dup" as C), E placed Jul 5 (after)
//   fills:   fa May 31 (A), fb Jun 10 (B), fb2 Jul 2 (B, after W: follows its order), fc Jun 20 (C), fd Jun 21 (D), fe Jul 6 (E),
//            fu1 Jun 15 (no stored order, in W), fu2 Jun 1 00:00 exactly (no order, in W: start inclusive), fu3 Jul 1 00:00 exactly (no order, outside: end exclusive),
//            fu4 May 20 (no order, in P)
//   W selects fills: fb, fb2, fc, fd, fu1, fu2 (6). With compare, the window and P together select those plus fa and fu4 (8).
const ACC = 'acc-winreads';
const D = (s: string) => new Date(s);
const ord = (orderId: string, symbol: string, at: string) => ({ accountId: ACC, exchange: 'binance', symbol, orderId, side: 'BUY', type: 'LIMIT', origQty: 1, executedQty: 1,
    status: 'FILLED', restingMs: null, createdAt: D(at), updatedAt: D(at), dataSource: 'real-user' });
const fill = (tradeId: string, orderId: string, symbol: string, at: string) => ({ accountId: ACC, userId: ACC, exchange: 'binance', tradeId, symbol, orderId, side: 'BUY',
    quantity: 1, executionPrice: 1, notional: 1, executedAt: D(at), dataSource: 'real-user' });
const meas = (orderId: string, symbol: string) => ({ accountId: ACC, exchange: 'binance', symbol, orderId, shortfall: { totalBps: 1, intendedNotional: 1 } });

const orders = [ord('A', 'BTCUSDT', '2024-05-31T12:00:00Z'), ord('B', 'BTCUSDT', '2024-06-10T00:00:00Z'), ord('dup', 'BTCUSDT', '2024-06-20T00:00:00Z'),
    ord('dup', 'ETHUSDT', '2024-06-21T00:00:00Z'), ord('E', 'BTCUSDT', '2024-07-05T00:00:00Z')];
const fills = [fill('fa', 'A', 'BTCUSDT', '2024-05-31T12:01:00Z'), fill('fb', 'B', 'BTCUSDT', '2024-06-10T00:01:00Z'), fill('fb2', 'B', 'BTCUSDT', '2024-07-02T00:00:00Z'),
    fill('fc', 'dup', 'BTCUSDT', '2024-06-20T00:01:00Z'), fill('fd', 'dup', 'ETHUSDT', '2024-06-21T00:01:00Z'), fill('fe', 'E', 'BTCUSDT', '2024-07-06T00:00:00Z'),
    fill('fu1', 'U1', 'BTCUSDT', '2024-06-15T00:00:00Z'), fill('fu2', 'U2', 'BTCUSDT', '2024-06-01T00:00:00Z'), fill('fu3', 'U3', 'BTCUSDT', '2024-07-01T00:00:00Z'),
    fill('fu4', 'U4', 'BTCUSDT', '2024-05-20T00:00:00Z')];
const W = { from: D('2024-06-01T00:00:00Z'), to: D('2024-07-01T00:00:00Z') };
const tradeIds = (xs: Array<{ tradeId: string }>) => xs.map((x) => x.tradeId).sort();

async function viaWindowedRead(compare: boolean) {
    const allOrders = await Order.find({ accountId: ACC }).lean();
    const range = coveringRange(W, compare);
    const ids = orderIdsIn(allOrders as never, range);
    const [f, m] = await Promise.all([Trade.find(fillQuery(ACC, range, ids)).lean(), OrderMeasurement.find(measurementQuery(ACC, range, ids)).lean()]);
    return { allOrders, f, m, range };
}

describe('windowed read equals the full read', () => {
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Promise.all([Order.deleteMany({ accountId: ACC }), Trade.deleteMany({ accountId: ACC }), OrderMeasurement.deleteMany({ accountId: ACC })]);
        await Order.collection.insertMany(orders as never);
        await Trade.collection.insertMany(fills as never);
        await OrderMeasurement.collection.insertMany([meas('A', 'BTCUSDT'), meas('B', 'BTCUSDT'), meas('dup', 'BTCUSDT'), meas('dup', 'ETHUSDT'), meas('E', 'BTCUSDT')] as never);
    });
    afterAll(async () => {
        await Promise.all([Order.deleteMany({ accountId: ACC }), Trade.deleteMany({ accountId: ACC }), OrderMeasurement.deleteMany({ accountId: ACC })]);
    });

    it('selects the 6 fills of the window by hand count, the same as the full read', async () => {
        const full = selectWindow(await Order.find({ accountId: ACC }).lean(), await Trade.find({ accountId: ACC }).lean(), await OrderMeasurement.find({ accountId: ACC }).lean(), W);
        expect(tradeIds(full.fills)).toEqual(['fb', 'fb2', 'fc', 'fd', 'fu1', 'fu2']);
        const { allOrders, f, m } = await viaWindowedRead(false);
        const sub = selectWindow(allOrders, f, m, W);
        expect(tradeIds(sub.fills)).toEqual(tradeIds(full.fills));
        expect(sub.measurements.map((x) => `${x.symbol}|${x.orderId}`).sort()).toEqual(full.measurements.map((x) => `${x.symbol}|${x.orderId}`).sort());
        expect(sub.orders.length).toBe(3);
    });
    it('the subset reads fewer documents than the account holds (the point of the change)', async () => {
        const { f, m } = await viaWindowedRead(false);
        expect(f.length).toBeLessThan(fills.length);
        expect(m.length).toBeLessThan(5);
    });
    it('with compare, the window before is covered as well: 8 fills', async () => {
        const { allOrders, f, m, range } = await viaWindowedRead(true);
        expect(range.from).toEqual(D('2024-05-02T00:00:00Z'));
        const prev = { from: D('2024-05-02T00:00:00Z'), to: D('2024-06-01T00:00:00Z') };
        expect(tradeIds(selectWindow(allOrders, f, m, prev).fills)).toEqual(['fa', 'fu4']);
        expect(tradeIds(selectWindow(allOrders, f, m, W).fills)).toEqual(['fb', 'fb2', 'fc', 'fd', 'fu1', 'fu2']);
    });
});
