import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { loadEnv } from '../../config/env';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { UsageCounter } from '../../models/UsageCounter';

loadEnv();
const app = createApp();

/**
 * GET /api/account/usage: the server's counts for the signed-in account, per kind, today and this month (UTC) and the month's name.
 * Hand values, asked on 2026-12-03:
 *   syncs:           3 on 12-03, 2 on 12-01, 4 on 11-30 -> today 3, this month 5 (November's 4 are not in it)
 *   signed reports:  1 on 12-02                          -> today 0, this month 1
 *   API key calls:   10 on 12-03, 5 on 12-03 of another account -> 10 (the other account's 5 are never in it)
 *   checked exports: none                                -> 0, 0 (a count of zero is a measured zero here: the server counts every one)
 */
describe('GET /api/account/usage', () => {
    let token: string; let userId: string; let other: string;
    const get = (t = token) => request(app).get('/api/account/usage').set('Authorization', `Bearer ${t}`);
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        userId = (await User.create({ email: `test_usage_${Date.now()}@example.com`, passwordHash: 'x' }))._id.toString();
        other = (await User.create({ email: `test_usage_o_${Date.now()}@example.com`, passwordHash: 'x' }))._id.toString();
        token = jwt.sign({ userId, typ: 'access' }, process.env.JWT_ACCESS_SECRET || 'test1', { expiresIn: '15m' });
    });
    beforeEach(async () => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-03T10:00:00Z')); await UsageCounter.deleteMany({ accountId: { $in: [userId, other] } }); });
    afterEach(() => { vi.useRealTimers(); });
    afterAll(async () => { await UsageCounter.deleteMany({ accountId: { $in: [userId, other] } }); await User.deleteMany({ email: /^test_usage_/ }); await mongoose.disconnect(); });
    const seed = (accountId: string, kind: string, day: string, count: number) => UsageCounter.create({ accountId, kind, day, count });

    it('needs a signed-in account', async () => {
        expect((await request(app).get('/api/account/usage')).status).toBe(401);
    });

    it("serves today's and this month's counts per kind, as the server counted them", async () => {
        await seed(userId, 'sync', '2026-12-03', 3); await seed(userId, 'sync', '2026-12-01', 2); await seed(userId, 'sync', '2026-11-30', 4);
        await seed(userId, 'signedReport', '2026-12-02', 1);
        await seed(userId, 'apiKeyCall', '2026-12-03', 10); await seed(other, 'apiKeyCall', '2026-12-03', 5);
        const r = await get();
        expect(r.status).toBe(200);
        expect(r.body).toEqual({
            asOf: '2026-12-03T10:00:00.000Z', month: '2026-12',
            syncs: { today: 3, month: 5 }, signedReports: { today: 0, month: 1 }, apiKeyCalls: { today: 10, month: 10 }, exportChecks: { today: 0, month: 0 },
        });
    });
});
