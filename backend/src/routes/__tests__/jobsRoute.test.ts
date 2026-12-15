import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import passport from 'passport';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { loadEnv } from '../../config/env';
import { setupSecurity } from '../../middleware/security';
import { onboardingRouter } from '../onboarding';
import { jobsRouter } from '../jobs';
import { User } from '../../models/User';
import { SyncJob } from '../../models/SyncJob';
import { Job } from '../../models/Job';
import { ExchangeConnection } from '../../models/ExchangeConnection';
import { encryptApiKey } from '../../utils/encryption';
import { waitUntil } from '../../test-utils/waitUntil';

loadEnv();

vi.mock('../../services/SyncService', () => ({
    syncAccountTrades: vi.fn(async () => ({ inserted: 2, skipped: 0, failures: [], lookbackDays: 365, effectiveDays: { binance: 365 } })),
}));
vi.mock('../../services/MarketDataService', () => ({ MarketDataService: class { enrichAllPendingTrades = vi.fn().mockResolvedValue(true); } }));
vi.mock('../audit', async (orig) => ({
    ...(await orig() as any),
    executeAuditPipeline: vi.fn().mockResolvedValue({ savedAudit: { avgFillScore: 90, fillGrade: 'A' }, tradesScored: 2, totalIngested: 2 }),
}));

const app = express();
setupSecurity(app);
app.use(cookieParser());
app.use(passport.initialize());
app.use(express.json());
app.use('/api/onboarding', onboardingRouter);
app.use('/api/jobs', jobsRouter);

// the ml-service is faked at the network edge: the handler's own code (token, body, status mapping) runs for real
const mlCalls: { url: string; auth: string; body: any }[] = [];
let mlReply: () => Promise<Response> = async () => new Response(JSON.stringify({ runId: 'run-1', mode: 'deep' }), { status: 200 });
const realFetch = globalThis.fetch;

