import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { PDFParse } from 'pdf-parse';
import { createApp } from '../../app';
import { Trade } from '../../models/Trade';
import { Audit } from '../../models/Audit';
import { loadEnv } from '../../config/env';
import { signAccessToken } from '../../utils/jwt';
import { signDownloadToken } from '../../utils/downloadToken';

// Audit 2026-12, F-11 (owner's decision of 2026-12-17): the frozen v1 recommendation text counts a fee that could not be priced as $0.
// The text stays as it is; where it is shown, a note says so, with a count served by the API.
//
// Account `acc-v1-note`, hand count of the fills the v1 text reads (fills with a stored fillScore) whose non-zero fee has no USD price:
//   p   fee 0.1     USDT  feeUsd 0.1   scored    -> priced                                 not counted
//   q   fee 0.0002  BNB   feeUsd 0.12  scored    -> priced                                 not counted
//   z   fee 0       BNB   no feeUsd    scored    -> a zero fee is $0 in any asset          not counted
//   u1  fee 0.00012 BNB   no feeUsd    scored    -> could not be priced                    counted
//   u2  fee 0.0003  BNB   no feeUsd    scored    -> could not be priced                    counted
//   n   fee 0.0005  BNB   no feeUsd    NOT scored-> the v1 text never read this fill       not counted
//   o   fee 0.0005  BNB   no feeUsd    scored, another account                             not counted
// So feesUnpriced = 2.
loadEnv();
const app = createApp();
const ACC = 'acc-v1-note';
const OTHER = 'acc-v1-note-other';
const auth = { Authorization: `Bearer ${signAccessToken({ userId: ACC })}` };
const fill = (accountId: string, tradeId: string, fee: number, feeAsset: string, feeUsd?: number, scored = true) => ({
    userId: accountId, accountId, dataSource: 'real-user' as const, exchange: 'binance' as const, symbol: 'BTCUSDT', tradeId, orderId: `o-${tradeId}`,
    side: 'BUY' as const, orderType: 'MARKET' as const, isMaker: false, executionPrice: 100, quantity: 1, notional: 100, fee, feeAsset,
    ...(feeUsd === undefined ? {} : { feeUsd }), executedAt: new Date('2024-02-01T10:00:00Z'), ...(scored ? { fillScore: 80, fillGrade: 'B' } : {}),
});
const V1_LINE = 'Your average arrival slippage of 25.0 bps over this period.';
const audit = (recommendations: string[]) => ({
    accountId: ACC, userId: ACC, dataSource: 'real-user' as const, period: { start: new Date('2024-02-01'), end: new Date('2024-02-02') },
    exchange: 'binance', totalTrades: 5, totalNotional: 500, avgFillScore: 80, fillGrade: 'B', estimatedLossUSD: 1,
    breakdown: { avgSlippageBps: 25, avgFeeDragBps: 10, makerRatio: 0, bestHour: 10, worstHour: 10, bestSymbol: 'BTCUSDT', worstSymbol: 'BTCUSDT' },
    recommendations,
});

async function reportText(): Promise<string> {
    const r = await request(app).get(`/api/audit/report?dl=${signDownloadToken(ACC, 'report')}`)
        .buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(r.status).toBe(200);
    const parser = new PDFParse({ data: new Uint8Array(r.body as Buffer) });
    const text = (await parser.getText()).text;
    await parser.destroy();
    return text.replace(/\s+/g, ' ');
}

describe('the v1 recommendation text states how many fees it counted as $0 (audit F-11)', () => {
    beforeAll(async () => { await mongoose.connect(process.env.MONGODB_URI!); });
    beforeEach(async () => {
        await Trade.deleteMany({ accountId: { $in: [ACC, OTHER] } });
        await Audit.deleteMany({ accountId: ACC });
        await Trade.create([
            fill(ACC, 'p', 0.1, 'USDT', 0.1), fill(ACC, 'q', 0.0002, 'BNB', 0.12), fill(ACC, 'z', 0, 'BNB'),
            fill(ACC, 'u1', 0.00012, 'BNB'), fill(ACC, 'u2', 0.0003, 'BNB'), fill(ACC, 'n', 0.0005, 'BNB', undefined, false),
            fill(OTHER, 'o', 0.0005, 'BNB'),
        ]);
        await Audit.create(audit([V1_LINE]));
    });
    afterAll(async () => {
        await Trade.deleteMany({ accountId: { $in: [ACC, OTHER] } });
        await Audit.deleteMany({ accountId: ACC });
    });

    it('GET /audit serves feesUnpriced 2 beside the stored text, and leaves the text as stored', async () => {
        const r = await request(app).get('/api/audit').set(auth);
        expect(r.status).toBe(200);
        expect(r.body.feesUnpriced).toBe(2);
        expect(r.body.recommendations).toEqual([V1_LINE]);
    });

    it('GET /audit/score serves the same count', async () => {
        const r = await request(app).get('/api/audit/score').set(auth);
        expect(r.status).toBe(200);
        expect(r.body.feesUnpriced).toBe(2);
    });

    it('serves 0 once every fee the text read has a USD price', async () => {
        await Trade.updateMany({ accountId: ACC, tradeId: { $in: ['u1', 'u2'] } }, { $set: { feeUsd: 0.07 } });
        const r = await request(app).get('/api/audit/score').set(auth);
        expect(r.body.feesUnpriced).toBe(0);
    });

    it('the PDF prints the note with the count above the v1 line', async () => {
        const t = await reportText();
        const note = t.indexOf('Fees on 2 fills could not be priced; this v1 text counts them as $0 (v1 is frozen).');
        expect(note).toBeGreaterThan(-1);
        expect(t.indexOf('Your average arrival slippage of 25.0 bps')).toBeGreaterThan(note);
    }, 30000);

    it('the PDF says "1 fill" and "it" for one fill', async () => {
        await Trade.updateOne({ accountId: ACC, tradeId: 'u2' }, { $set: { feeUsd: 0.18 } });
        expect(await reportText()).toContain('Fees on 1 fill could not be priced; this v1 text counts it as $0 (v1 is frozen).');
    }, 30000);

    it('the PDF prints no note when every fee was priced', async () => {
        await Trade.updateMany({ accountId: ACC, tradeId: { $in: ['u1', 'u2'] } }, { $set: { feeUsd: 0.07 } });
        const t = await reportText();
        expect(t).toContain('Your average arrival slippage of 25.0 bps');
        expect(t).not.toContain('could not be priced');
    }, 30000);

    it('the PDF prints no note when there is no v1 text to qualify', async () => {
        await Audit.updateOne({ accountId: ACC }, { $set: { recommendations: [] } });
        expect(await reportText()).not.toContain('could not be priced');
    }, 30000);
});
