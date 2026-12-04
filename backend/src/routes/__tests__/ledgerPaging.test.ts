import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { createApp } from '../../app';
import { Order } from '../../models/Order';
import { loadEnv } from '../../config/env';
import { signAccessToken } from '../../utils/jwt';

// Performance lab, B3: GET /audit/orders-ledger answers every row by default (the pages that read it need the whole list) and, when `limit` is
// given, one page of rows newest first with a `nextCursor` (the key of the page's last row). The counts always describe the whole window.
// Account `acc-ledger` has five orders, placed one minute apart: o1 (oldest) .. o5 (newest), no fills. Rows newest first: o5 o4 o3 o2 o1.
//   limit 2 -> [o5, o4] (cursor), [o3, o2] (cursor), [o1] (cursor null); counts.orders is 5 on every page.
loadEnv();
const app = createApp();
const ACC = 'acc-ledger';
const auth = { Authorization: `Bearer ${signAccessToken({ userId: ACC })}` };
const ids = (b: { orders: Array<{ orderId: string }> }) => b.orders.map((o) => o.orderId);

describe('GET /audit/orders-ledger paging', () => {
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Order.deleteMany({ accountId: ACC });
        await Order.collection.insertMany([1, 2, 3, 4, 5].map((n) => ({ accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: `o${n}`, side: 'BUY', type: 'LIMIT',
            origQty: 1, executedQty: 0, status: 'CANCELED', restingMs: null, createdAt: new Date(Date.UTC(2024, 0, 1, 0, n)), updatedAt: new Date(Date.UTC(2024, 0, 1, 0, n)), dataSource: 'real-user' })) as never);
    });
    afterAll(async () => { await Order.deleteMany({ accountId: ACC }); });

    it('without a limit: every row, no cursor key (as before)', async () => {
        const r = await request(app).get('/api/audit/orders-ledger').set(auth);
        expect(ids(r.body)).toEqual(['o5', 'o4', 'o3', 'o2', 'o1']);
        expect('nextCursor' in r.body).toBe(false);
    });
    it('with a limit: pages of two, newest first, each row once, counts for the whole window', async () => {
        const p1 = await request(app).get('/api/audit/orders-ledger?limit=2').set(auth);
        expect(ids(p1.body)).toEqual(['o5', 'o4']);
        expect(p1.body.counts.orders).toBe(5);
        const p2 = await request(app).get(`/api/audit/orders-ledger?limit=2&cursor=${encodeURIComponent(p1.body.nextCursor)}`).set(auth);
        expect(ids(p2.body)).toEqual(['o3', 'o2']);
        const p3 = await request(app).get(`/api/audit/orders-ledger?limit=2&cursor=${encodeURIComponent(p2.body.nextCursor)}`).set(auth);
        expect(ids(p3.body)).toEqual(['o1']);
        expect(p3.body.nextCursor).toBeNull();
        expect(p3.body.counts.orders).toBe(5);
    });
    it('refuses a cursor that names no row and a limit out of range', async () => {
        expect((await request(app).get('/api/audit/orders-ledger?limit=2&cursor=nope').set(auth)).status).toBe(400);
        expect((await request(app).get('/api/audit/orders-ledger?limit=0').set(auth)).status).toBe(400);
        expect((await request(app).get('/api/audit/orders-ledger?limit=501').set(auth)).status).toBe(400);
    });
});
