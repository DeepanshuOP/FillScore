import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { loadEnv } from '../../config/env';
import { UsageCounter } from '../../models/UsageCounter';
import { recordUsage, usageSummary } from '../usage';

loadEnv();

/**
 * Hand values (the server counts; nothing here estimates):
 *  account A, kind 'sync':  3 on 2026-12-03, 2 on 2026-12-01, 4 on 2026-11-30
 *    asked on 2026-12-03:   today = 3, this month (December) = 3 + 2 = 5, all time = 3 + 2 + 4 = 9
 *  account B, kind 'sync':  7 on 2026-12-03: must never appear in A's counts.
 */
const at = (iso: string) => new Date(`${iso}T10:00:00Z`);

describe('usage counters', () => {
    beforeAll(async () => { await mongoose.connect(process.env.MONGODB_URI!); await UsageCounter.syncIndexes(); });
    beforeEach(async () => { await UsageCounter.deleteMany({ accountId: /^usage-test-/ }); });
    afterAll(async () => { await UsageCounter.deleteMany({ accountId: /^usage-test-/ }); await mongoose.disconnect(); });

    const times = async (acc: string, kind: any, n: number, day: string) => { for (let i = 0; i < n; i++) await recordUsage(acc, kind, at(day)); };

    it('counts today, this month and all time, per kind, by the UTC day', async () => {
        await times('usage-test-A', 'sync', 3, '2026-12-03');
        await times('usage-test-A', 'sync', 2, '2026-12-01');
        await times('usage-test-A', 'sync', 4, '2026-11-30');
        await times('usage-test-A', 'signedReport', 1, '2026-12-02');
        const s = await usageSummary('usage-test-A', at('2026-12-03'));
        expect(s.sync).toEqual({ today: 3, month: 5, total: 9 });
        expect(s.signedReport).toEqual({ today: 0, month: 1, total: 1 });
        expect(s.apiKeyCall).toEqual({ today: 0, month: 0, total: 0 });
        expect(s.exportCheck).toEqual({ today: 0, month: 0, total: 0 });
    });

    it("never counts another account's use", async () => {
        await times('usage-test-A', 'sync', 1, '2026-12-03');
        await times('usage-test-B', 'sync', 7, '2026-12-03');
        expect((await usageSummary('usage-test-A', at('2026-12-03'))).sync).toEqual({ today: 1, month: 1, total: 1 });
        expect((await usageSummary('usage-test-B', at('2026-12-03'))).sync).toEqual({ today: 7, month: 7, total: 7 });
    });

    it('never throws and never counts a demo account', async () => {
        await expect(recordUsage('demo-moderate', 'sync', at('2026-12-03'))).resolves.toBeUndefined();
        expect(await UsageCounter.countDocuments({ accountId: 'demo-moderate' })).toBe(0);
    });
});
