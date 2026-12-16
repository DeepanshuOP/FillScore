import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { PDFParse } from 'pdf-parse';
import { createApp } from '../../app';
import { Trade } from '../../models/Trade';
import { Audit } from '../../models/Audit';
import { ApiKey } from '../../models/ApiKey';
import { ExchangeConnection } from '../../models/ExchangeConnection';
import { loadEnv } from '../../config/env';
import { signAccessToken } from '../../utils/jwt';
import { signDownloadToken } from '../../utils/downloadToken';
import { apiKeyRateLimiter, createKey, scopeForPath } from '../../services/apiKeys';

// F10: GET /api/audit/coverage and the coverage section of the PDF, counted by the database from a hand-built fixture.
//
// Account `acc-coverage`, 31 fills stored:
//   binance BTCUSDT  22  measurement with unmeasuredReason null   2024-02-01 00:00 .. 00:21 (one a minute)
//   binance ETHUSDT   3  "no fresh print within 5000 ms before the fill"   2024-02-02 10:00 .. 10:02
//   binance ETHUSDT   1  "another stored reason"                  2024-02-02 11:00
//   binance SOLUSDT   2  one with no measurement field, one with measurement null   2024-02-03 12:00, 12:01
//   bybit   BTCUSDT   2  one with the venue reason, one with no measurement         2024-02-10 08:00, 08:01
//   okx     BNBUSDT   1  no measurement                           2024-03-05 09:30:15.250
// -> imported 31; Binance 28; measured 22; not measured 3 + 1; awaiting 2; share 22/28 -> 78.6; Bybit 2 and OKX 1 stored, not measured.
// Account `acc-coverage-other` has 7 measured fills that must never be counted above.
loadEnv();
const app = createApp();
const ACC = 'acc-coverage';
const OTHER = 'acc-coverage-other';
const ALL = [ACC, OTHER];
const NO_PRINT = 'no fresh print within 5000 ms before the fill';
const VENUE_REASON = 'no public prints for this venue in this measurement version';
const auth = (id: string) => ({ Authorization: `Bearer ${signAccessToken({ userId: id })}` });
let seq = 0;
const fill = (accountId: string, exchange: string, symbol: string, at: string, measurement?: Record<string, unknown> | null) => ({
    userId: accountId, accountId, dataSource: 'real-user', exchange, symbol, tradeId: `cov-${++seq}`, orderId: `o-cov-${seq}`,
    side: 'BUY', orderType: 'MARKET', isMaker: false, executionPrice: 100, quantity: 1, notional: 100, fee: 0.1, feeAsset: 'USDT', feeUsd: 0.1,
    executedAt: new Date(at), ...(measurement === undefined ? {} : { measurement }),
});
const ok = { version: '1.0.0', unmeasuredReason: null };
const not = (reason: string) => ({ version: '1.0.0', unmeasuredReason: reason });
const minute = (i: number) => `2024-02-01T00:${String(i).padStart(2, '0')}:00.000Z`;

