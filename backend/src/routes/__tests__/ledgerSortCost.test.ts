import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { createApp } from '../../app';
import { Order } from '../../models/Order';
import { OrderMeasurement } from '../../models/OrderMeasurement';
import { loadEnv } from '../../config/env';
import { signAccessToken } from '../../utils/jwt';

// App polish, 2026-12-23: Home's "Costliest orders" asks the server for its five rows instead of downloading every order. `sort=cost` ranks
// the window's rows by total cost in dollars, highest first; an order without a measured cost comes last, never as a zero.
// Hand values (usd = totalBps x intendedNotional / 10,000; the receipt's formula), orders placed c1 (Jan 1, oldest) .. c5 (Jan 5, newest):
//   c1 20 bps x $1,000 = $2.00    c2 5 bps x $10,000 = $5.00    c3 -10 bps x $1,000 = -$1.00    c4 not measured    c5 30 bps x $100 = $0.30
//   highest cost first: c2 ($5.00), c1 ($2.00), c5 ($0.30), c3 (-$1.00), c4 (no cost)
loadEnv();
const app = createApp();
const ACC = 'acc-ledger-cost';
const auth = { Authorization: `Bearer ${signAccessToken({ userId: ACC })}` };
const ids = (b: { orders: Array<{ orderId: string }> }) => b.orders.map((o) => o.orderId);
const get = (q: string) => request(app).get(`/api/audit/orders-ledger${q}`).set(auth);
const BPS_NOTIONAL: Record<number, [number, number] | null> = { 1: [20, 1000], 2: [5, 10000], 3: [-10, 1000], 4: null, 5: [30, 100] };

describe('GET /audit/orders-ledger?sort=cost', () => {
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Order.deleteMany({ accountId: ACC });
        await OrderMeasurement.deleteMany({ accountId: ACC });
        await Order.collection.insertMany([1, 2, 3, 4, 5].map((n) => ({ accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: `c${n}`, side: 'BUY', type: 'LIMIT',
            origQty: 1, executedQty: 0, status: 'CANCELED', restingMs: null, createdAt: new Date(Date.UTC(2024, 0, n)), updatedAt: new Date(Date.UTC(2024, 0, n)), dataSource: 'real-user' })) as never);
        await OrderMeasurement.collection.insertMany([1, 2, 3, 4, 5].map((n) => {
            const m = BPS_NOTIONAL[n];
            return { accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: `c${n}`, shortfall: m ? { totalBps: m[0], intendedNotional: m[1] } : null, unmeasuredReason: m ? null : 'no fresh print' };
        }) as never);
    });
    afterAll(async () => { await Order.deleteMany({ accountId: ACC }); await OrderMeasurement.deleteMany({ accountId: ACC }); });

    it('ranks by measured dollars, puts an unmeasured order last, and says how it sorted', async () => {
        const r = await get('?sort=cost');
        expect(ids(r.body)).toEqual(['c2', 'c1', 'c5', 'c3', 'c4']);
        expect(r.body.orders[0].cost.usd).toBeCloseTo(5, 9);
        expect(r.body.orders[4].cost).toBeNull();
        expect(r.body.sort).toBe('cost');
    });
    it('pages in that order, and keeps the counts of the whole window', async () => {
        const p1 = await get('?sort=cost&limit=2');
        expect(ids(p1.body)).toEqual(['c2', 'c1']);
        expect(p1.body.counts.orders).toBe(5);
        const p2 = await get(`?sort=cost&limit=2&cursor=${encodeURIComponent(p1.body.nextCursor)}`);
        expect(ids(p2.body)).toEqual(['c5', 'c3']);
    });
    it('ranks inside the period: January 3 up to January 5 holds c3 and c4', async () => {
        expect(ids((await get('?sort=cost&from=2024-01-03&to=2024-01-05')).body)).toEqual(['c3', 'c4']);
    });
    it('without sort the answer is as before (newest first, no sort key); another sort is refused', async () => {
        const r = await get('');
        expect(ids(r.body)).toEqual(['c5', 'c4', 'c3', 'c2', 'c1']);
        expect('sort' in r.body).toBe(false);
        expect((await get('?sort=fees')).status).toBe(400);
    });
});
