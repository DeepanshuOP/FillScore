/**
 * Live-site fixes, step 2 (2026-12-03): GET /api/audit/share/:userId serves the one source of the public score card:
 * the measured (v2) grade and score from the stored demo grades, the locked v1 value exactly as stored, and the counts of
 * orders and fills from the collections (the stored audit's own trade count described earlier trades: "Trades 248").
 *
 * Hand values: 3 orders and 5 fills are inserted for demo-moderate, 2 of the fills maker: makerRatio 2 / 5 = 0.4.
 * The measured grade is the committed demo v2 grade (A, 93.40556873724222 for demo-moderate), the locked v1 value 84.80888516669383 (B).
 */
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { createApp } from '../../app';
import { Audit } from '../../models/Audit';
import { Trade } from '../../models/Trade';
import { Order } from '../../models/Order';
import { DEMO_V2_GRADES } from '../../data/demoV2Grades';

const app = createApp();
const LOCKED_MODERATE = 84.80888516669383;

describe('GET /api/audit/share/:userId serves one card source', () => {
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        const base = {
            exchange: 'binance', orderId: 'o', symbol: 'BTCUSDT', side: 'BUY', orderType: 'MARKET', quantity: 1, executionPrice: 50000,
            notional: 50000, fee: 10, feeAsset: 'USDT', executedAt: new Date(), userId: 'demo-moderate', accountId: 'demo-moderate', dataSource: 'synthetic-demo',
        };
        await Trade.create([0, 1, 2, 3, 4].map(i => ({ ...base, tradeId: `s${i}`, isMaker: i < 2 })));
        await Order.collection.insertMany([0, 1, 2].map(i => ({ accountId: 'demo-moderate', orderId: `ord${i}`, exchange: 'binance', symbol: 'BTCUSDT', createdAt: new Date() })));
        await Audit.create({
            userId: 'demo-moderate', accountId: 'demo-moderate', dataSource: 'synthetic-demo',
            period: { start: new Date('2024-01-01T00:00:00Z'), end: new Date('2024-01-31T00:00:00Z') }, exchange: 'binance',
            totalTrades: 248, totalNotional: 1, avgFillScore: LOCKED_MODERATE, fillGrade: 'B', estimatedLossUSD: 0,
            breakdown: { avgSlippageBps: 4.2, avgFeeDragBps: 0, makerRatio: 0.9, bestHour: 10, worstHour: 3, bestSymbol: 'BTCUSDT', worstSymbol: 'BTCUSDT' },
        });
    });
    afterAll(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

    it('serves measured v2, the locked v1 value unrounded, and live counts of orders and fills', async () => {
        const res = await request(app).get('/api/audit/share/demo-moderate');
        expect(res.status).toBe(200);
        const g = DEMO_V2_GRADES['demo-moderate'];
        expect(res.body.measured).toEqual({ grade: g.result.grade, score: g.result.composite, scoringVersion: g.scoringVersion });
        expect(res.body.measured.score).toBe(93.40556873724222);       // formats as "A, 93.4 of 100" (my first hand value, 93.677, was demo-disciplined's)
        expect(res.body.locked).toEqual({ grade: 'B', score: LOCKED_MODERATE });
        expect(res.body.counts).toEqual({ orders: 3, fills: 5 });
        expect(res.body.makerRatio).toBe(0.4);
        expect(res.body.period).toBe('Jan 1 - Jan 31, 2024');
        expect(res.body.dataSource).toBe('synthetic-demo');
    });

    it('does not serve the stale audit count or the v1 per-trade fields', async () => {
        const res = await request(app).get('/api/audit/share/demo-moderate');
        expect(JSON.stringify(res.body)).not.toContain('248');
        for (const k of ['topStats', 'grade', 'score', 'avgSlippageBps', 'bestSymbol']) expect(res.body).not.toHaveProperty(k);
    });
});