describe('jobs: sync and review run through the queue', () => {
    let token: string; let userId: string; let otherToken: string; let otherId: string;
    const secret = crypto.randomBytes(24).toString('hex');
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Job.init(); await SyncJob.syncIndexes();
        const u = await User.create({ email: `test_jobs_${Date.now()}@example.com`, passwordHash: 'x' });
        const o = await User.create({ email: `test_jobs_o_${Date.now()}@example.com`, passwordHash: 'x' });
        userId = u._id.toString(); otherId = o._id.toString();
        const sign = (id: string) => jwt.sign({ userId: id, typ: 'access' }, process.env.JWT_ACCESS_SECRET || 'test1', { expiresIn: '15m' });
        token = sign(userId); otherToken = sign(otherId);
        await ExchangeConnection.create({ accountId: userId, exchange: 'binance', encryptedApiKey: encryptApiKey('k'), encryptedApiSecret: encryptApiKey('s'), lookbackDays: 365 });
        process.env.ML_SERVICE_URL = 'http://ml.test';
        process.env.ML_SERVICE_TOKEN_SECRET = secret;
        vi.stubGlobal('fetch', async (url: string, init: any) => {
            if (String(url).startsWith('http://ml.test')) {
                mlCalls.push({ url: String(url), auth: init.headers.Authorization, body: JSON.parse(init.body) });
                return mlReply();
            }
            return realFetch(url, init);
        });
    });
    afterEach(async () => {
        mlCalls.length = 0;
        mlReply = async () => new Response(JSON.stringify({ runId: 'run-1', mode: 'deep' }), { status: 200 });
        await waitUntil(async () => (await Job.countDocuments({ accountId: { $in: [userId, otherId] }, state: 'leased' })) === 0, 'jobs to settle');
        await Job.deleteMany({ accountId: { $in: [userId, otherId] } });
        await SyncJob.deleteMany({ accountId: userId });
    });
    afterAll(async () => {
        vi.unstubAllGlobals();
        delete process.env.ML_SERVICE_URL; delete process.env.ML_SERVICE_TOKEN_SECRET;
        await User.deleteMany({ email: /^test_jobs_/ }); await ExchangeConnection.deleteMany({ accountId: userId }); await mongoose.disconnect();
    });

    const auth = (t = token) => ({ Authorization: `Bearer ${t}` });
    const postSync = (key?: string) => request(app).post('/api/onboarding/sync').set(auth()).set(key ? { 'Idempotency-Key': key } : {});
    const postReview = (body: object = {}, key?: string, t = token) => request(app).post('/api/jobs/review').set(auth(t)).set(key ? { 'Idempotency-Key': key } : {}).send(body);
    const jobState = async (id: string) => (await request(app).get(`/api/jobs/${id}`).set(auth())).body;

    it('POST /sync is 202 with a syncId and a jobId; the job runs and ends succeeded with the sync state', async () => {
        const r = await postSync();
        expect(r.status).toBe(202);
        expect(r.body.syncId).toBeTruthy(); expect(r.body.jobId).toBeTruthy();
        await waitUntil(async () => (await jobState(r.body.jobId)).state === 'succeeded', 'the sync job');
        const j = await jobState(r.body.jobId);
        expect(j).toMatchObject({ type: 'sync', state: 'succeeded', attempts: 1, result: { syncId: r.body.syncId, state: 'done' } });
        expect(j.error).toBeNull();
        expect(Object.keys(j).sort()).toEqual(['attempts', 'createdAt', 'error', 'id', 'maxAttempts', 'result', 'runAt', 'state', 'type', 'updatedAt']);   // no lease owner, slot or payload
    });

    it('the same Idempotency-Key returns the first job (replay) and starts no second sync', async () => {
        const key = `idem-${crypto.randomBytes(6).toString('hex')}`;
        const a = await postSync(key);
        await waitUntil(async () => (await jobState(a.body.jobId)).state === 'succeeded', 'the first sync job');
        const b = await postSync(key);
        expect(b.status).toBe(202);
        expect(b.body).toMatchObject({ jobId: a.body.jobId, syncId: a.body.syncId, replay: true });
        expect(await Job.countDocuments({ accountId: userId, type: 'sync' })).toBe(1);
    });

    it('a malformed Idempotency-Key is 400 for both routes', async () => {
        expect((await postSync('short')).status).toBe(400);
        expect((await postReview({}, 'has spaces in it')).status).toBe(400);
        expect(await Job.countDocuments({ accountId: userId })).toBe(0);
    });

    it('a review job calls the ml-service with a service token for the account, the symbol and mode, and stores the run id', async () => {
        const r = await postReview({ symbol: 'ETHUSDT', mode: 'deep' });
        expect(r.status).toBe(202);
        await waitUntil(async () => (await jobState(r.body.jobId)).state === 'succeeded', 'the review job');
        expect((await jobState(r.body.jobId)).result).toEqual({ runId: 'run-1', mode: 'deep', symbol: 'ETHUSDT' });
        expect(mlCalls).toHaveLength(1);
        expect(mlCalls[0].url).toBe('http://ml.test/internal/review');
        // F1 (order of 2026-12-07): the job id goes along as chargeKey, so the retries of this job are charged to the Council budget once
        expect(mlCalls[0].body).toEqual({ symbol: 'ETHUSDT', mode: 'deep', chargeKey: String(r.body.jobId), accountId: userId });
        const claims = jwt.verify(mlCalls[0].auth.replace('Bearer ', ''), secret) as any;
        expect([claims.typ, claims.accountId]).toEqual(['measure', userId]);
    });

    it('review input is validated: a bad symbol or an unknown field is 400 and nothing is queued', async () => {
        expect((await postReview({ symbol: 'btc usdt' })).status).toBe(400);
        expect((await postReview({ mode: 'turbo' })).status).toBe(400);
        expect((await postReview({ accountId: otherId })).status).toBe(400);     // an account is never taken from the body
        expect(await Job.countDocuments({ accountId: { $in: [userId, otherId] } })).toBe(0);
    });

    it('a review without a key joins the one already queued or running for the same symbol and mode (one review, one budget charge)', async () => {
        let release!: () => void;
        const gate = new Promise<void>(r => { release = r; });
        mlReply = async () => { await gate; return new Response(JSON.stringify({ runId: 'run-2', mode: 'deep' }), { status: 200 }); };
        const a = await postReview({});
        await waitUntil(async () => mlCalls.length === 1, 'the first review to reach the ml-service');
        const b = await postReview({});
        expect(b.body).toEqual({ jobId: a.body.jobId, replay: true });
        const c = await postReview({ symbol: 'ETHUSDT' });                   // another symbol is another review
        expect(c.body.jobId).not.toBe(a.body.jobId);
        release();
        await waitUntil(async () => (await jobState(a.body.jobId)).state === 'succeeded', 'the review job');
        expect(mlCalls.filter(m => m.body.symbol === 'BTCUSDT')).toHaveLength(1);
    });

    it('a 429 from the ml-service retries with backoff; a 404 ends the job at once with the code; the error text is never stored', async () => {
        mlReply = async () => new Response('{}', { status: 429 });
        const a = await postReview({});
        await waitUntil(async () => (await jobState(a.body.jobId)).state === 'queued' && (await jobState(a.body.jobId)).attempts === 1, 'the retry');
        const ja = await Job.findById(a.body.jobId).lean();
        expect(ja!.lastError).toBe('Error');                                      // the error NAME only (ml_http_429 text is not kept)
        expect(ja!.runAt.getTime()).toBeGreaterThan(Date.now() + 25_000);

        mlReply = async () => new Response(JSON.stringify({ detail: { code: 'NO_DATA', message: 'nothing' } }), { status: 404 });
        const b = await postReview({ symbol: 'SOLUSDT' });
        await waitUntil(async () => (await jobState(b.body.jobId)).state === 'dead', 'the dead job');
        expect((await jobState(b.body.jobId)).error).toBe('ml_404_NO_DATA');
        await Job.deleteOne({ _id: a.body.jobId });
    });

    it('a job is readable only by its own account; another account, a bad id and no token all read as not found or 401', async () => {
        const a = await postReview({});
        await waitUntil(async () => (await jobState(a.body.jobId)).state === 'succeeded', 'the review job');
        expect((await request(app).get(`/api/jobs/${a.body.jobId}`).set(auth(otherToken))).status).toBe(404);
        expect((await request(app).get(`/api/jobs/${a.body.jobId}/events`).set(auth(otherToken))).status).toBe(404);
        expect((await request(app).get('/api/jobs/not-an-id').set(auth())).status).toBe(404);
        expect((await request(app).get(`/api/jobs/${a.body.jobId}`)).status).toBe(401);
        expect((await request(app).get(`/api/jobs/${a.body.jobId}/events`)).status).toBe(401);
    });

    const parse = (text: string) => text.split('\n\n').filter(f => f.startsWith('id:') || f.startsWith('event:')).map(f => {
        const lines = Object.fromEntries(f.split('\n').map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 2)]));
        return { id: lines.id ? Number(lines.id) : null, event: lines.event as string, data: JSON.parse(lines.data) };
    });

    it('events: every event once, in order, with an id, ending with `end`; Last-Event-ID resumes after that id; no worker name is sent', async () => {
        const a = await postReview({});
        await waitUntil(async () => (await jobState(a.body.jobId)).state === 'succeeded', 'the review job');
        const all = await request(app).get(`/api/jobs/${a.body.jobId}/events`).set(auth());
        expect(all.status).toBe(200);
        expect(all.headers['content-type']).toContain('text/event-stream');
        const frames = parse(all.text);
        expect(frames.map(f => f.event)).toEqual(['queued', 'leased', 'review_started', 'succeeded', 'end']);
        expect(frames.slice(0, 4).map(f => f.id)).toEqual([1, 2, 3, 4]);
        expect(frames[4].data).toMatchObject({ state: 'succeeded', result: { runId: 'run-1' } });
        expect(all.text).not.toMatch(/"owner"|w-\d+-/);
        const resumed = parse((await request(app).get(`/api/jobs/${a.body.jobId}/events`).set(auth()).set('Last-Event-ID', '2')).text);
        expect(resumed.map(f => f.event)).toEqual(['review_started', 'succeeded', 'end']);
        expect(resumed.map(f => f.id).slice(0, 2)).toEqual([3, 4]);
        expect((await request(app).get(`/api/jobs/${a.body.jobId}/events`).set(auth()).set('Last-Event-ID', 'abc')).status).toBe(400);
    });
});
