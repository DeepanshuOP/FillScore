import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { createApp } from '../../app';
import { Trade } from '../../models/Trade';
import { Audit } from '../../models/Audit';
import { loadEnv } from '../../config/env';
import { signAccessToken } from '../../utils/jwt';
import { signDownloadToken } from '../../utils/downloadToken';

vi.mock('../../services/passwordResetService', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../services/passwordResetService')>()),
    requestPasswordReset: () => { throw new TypeError('connect mongodb://user:pass@host failed'); },
}));

// Review of the Order 2026-12-16 commits, findings 14 and 15: fixes F-06, F-07, F-09, F-12 and F-02 were tested through a helper or a
// conditional assertion, or not at all. Each test here goes through the route (or the entry file) that carries the fix.
loadEnv();
const app = createApp();
const ACC = 'acc-point-of-use';

describe('audit fixes, at the place they are used', () => {
    let auditId: unknown;
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Trade.deleteMany({ accountId: ACC });
        // Raw insert: no notional and no executionPrice, as in a fill whose amounts were never recorded.
        await Trade.collection.insertOne({
            userId: ACC, accountId: ACC, dataSource: 'real-user', exchange: 'binance', symbol: 'BTCUSDT', tradeId: 'bare', orderId: 'o-bare',
            side: 'BUY', orderType: 'MARKET', isMaker: false, fee: 0.1, feeAsset: 'USDT', feeUsd: 0.1, executedAt: new Date('2024-02-01T10:00:00Z'), fillScore: 80,
        });
        const a = await Audit.create({
            accountId: 'demo-disciplined', userId: 'demo-disciplined', dataSource: 'synthetic-demo',
            period: { start: new Date('2024-02-01T00:30:00Z'), end: new Date('2024-02-29T23:30:00Z') },
            exchange: 'binance', totalTrades: 1, totalNotional: 100, avgFillScore: 80, fillGrade: 'B', estimatedLossUSD: 1,
            breakdown: { avgSlippageBps: 25, avgFeeDragBps: 10, makerRatio: 0, bestHour: 10, worstHour: 10, bestSymbol: 'BTCUSDT', worstSymbol: 'BTCUSDT' },
            recommendations: [],
        });
        auditId = a._id;
    });
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
    afterAll(async () => {
        await Trade.deleteMany({ accountId: ACC });
        await Audit.deleteOne({ _id: auditId });
    });

    it('F-06: the CSV leaves the notional and price cells empty for a fill that has neither', async () => {
        const r = await request(app).get(`/api/audit/trades/export?dl=${signDownloadToken(ACC, 'export')}`);
        expect(r.status).toBe(200);
        const cells = r.text.split('\n').find((l) => l.startsWith('bare,'))!.split(',');
        expect([cells[7], cells[8]]).toEqual(['', '']);
    });

    it('F-09: an hour with no fills is served with avgScore null and count 0', async () => {
        const r = await request(app).get('/api/audit/analytics').set({ Authorization: `Bearer ${signAccessToken({ userId: ACC })}` });
        expect(r.status).toBe(200);
        expect(r.body.hourlyScores.find((h: { hour: number }) => h.hour === 3)).toEqual({ hour: 3, avgScore: null, count: 0 });
    });

    // 2024-02-01 00:30 UTC is still 31 January in Los Angeles: the old code, which used the host's zone, served "Jan 31 - Feb 29, 2024".
    it('F-07: the share card names the period in UTC on a host west of UTC', async () => {
        vi.stubEnv('TZ', 'America/Los_Angeles');
        const r = await request(app).get('/api/audit/share/demo-disciplined');
        expect(r.status).toBe(200);
        expect(r.body.period).toBe('Feb 1 - Feb 29, 2024');
    });

    it('F-12: a failure in forgot-password answers 200 and is logged by name only', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r = await request(app).post('/api/auth/forgot-password').send({ email: 'someone@example.com' });
        expect(r.status).toBe(200);
        expect(log).toHaveBeenCalledWith('[auth] forgot-password failed', 'TypeError');
        expect(JSON.stringify(log.mock.calls)).not.toContain('mongodb://');
    });

    it('F-02: the server entry file installs the unhandled-rejection handler', () => {
        const entry = fs.readFileSync(path.resolve(__dirname, '../../index.ts'), 'utf8');
        expect(entry).toMatch(/^installProcessHandlers\(\);/m);
    });
});
