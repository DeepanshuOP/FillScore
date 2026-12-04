import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { createApp } from '../../app';
import { Trade } from '../../models/Trade';
import { loadEnv } from '../../config/env';
import { signAccessToken } from '../../utils/jwt';

// Performance lab, B3: GET /audit/trades pages by cursor as well as by page, and counts the coverage in the database.
// Account `acc-cursor` has five fills, inserted in this order (so their _ids rise in this order):
//   a, b, c at 2024-02-01T10:00:00Z (the SAME instant), d, e at 2024-01-31T10:00:00Z (the same instant, a day earlier).
// The page order is newest first, then the larger _id first: c, b, a, e, d.
//   limit 2: [c, b] (a cursor), [a, e] (a cursor), [d] (no cursor). Every fill once, none missing, although three share one instant.
//   page 2 with limit 2 holds [a, e], the same as the cursor's second page.
// Coverage (fills with a finite value against the public trades; exactly 0 is a value): a 1.5, b 0, c null (a reason), d absent, e NaN
//   -> 2 covered of 5. (e is stored as NaN, a number that is not finite: it is not a value.)
loadEnv();
const app = createApp();
const ACC = 'acc-cursor';
const auth = { Authorization: `Bearer ${signAccessToken({ userId: ACC })}` };
const T1 = new Date('2024-02-01T10:00:00Z'), T0 = new Date('2024-01-31T10:00:00Z');
const fill = (tradeId: string, executedAt: Date, fvp?: unknown) => ({
    userId: ACC, accountId: ACC, dataSource: 'real-user' as const, exchange: 'binance' as const, symbol: 'BTCUSDT', tradeId, orderId: `o-${tradeId}`, side: 'BUY' as const,
    orderType: 'MARKET' as const, isMaker: false, executionPrice: 100, quantity: 1, notional: 100, fee: 0.1, feeAsset: 'USDT', feeUsd: 0.1, executedAt,
    ...(fvp === undefined ? {} : { measurement: { version: 'x', fillVsPublic: fvp } }),
});
const ids = (body: { trades: Array<{ tradeId: string }> }) => body.trades.map((t) => t.tradeId);

describe('GET /audit/trades: cursor pages and coverage', () => {
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Trade.deleteMany({ accountId: ACC });
        for (const f of [fill('a', T1, { bps: 1.5, reason: null, methodVersion: 'm' }), fill('b', T1, { bps: 0, reason: null, methodVersion: 'm' }),
            fill('c', T1, { bps: null, reason: 'no public trade', methodVersion: 'm' }), fill('d', T0), fill('e', T0, { bps: NaN, reason: null, methodVersion: 'm' })]) await Trade.create(f);
    });
    afterAll(async () => { await Trade.deleteMany({ accountId: ACC }); });

    it('walks every fill once by cursor, in order c, b, a, e, d', async () => {
        const p1 = await request(app).get('/api/audit/trades?limit=2').set(auth);
        expect(p1.status).toBe(200);
        expect(ids(p1.body)).toEqual(['c', 'b']);
        expect(typeof p1.body.nextCursor).toBe('string');
        const p2 = await request(app).get(`/api/audit/trades?limit=2&cursor=${encodeURIComponent(p1.body.nextCursor)}`).set(auth);
        expect(ids(p2.body)).toEqual(['a', 'e']);
        const p3 = await request(app).get(`/api/audit/trades?limit=2&cursor=${encodeURIComponent(p2.body.nextCursor)}`).set(auth);
        expect(ids(p3.body)).toEqual(['d']);
        expect(p3.body.nextCursor).toBeNull();
        expect(p1.body.total).toBe(5);
    });
    it('keeps the page parameter: page 2 holds the same rows as the cursor\'s second page', async () => {
        const r = await request(app).get('/api/audit/trades?limit=2&page=2').set(auth);
        expect(ids(r.body)).toEqual(['a', 'e']);
        expect(r.body.page).toBe(2);
        expect(r.body.pages).toBe(3);
    });
    it('refuses a cursor that is not one it issued', async () => {
        for (const bad of ['x', 'not-base64!!', Buffer.from('2024-02-01T00:00:00Z|nothex').toString('base64url')]) {
            const r = await request(app).get(`/api/audit/trades?cursor=${encodeURIComponent(bad)}`).set(auth);
            expect(r.status, bad).toBe(400);
        }
    });
    it('counts the coverage in the database: 2 of 5 (0 is a value; null and NaN are not)', async () => {
        const r = await request(app).get('/api/audit/trades?limit=1').set(auth);
        expect(r.body.fillVsPublicCoverage).toEqual({ fills: 5, covered: 2 });
        const w = await request(app).get('/api/audit/trades?from=2024-02-01&to=2024-02-02').set(auth);   // a, b, c only: covered a and b
        expect(w.body.fillVsPublicCoverage).toEqual({ fills: 3, covered: 2 });
    });
});
