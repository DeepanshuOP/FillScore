import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { PDFParse } from 'pdf-parse';
import { createApp } from '../../app';
import { Trade } from '../../models/Trade';
import { Audit } from '../../models/Audit';
import { perTradeFields } from '../audit';
import { loadEnv } from '../../config/env';
import { signAccessToken } from '../../utils/jwt';
import { signDownloadToken } from '../../utils/downloadToken';

// Review of the Order 2026-12-16 commits, findings 1 and 3: the F-01 fix did not reach the cost totals or the fee-drag averages.
// Account `acc-unpriced-totals`, three scored Binance fills of notional 100:
//   p  BTCUSDT  fee 0.1 USDT, feeUsd 0.1   -> fee $0.10, drag 0.1 / 100 x 10,000 = 10 bps
//   u  BTCUSDT  fee 0.00012 BNB, no feeUsd -> fee not measured, drag not measured
//   v  ETHUSDT  fee 0.2 USDT, feeUsd 0.2   -> fee $0.20, drag 0.2 / 100 x 10,000 = 20 bps
// With u: fee cost and total cost are not measured (1 fill), BTCUSDT's too; ETHUSDT keeps $0.20.
// Average drag over the fills that have one: (10 + 20) / 2 = 15 bps. Counting u as 0 gave (10 + 0 + 20) / 3 = 10 bps.
loadEnv();
const app = createApp();
const ACC = 'acc-unpriced-totals';
const PRICED = 'acc-priced-totals';
const auth = (id: string) => ({ Authorization: `Bearer ${signAccessToken({ userId: id })}` });
const fill = (accountId: string, tradeId: string, exchange: 'binance' | 'bybit', symbol: string, fee: number, feeAsset: string, feeUsd?: number, extra: Record<string, unknown> = {}) => ({
    userId: accountId, accountId, dataSource: 'real-user' as const, exchange, symbol, tradeId: `${accountId}-${tradeId}`, orderId: `o-${accountId}-${tradeId}`,
    side: 'BUY' as const, orderType: 'MARKET' as const, isMaker: false, executionPrice: 100, quantity: 1, notional: 100, fee, feeAsset,
    ...(feeUsd === undefined ? {} : { feeUsd }), executedAt: new Date('2024-02-01T10:00:00Z'), fillScore: 80, fillGrade: 'B', ...extra,
});
const audit = (accountId: string) => ({
    accountId, userId: accountId, dataSource: 'real-user', period: { start: new Date('2024-02-01'), end: new Date('2024-02-02') },
    exchange: 'binance', totalTrades: 3, totalNotional: 300, avgFillScore: 80, fillGrade: 'B', estimatedLossUSD: 1,
    breakdown: { avgSlippageBps: 25, avgFeeDragBps: 10, makerRatio: 0, bestHour: 10, worstHour: 10, bestSymbol: 'BTCUSDT', worstSymbol: 'BTCUSDT' },
    recommendations: [],
});

async function reportText(accountId: string): Promise<string> {
    const r = await request(app).get(`/api/audit/report?dl=${signDownloadToken(accountId, 'report')}`)
        .buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(r.status).toBe(200);
    const parser = new PDFParse({ data: new Uint8Array(r.body as Buffer) });
    const text = (await parser.getText()).text.replace(/\s+/g, ' ');
    await parser.destroy();
    return text;
}
async function clear() {
    await Trade.deleteMany({ accountId: { $in: [ACC, PRICED] } });
    await Audit.deleteMany({ accountId: { $in: [ACC, PRICED] } });
}

