import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { createApp } from '../../app';
import { Trade } from '../../models/Trade';
import { loadEnv } from '../../config/env';

// GET /audit/trades serves each fill against the public trades (orders of 2026-12-03, step 4): per fill `fillVsPublic` {bps, side,
// reason, methodVersion}, and over every fill in the query (not only the page) `fillVsPublicCoverage` {fills, covered}.
// The demo's 607 fills are loaded into the in-memory test database from the committed build output; the served value of each must equal
// the committed artifact (ml-service/demo_v2/out/demo-moderate/fill_vs_public.json).
// Hand values (stored prints, see services/__tests__/fillVsPublic.test.ts): fill A is +1.6526 bps (buy 302.6 against mid 302.55);
// fill B has none (its seller-initiated prints are at the fill's own millisecond or 7.988 s old).
// Whole-history coverage: 503 of 607 (LOG §AN, 82.9%).
const ACC = 'demo-moderate';
const OUT = path.resolve(__dirname, '../../../../ml-service/demo_v2/out/demo-moderate');
const trades: any[] = JSON.parse(fs.readFileSync(path.join(OUT, 'trades.json'), 'utf8'));
const artifact = JSON.parse(fs.readFileSync(path.join(OUT, 'fill_vs_public.json'), 'utf8'));
loadEnv();
const app = createApp();
const get = (qs: string) => request(app).get(`/api/audit/trades?userId=${ACC}&${qs}`);
const A = 'v2:syn-moderate-BNBUSDT-516784:0';
const B = 'v2:syn-moderate-BNBUSDT-483655:0';

describe('fillVsPublic on the fills route', () => {
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Trade.deleteMany({ accountId: ACC });
        await Trade.collection.insertMany(trades.map((t) => ({ ...t, executedAt: new Date(t.executedAt) })) as any);
    });
    afterAll(async () => { await Trade.deleteMany({ accountId: ACC }); });

    it('serves the hand values: A +1.6526 bps on a buy, B no value with its reason', async () => {
        const res = await get('limit=10000');
        expect(res.status).toBe(200);
        const byId = new Map<string, any>(res.body.trades.map((t: any) => [t.tradeId, t]));
        expect(byId.get(A).fillVsPublic).toMatchObject({ side: 'buy', reason: null, methodVersion: 'fill-vs-public/1' });
        expect(byId.get(A).fillVsPublic.bps).toBeCloseTo((0.05 / 302.55) * 1e4, 9);
        expect(byId.get(B).fillVsPublic).toEqual({ bps: null, side: 'sell', reason: 'no public trade on one side within 5 s in the stored trades', methodVersion: 'fill-vs-public/1' });
    });

    it('every served value equals the committed artifact, and the coverage is 503 of 607', async () => {
        const res = await get('limit=10000');
        expect(res.body.total).toBe(607);
        expect(res.body.fillVsPublicCoverage).toEqual({ fills: 607, covered: 503, lowerBound: true });   // a demo's stored prints are a cut: the count is a lower bound
        for (const t of res.body.trades) {
            const want = artifact.fills[t.tradeId];
            expect(t.fillVsPublic.bps).toBe(want.bps);
            // the artifact's reason, with " in the stored trades" after the one-side reason (the demo's prints are a cut)
            expect(t.fillVsPublic.reason).toBe(want.reason === 'no public trade on one side within 5 s' ? `${want.reason} in the stored trades` : want.reason);
            expect(t.fillVsPublic.side).toBe(want.side);
        }
    });

    it('the coverage counts every fill in the query, not the page: page 1 of 10 still says 503 of 607', async () => {
        const res = await get('limit=10&page=1');
        expect(res.body.trades).toHaveLength(10);
        expect(res.body.fillVsPublicCoverage).toEqual({ fills: 607, covered: 503, lowerBound: true });   // a demo's stored prints are a cut: the count is a lower bound
    });

    it('with a window the coverage is that of the fills in it (counted from the artifact over the same fills)', async () => {
        const from = '2024-01-10', to = '2024-01-20';
        const inWin = trades.filter((t) => t.executedAt >= `${from}T00:00:00.000Z` && t.executedAt < `${to}T00:00:00.000Z`);
        const res = await get(`from=${from}&to=${to}&limit=10`);
        expect(res.body.fillVsPublicCoverage).toEqual({ fills: inWin.length, covered: inWin.filter((t) => artifact.fills[t.tradeId].bps !== null).length, lowerBound: true });
        expect(res.body.total).toBe(inWin.length);
    });

    it('a symbol and side filter narrows the coverage the same way as the table', async () => {
        const sel = trades.filter((t) => t.symbol === 'BNBUSDT' && t.side === 'SELL');
        const res = await get('symbol=BNBUSDT&side=SELL&limit=10');
        expect(res.body.fillVsPublicCoverage).toEqual({ fills: sel.length, covered: sel.filter((t) => artifact.fills[t.tradeId].bps !== null).length, lowerBound: true });
    });
});