const EXPECTED = {
    dataSource: 'real-user',
    fillsImported: 31,
    window: { first: '2024-02-01T00:00:00.000Z', last: '2024-03-05T09:30:15.250Z' },
    symbols: ['BNBUSDT', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
    venues: [
        { exchange: 'binance', fills: 28, status: 'measured against public trades' },
        { exchange: 'bybit', fills: 2, status: 'stored, not measured' },
        { exchange: 'okx', fills: 1, status: 'stored, not measured' },
    ],
    measurement: {
        state: 'measured', minimumFills: 20, fillsOnMeasuredVenues: 28, measured: 22, awaiting: 2,
        notMeasured: [{ reason: NO_PRINT, fills: 3 }, { reason: 'another stored reason', fills: 1 }],
        measuredSharePct: 78.6, note: '22 of 28 fills on measured venues were measured against public trades.',
    },
    historyLimits: [
        { exchange: 'binance', text: 'Binance answers fill history per symbol, in windows of at most 24 hours. The lookback chosen for this connection is the last 90 days.',
          source: 'https://developers.binance.com/docs/binance-spot-api-docs/rest-api/account-endpoints' },
        { exchange: 'bybit', text: 'Bybit answers fill history in windows of at most 7 days per query. A sync reads at most the last 30 days of Bybit fills, for BTCUSDT, ETHUSDT, BNBUSDT, SOLUSDT.',
          source: 'https://bybit-exchange.github.io/docs/v5/order/execution' },
        { exchange: 'okx', text: 'OKX answers fill history for the last 3 months. A sync reads at most the last 30 days of OKX fills, for BTCUSDT, ETHUSDT, BNBUSDT, SOLUSDT.',
          source: 'https://app.okx.com/docs-v5/en/' },
    ],
};

async function clear() {
    await Trade.deleteMany({ accountId: { $in: ALL } });
    await Audit.deleteMany({ accountId: { $in: ALL } });
    await ExchangeConnection.deleteMany({ accountId: { $in: ALL } });
    await ApiKey.deleteMany({ userId: { $in: ALL } });
}

describe('GET /api/audit/coverage', () => {
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await clear();
        // Inserted through the driver: `measurement` is owned by the ml-service and a fixture must be able to leave it out or set it to null.
        await Trade.collection.insertMany([
            ...Array.from({ length: 22 }, (_, i) => fill(ACC, 'binance', 'BTCUSDT', minute(i), ok)),
            ...[0, 1, 2].map((i) => fill(ACC, 'binance', 'ETHUSDT', `2024-02-02T10:0${i}:00.000Z`, not(NO_PRINT))),
            fill(ACC, 'binance', 'ETHUSDT', '2024-02-02T11:00:00.000Z', not('another stored reason')),
            fill(ACC, 'binance', 'SOLUSDT', '2024-02-03T12:00:00.000Z'),
            fill(ACC, 'binance', 'SOLUSDT', '2024-02-03T12:01:00.000Z', null),
            fill(ACC, 'bybit', 'BTCUSDT', '2024-02-10T08:00:00.000Z', not(VENUE_REASON)),
            fill(ACC, 'bybit', 'BTCUSDT', '2024-02-10T08:01:00.000Z'),
            fill(ACC, 'okx', 'BNBUSDT', '2024-03-05T09:30:15.250Z'),
            ...Array.from({ length: 7 }, (_, i) => fill(OTHER, 'binance', 'XRPUSDT', minute(i), ok)),
        ] as any);
        await ExchangeConnection.collection.insertMany([
            { accountId: ACC, exchange: 'binance', lookbackDays: 90 },
            { accountId: ACC, exchange: 'bybit', lookbackDays: 365 },
            { accountId: ACC, exchange: 'okx' },
            { accountId: OTHER, exchange: 'binance', lookbackDays: 30 },
        ] as any);
    });
    afterEach(() => { apiKeyRateLimiter.reset(); });
    afterAll(clear);

    it('serves exactly the hand-counted statement of the signed-in account', async () => {
        const r = await request(app).get('/api/audit/coverage').set(auth(ACC));
        expect(r.status).toBe(200);
        expect(r.body).toEqual(EXPECTED);
    });

    it('counts only the caller\'s own fills and connections', async () => {
        const r = await request(app).get('/api/audit/coverage').set(auth(OTHER));
        expect(r.status).toBe(200);
        expect(r.body.fillsImported).toBe(7);
        expect(r.body.symbols).toEqual(['XRPUSDT']);
        expect(r.body.historyLimits.map((l: { exchange: string }) => l.exchange)).toEqual(['binance']);
    });

    it('under the minimum sample it says insufficient data and serves no share', async () => {
        const r = await request(app).get('/api/audit/coverage').set(auth(OTHER));
        expect(r.body.measurement).toMatchObject({ state: 'insufficient', measured: 7, measuredSharePct: null, note: 'Insufficient data: 7 fills were measured; the minimum sample is 20.' });
    });

    it('refuses a request with no token, and another account named in the address', async () => {
        expect((await request(app).get('/api/audit/coverage')).status).toBe(401);
        expect((await request(app).get(`/api/audit/coverage?userId=${ACC}`)).status).toBe(403);
    });

    it('a demo account is served as synthetic, with no per-fill measurement counts', async () => {
        const r = await request(app).get('/api/audit/coverage?userId=demo-moderate');
        expect(r.status).toBe(200);
        expect(r.body.dataSource).toBe('synthetic-demo');
        expect(r.body.measurement).toMatchObject({ state: 'not-computed', measured: null, awaiting: null, notMeasured: [], measuredSharePct: null });
        expect(r.body.historyLimits).toEqual([]);
    });

    it('needs the read:score scope when called with an API key', async () => {
        expect(scopeForPath('/api/audit/coverage')).toBe('read:score');
        const score = await createKey(ACC, 'score', 1, ['read:score']);
        const fills = await createKey(ACC, 'fills', 1, ['read:fills']);
        if (!score.ok || !fills.ok) throw new Error('could not create the keys');
        const allowed = await request(app).get('/api/audit/coverage').set({ Authorization: `Bearer ${score.key}` });
        expect(allowed.status).toBe(200);
        expect(allowed.body).toEqual(EXPECTED);
        const refused = await request(app).get('/api/audit/coverage').set({ Authorization: `Bearer ${fills.key}` });
        expect(refused.status).toBe(403);
        expect(refused.body).toMatchObject({ error: 'api_key_scope', requiredScope: 'read:score' });
    });

    it('the PDF report prints the same counts in a coverage section', async () => {
        await Audit.create({
            accountId: ACC, userId: ACC, dataSource: 'real-user', period: { start: new Date('2024-02-01'), end: new Date('2024-03-05') },
            exchange: 'binance', totalTrades: 31, totalNotional: 3100, avgFillScore: 80, fillGrade: 'B', estimatedLossUSD: 1,
            breakdown: { avgSlippageBps: 25, avgFeeDragBps: 10, makerRatio: 0, bestHour: 10, worstHour: 10, bestSymbol: 'BTCUSDT', worstSymbol: 'BTCUSDT' },
            recommendations: [],
        });
        const r = await request(app).get(`/api/audit/report?dl=${signDownloadToken(ACC, 'report')}`)
            .buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
        expect(r.status).toBe(200);
        const parser = new PDFParse({ data: new Uint8Array(r.body as Buffer) });
        const text = (await parser.getText()).text.replace(/\s+/g, ' ');
        await parser.destroy();
        expect(text).toContain('COVERAGE AND GAPS');
        for (const line of [
            'Fills imported: 31', 'Window: 2024-02-01 00:00 UTC to 2024-03-05 09:30 UTC', 'Symbols: BNBUSDT, BTCUSDT, ETHUSDT, SOLUSDT',
            '22 of 28 fills on measured venues were measured against public trades.',
            `Not measured, ${NO_PRINT}: 3`, 'Not measured, another stored reason: 1', 'Awaiting measurement: 2',
            'binance: 28 fills, measured against public trades', 'bybit: 2 fills, stored, not measured', 'okx: 1 fill, stored, not measured',
            ...EXPECTED.historyLimits.map((l) => l.text),
        ]) expect(text, line).toContain(line);
    }, 30000);
});
