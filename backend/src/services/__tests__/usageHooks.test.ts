import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import crypto from 'crypto';
import request from 'supertest';
import mongoose from 'mongoose';
import { loadEnv } from '../../config/env';
import { createApp } from '../../app';
import { UsageCounter } from '../../models/UsageCounter';
import { ApiKey } from '../../models/ApiKey';
import { SyncJob } from '../../models/SyncJob';
import { User } from '../../models/User';
import { acquireSyncLock } from '../SyncJobService';
import { authenticateKey, createKey, apiKeyRateLimiter } from '../apiKeys';
import { issueTokenPair } from '../authService';
import { usageSummary } from '../usage';

loadEnv();
const app = createApp();

/**
 * Where the counters are written (hand values: each action below is done a known number of times, the counter reads exactly that):
 *   sync lock taken twice while the first still runs   -> 1 sync (the refused second one is not a sync)
 *   an API key used for 2 allowed calls and 1 refused  -> 2 apiKeyCall (a revoked key's call is not counted)
 *   one signed pack served                              -> 1 signedReport
 */
describe('usage counters are written where the use happens', () => {
    const acc = 'usage-hook-acct';
    let evId = '', evToken = '';
    const prevKey = process.env.EVIDENCE_SIGNING_KEY;
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await SyncJob.syncIndexes();
        const { privateKey } = crypto.generateKeyPairSync('ed25519');
        process.env.EVIDENCE_SIGNING_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
        const u = await User.create({ email: 'usage-hook@example.com', emailVerified: true });
        evId = u._id.toString(); evToken = (await issueTokenPair(evId)).accessToken;
    });
    beforeEach(async () => { await UsageCounter.deleteMany({}); await SyncJob.deleteMany({ accountId: acc }); await ApiKey.deleteMany({ userId: acc }); apiKeyRateLimiter.reset(); });
    afterAll(async () => {
        await UsageCounter.deleteMany({}); await SyncJob.deleteMany({ accountId: acc }); await ApiKey.deleteMany({ userId: acc });
        await User.deleteMany({ email: 'usage-hook@example.com' });
        if (prevKey === undefined) delete process.env.EVIDENCE_SIGNING_KEY; else process.env.EVIDENCE_SIGNING_KEY = prevKey;
        await mongoose.disconnect();
    });

    it('a sync that took the lock is one; a refused one is none', async () => {
        expect(await acquireSyncLock(acc, 365)).not.toBeNull();
        expect(await acquireSyncLock(acc, 365)).toBeNull();
        expect((await usageSummary(acc)).sync.total).toBe(1);
    });

    it('an allowed API key call is one; a revoked key counts nothing', async () => {
        const made = await createKey(acc, 'k', 30);
        if (!made.ok) throw new Error('key');
        expect((await authenticateKey(made.key, 'GET', '/api/audit/v2')).ok).toBe(true);
        expect((await authenticateKey(made.key, 'GET', '/api/audit/v2')).ok).toBe(true);
        await ApiKey.updateOne({ userId: acc }, { revokedAt: new Date() });
        expect((await authenticateKey(made.key, 'GET', '/api/audit/v2')).ok).toBe(false);
        expect((await usageSummary(acc)).apiKeyCall.total).toBe(2);
    });

    it('a signed pack served is one signed report', async () => {
        const r = await request(app).get('/api/evidence/pack').set('Authorization', `Bearer ${evToken}`);
        expect(r.status).toBe(200);
        expect((await usageSummary(evId)).signedReport.total).toBe(1);
    });
});