describe('cost totals and fee-drag averages with a fee that could not be priced', () => {
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await clear();
        // `feeDragBps: 0` on u is what earlier audit runs stored for it.
        await Trade.create([fill(ACC, 'p', 'binance', 'BTCUSDT', 0.1, 'USDT', 0.1, { feeDragBps: 10 }), fill(ACC, 'u', 'binance', 'BTCUSDT', 0.00012, 'BNB', undefined, { feeDragBps: 0 }), fill(ACC, 'v', 'binance', 'ETHUSDT', 0.2, 'USDT', 0.2, { feeDragBps: 20 })]);
        await Trade.create([fill(PRICED, 'p', 'binance', 'BTCUSDT', 0.1, 'USDT', 0.1), fill(PRICED, 'v', 'binance', 'ETHUSDT', 0.2, 'USDT', 0.2)]);
        await Audit.create([audit(ACC), audit(PRICED)]);
    });
    afterAll(clear);

    it('GET /api/attribution serves fee cost and total cost as null, with the count', async () => {
        const r = await request(app).get('/api/attribution').set(auth(ACC));
        expect(r.status).toBe(200);
        expect(r.body).toMatchObject({ feeCost: null, totalCost: null, feesUnpriced: 1 });
    });

    it('GET /api/attribution does the same per symbol, and a fully priced symbol keeps its fee cost', async () => {
        const r = await request(app).get('/api/attribution').set(auth(ACC));
        expect(r.body.bySymbol.BTCUSDT).toMatchObject({ feeCost: null, totalCost: null, feesUnpriced: 1, tradeCount: 2 });
        expect(r.body.bySymbol.ETHUSDT).toMatchObject({ feeCost: 0.2, feesUnpriced: 0, tradeCount: 1 });
        expect(typeof r.body.bySymbol.ETHUSDT.totalCost).toBe('number');
    });

    it('GET /api/attribution with every fee priced: 0.10 + 0.20 = 0.30', async () => {
        const r = await request(app).get('/api/attribution').set(auth(PRICED));
        expect(r.body).toMatchObject({ feeCost: 0.3, feesUnpriced: 0 });
        expect(typeof r.body.totalCost).toBe('number');
    });

    it('the PDF prints insufficient data for the fee cost and the total, with the count, and no dollar figure for either', async () => {
        const text = await reportText(ACC);
        expect(text).toContain('Fee cost : insufficient data (1 fill has a fee with no USD price)');
        expect(text).toContain('TOTAL COST : insufficient data');
        expect(text).not.toMatch(/Fee cost : \$/);
        expect(text).not.toMatch(/TOTAL COST : \$/);
    }, 30000);

    it('the PDF with every fee priced prints the fee cost as before', async () => {
        const text = await reportText(PRICED);
        expect(text).toContain('Fee cost : $0.30');
        expect(text).toMatch(/TOTAL COST : \$/);
    }, 30000);

    it('GET /api/audit/analytics/exchange-comparison averages fee drag over the priced fills: 15 bps, not 10', async () => {
        const r = await request(app).get('/api/audit/analytics/exchange-comparison').set(auth(ACC));
        expect(r.status).toBe(200);
        const binance = r.body.exchanges.find((e: { exchange: string }) => e.exchange === 'binance');
        expect(binance.avgFeeDragBps).toBeCloseTo(15, 9);
    });

    it('GET /api/audit/trades serves feeDragBps null for the unpriced fill, whatever an earlier run stored', async () => {
        const r = await request(app).get('/api/audit/trades?limit=10').set(auth(ACC));
        expect(r.status).toBe(200);
        const drag = (id: string) => r.body.trades.find((t: { tradeId: string }) => t.tradeId === `${ACC}-${id}`).feeDragBps;
        expect(drag('u')).toBeNull();
        expect(drag('p')).toBe(10);
    });

    it('a new audit run stores feeDragBps null for an unpriced fill, not 0', () => {
        const base = { executionPrice: 100, arrivalPriceProxy: 100, side: 'BUY', notional: 100, executedAt: new Date('2024-02-01T10:00:00Z') };
        expect(perTradeFields({ ...base, fee: 0.00012, feeAsset: 'BNB' } as any).feeDragBps).toBeNull();
        expect(perTradeFields({ ...base, fee: 0.1, feeAsset: 'USDT', feeUsd: 0.1 } as any).feeDragBps).toBeCloseTo(10, 9);
        expect(perTradeFields({ ...base, fee: 0, feeAsset: 'BNB' } as any).feeDragBps).toBe(0);
    });
});
