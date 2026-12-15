import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { createApp } from '../../app';
import { Trade } from '../../models/Trade';
import { loadEnv } from '../../config/env';
import { signAccessToken } from '../../utils/jwt';
import { signDownloadToken } from '../../utils/downloadToken';

// Audit 2026-12, F-01 and F-06: a fee that could not be priced is "not measured", never $0, and a CSV text cell is quoted.
// Account `acc-unpriced` has three fills:
//   p  BTCUSDT  fee 0.1 USDT, feeUsd 0.1          -> fee 0.1
//   u  BTCUSDT  fee 0.00012 BNB, NO feeUsd        -> fee not measured (null / empty cell), NOT 0
//   v  ETHUSDT  fee 0.2 USDT, feeUsd 0.2          -> fee 0.2
// Per symbol (analytics): BTCUSDT has one unpriced fill so its total is not a total: totalFees null, feesUnpriced 1.
//   ETHUSDT: totalFees 0.2 (one priced fill), feesUnpriced 0.
// A fourth fill `=HYP,ERLINK` has a trade id that is a formula and holds a comma; the CSV must quote it and neutralise the formula:
//   the cell is "'=HYP,ERLINK" (a leading apostrophe inside quotes), so one row stays one row of 16 cells.
loadEnv();
const app = createApp();
const ACC = 'acc-unpriced';
const auth = { Authorization: `Bearer ${signAccessToken({ userId: ACC })}` };
const base = (tradeId: string, symbol: string, executedAt: string, fee: number, feeAsset: string, feeUsd?: number) => ({
    userId: ACC, accountId: ACC, dataSource: 'real-user' as const, exchange: 'binance' as const, symbol, tradeId, orderId: `o-${tradeId}`,
    side: 'BUY' as const, orderType: 'MARKET' as const, isMaker: false, executionPrice: 100, quantity: 1, notional: 100, fee, feeAsset,
    ...(feeUsd === undefined ? {} : { feeUsd }), executedAt: new Date(executedAt), fillScore: 80, fillGrade: 'B',
});

describe('an unpriced fee is not measured, never $0 (audit F-01, F-06)', () => {
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Trade.deleteMany({ accountId: ACC });
        await Trade.create(base('p', 'BTCUSDT', '2024-02-01T10:00:00Z', 0.1, 'USDT', 0.1));
        await Trade.create(base('u', 'BTCUSDT', '2024-02-01T11:00:00Z', 0.00012, 'BNB'));
        await Trade.create(base('v', 'ETHUSDT', '2024-02-01T12:00:00Z', 0.2, 'USDT', 0.2));
        await Trade.create(base('=HYP,ERLINK', 'ETHUSDT', '2024-02-01T13:00:00Z', 0.2, 'USDT', 0.2));
    });
    afterAll(async () => { await Trade.deleteMany({ accountId: ACC }); });

    it('GET /audit/trades serves feePaid null for the unpriced fill and the priced value for the others', async () => {
        const r = await request(app).get('/api/audit/trades?limit=10').set(auth);
        expect(r.status).toBe(200);
        const fee = (id: string) => r.body.trades.find((t: { tradeId: string }) => t.tradeId === id).feePaid;
        expect(fee('p')).toBe(0.1);
        expect(fee('u')).toBeNull();
        expect(fee('v')).toBe(0.2);
    });

    it('GET /audit/analytics: a symbol with an unpriced fill has totalFees null and counts it; a fully priced symbol keeps its total', async () => {
        const r = await request(app).get('/api/audit/analytics').set(auth);
        expect(r.status).toBe(200);
        const sym = (s: string) => r.body.symbolBreakdown.find((x: { symbol: string }) => x.symbol === s);
        expect(sym('BTCUSDT').totalFees).toBeNull();
        expect(sym('BTCUSDT').feesUnpriced).toBe(1);
        // 0.2 + 0.2 = 0.4 for ETHUSDT (two priced fills: v and the formula-id fill)
        expect(sym('ETHUSDT').totalFees).toBeCloseTo(0.4, 12);
        expect(sym('ETHUSDT').feesUnpriced).toBe(0);
    });

    it('GET /audit/analytics: an hour or weekday cell with no fills has avgScore null, not 0 (audit F-09)', async () => {
        const r = await request(app).get('/api/audit/analytics').set(auth);
        // 2024-02-01 is a Thursday (getUTCDay 4). Fills at 10:00 (p, score 80), 11:00 (u, 80), 12:00 (v, 80), 13:00 (formula id, 80).
        const cell = (d: number, h: number) => r.body.heatmapData.find((c: { day: number; hour: number }) => c.day === d && c.hour === h);
        expect(cell(4, 10)).toEqual({ day: 4, hour: 10, count: 1, avgScore: 80 });
        expect(cell(4, 9)).toEqual({ day: 4, hour: 9, count: 0, avgScore: null });
        expect(cell(0, 0)).toEqual({ day: 0, hour: 0, count: 0, avgScore: null });
        const hour = (h: number) => r.body.hourlyScores.find((c: { hour: number }) => c.hour === h);
        if (hour(3)) expect(hour(3).avgScore).toBeNull();
        expect(hour(10)).toEqual({ hour: 10, avgScore: 80, count: 1 });
    });

    it('the CSV leaves the fee cell empty for the unpriced fill, and quotes a text cell that holds a comma or starts with a formula sign', async () => {
        const token = signDownloadToken(ACC, 'export');
        const r = await request(app).get(`/api/audit/trades/export?dl=${token}`);
        expect(r.status).toBe(200);
        const lines = r.text.split('\n');
        const rowOf = (id: string) => lines.find((l) => l.startsWith(id + ','))!;
        // columns: Trade ID,Date,Time,Symbol,Exchange,Side,Order Type,Notional,Price,Fee,... -> index 9 is the fee
        expect(rowOf('u').split(',')[9]).toBe('');
        expect(rowOf('p').split(',')[9]).toBe('0.1');
        expect(lines.some((l) => l.startsWith('"\'=HYP,ERLINK",2024-02-01,13:00:00,ETHUSDT,'))).toBe(true);
        expect(lines.some((l) => l.startsWith('=HYP'))).toBe(false);
    });
});
