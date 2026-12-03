/**
 * Live-site fixes, step 3 (2026-12-03): "25 of 245 measured orders met a rule" over a list of 20 and states that sum to 20.
 * Cause: the queue cut its items at QUEUE_LIMIT (20) and the route counted the review states over those 20 items only, so five
 * flagged orders were neither listed nor counted. The header count was right; the list and the states were short.
 * Now: the states count every flagged order, and the list is paged (limit, offset) so every flagged order is reachable.
 *
 * Hand values: 210 measured orders c1..c210 with total cost 1..210 bps (intended notional 10,000 USD each, all filled limit orders).
 * p90 = position 0.9 x 209 = 188.1 -> 189 + 0.1 x (190 - 189) = 189.1; above it (strictly): c190..c210 = 21 orders flagged
 * (the same case the unit test of the cap uses). Sorted by cost (usd) descending: c210 first, c190 last.
 */
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { createApp } from '../../app';
import { Order } from '../../models/Order';
import { OrderMeasurement } from '../../models/OrderMeasurement';
import { ExceptionReview } from '../../models/ExceptionReview';
import { User } from '../../models/User';
import { issueTokenPair } from '../../services/authService';
import { loadEnv } from '../../config/env';

loadEnv();
const app = createApp();

describe('GET /api/audit/exceptions: the header count, the states and the list agree', () => {
    let token = '', id = '';
    const auth = () => ({ Authorization: `Bearer ${token}` });
    const get = (qs = '') => request(app).get(`/api/audit/exceptions${qs}`).set(auth());

    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        const u = await User.create({ email: 'ex-page@example.com', emailVerified: true });
        id = u._id.toString();
        token = (await issueTokenPair(id)).accessToken;
        const ms = [], os = [];
        for (let i = 1; i <= 210; i++) {
            ms.push({ accountId: id, exchange: 'binance', symbol: 'BTCUSDT', orderId: `c${i}`, version: '1.0.0', side: 1, tradeIds: [`t${i}`], arrivalMs: Date.UTC(2024, 0, 15, 14), endMs: null,
                endBasis: 'filled', arrivalMid: 40000, endMid: null, unmeasuredReason: null, measuredAt: new Date('2024-03-01'),
                shortfall: { executionBps: i, spreadBps: i / 2, impactTimingBps: i / 2, opportunityBps: 0, feesBps: 0, totalBps: i, intendedNotional: 10000, fillRatio: 1 } });
            os.push({ accountId: id, exchange: 'binance', symbol: 'BTCUSDT', orderId: `c${i}`, side: 'BUY', type: 'LIMIT', origQty: 0.5, executedQty: 0.5, status: 'FILLED',
                createdAt: new Date('2024-01-15T14:00:00Z'), updatedAt: new Date('2024-01-15T14:00:02Z'), dataSource: 'real-user' });
        }
        await OrderMeasurement.collection.insertMany(ms as any);
        await Order.collection.insertMany(os as any);
    });
    afterAll(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

    const sum = (c: { open: number; reviewed: number; dismissed: number }) => c.open + c.reviewed + c.dismissed;

    it('the header count equals the sum of the states: 21 flagged, 21 open (not 20)', async () => {
        const r = await get();
        expect(r.status).toBe(200);
        expect(r.body.total).toBe(21);
        expect(r.body.checked).toBe(210);
        expect(r.body.reviewCounts).toEqual({ open: 21, reviewed: 0, dismissed: 0 });
        expect(sum(r.body.reviewCounts)).toBe(r.body.total);
    });

    it('the first page lists 20 and says 21 are listed; the second page holds the 21st; together they are every flagged order once', async () => {
        const p1 = await get();
        expect(p1.body.items).toHaveLength(20);
        expect(p1.body.listed).toBe(21);
        expect(p1.body.items[0].orderId).toBe('c210');
        const p2 = await get('?offset=20');
        expect(p2.body.items.map((i: any) => i.orderId)).toEqual(['c190']);          // the cheapest flagged order, cut before this fix
        const ids = [...p1.body.items, ...p2.body.items].map((i: any) => i.orderId);
        expect(new Set(ids).size).toBe(21);
        expect(ids.length).toBe(p1.body.total);
        expect(p2.body.reviewCounts).toEqual(p1.body.reviewCounts);                  // the states do not depend on the page
    });

    it('limit sets the page size (1 to 100); an offset past the end is an empty page, not an error', async () => {
        expect((await get('?limit=5')).body.items).toHaveLength(5);
        expect((await get('?limit=100')).body.items).toHaveLength(21);
        expect((await get('?offset=500')).body.items).toEqual([]);
        expect((await get('?limit=0')).status).toBe(400);
        expect((await get('?limit=101')).status).toBe(400);
        expect((await get('?offset=-1')).status).toBe(400);
    });

    it('a dismissed order is counted in its state, hidden from the list by default and reachable with includeDismissed', async () => {
        await ExceptionReview.collection.insertOne({ accountId: id, symbol: 'BTCUSDT', orderId: 'c195', state: 'dismissed', updatedAt: new Date() } as any);
        const hidden = await get();
        expect(hidden.body.total).toBe(21);
        expect(hidden.body.reviewCounts).toEqual({ open: 20, reviewed: 0, dismissed: 1 });
        expect(sum(hidden.body.reviewCounts)).toBe(hidden.body.total);
        expect(hidden.body.listed).toBe(20);
        expect(hidden.body.items.map((i: any) => i.orderId)).not.toContain('c195');
        const shown1 = await get('?includeDismissed=1');
        const shown2 = await get('?includeDismissed=1&offset=20');
        expect(shown1.body.listed).toBe(21);
        const ids = [...shown1.body.items, ...shown2.body.items].map((i: any) => i.orderId);
        expect(ids).toHaveLength(21);
        expect(ids).toContain('c195');
        expect(shown1.body.items.find((i: any) => i.orderId === 'c195').state).toBe('dismissed');
    });
});
