import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import http from 'http';
import crypto from 'crypto';
import { AddressInfo } from 'net';
import { Job } from '../../models/Job';
import { enqueue, getJob } from '../queue';
import { runOnce } from '../worker';
import { reviewHandler } from '../handlers';

// F1 (order of 2026-12-07): a review job that fails twice and then succeeds is charged to the Council budget once. The ml-service charges a
// `chargeKey` once per account (ml-service/tests/test_review_charge_once.py: 9 units, not 27); this side must send the SAME key, the job's
// id, on every attempt. A local HTTP server stands in for the ml-service: it answers 502 twice, then 200, and records every body.
// The queue, the worker, the handler and the Mongo documents are the real ones. Backoff: 30 s after attempt 1, 60 s after attempt 2,
// so the clock is moved 31 s and then 61 s past the previous attempt.
const ACC = 'jobs-review-charge';
let server: http.Server;
let bodies: Array<Record<string, unknown>> = [];
let answers: number[] = [];
const saved = { url: process.env.ML_SERVICE_URL, secret: process.env.ML_SERVICE_TOKEN_SECRET };

beforeAll(async () => {
    process.env.JOBS_KICK = 'off';
    await mongoose.connect(process.env.MONGODB_URI!);
    await Job.init();
    server = http.createServer((req, res) => {
        let raw = '';
        req.on('data', c => { raw += c; });
        req.on('end', () => {
            bodies.push(JSON.parse(raw));
            const status = answers.shift() ?? 200;
            res.writeHead(status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(status === 200 ? { runId: 'run-f1', mode: 'deep' } : { detail: { code: 'UPSTREAM' } }));
        });
    });
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    process.env.ML_SERVICE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    process.env.ML_SERVICE_TOKEN_SECRET = crypto.randomBytes(32).toString('hex');      // built at run time: no secret-looking literal
});
afterEach(async () => { bodies = []; answers = []; await Job.deleteMany({ accountId: ACC }); });
afterAll(async () => {
    delete process.env.JOBS_KICK;
    if (saved.url === undefined) delete process.env.ML_SERVICE_URL; else process.env.ML_SERVICE_URL = saved.url;
    if (saved.secret === undefined) delete process.env.ML_SERVICE_TOKEN_SECRET; else process.env.ML_SERVICE_TOKEN_SECRET = saved.secret;
    await new Promise<void>(r => server.close(() => r()));
    await Job.deleteMany({ accountId: ACC });
    await mongoose.disconnect();
});

describe('review job: one charge key for every attempt', () => {
    it('a job that fails twice then succeeds sends its own id as chargeKey on all three attempts', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'review', idempotencyKey: 'review-f1-0001', payload: { symbol: 'BTCUSDT', mode: 'deep' } });
        answers = [502, 502, 200];
        const t0 = Date.now();
        expect(await runOnce({ review: reviewHandler }, { now: () => new Date(t0) })).toBe('retry');
        expect(await runOnce({ review: reviewHandler }, { now: () => new Date(t0 + 31_000) })).toBe('retry');
        expect(await runOnce({ review: reviewHandler }, { now: () => new Date(t0 + 31_000 + 61_000) })).toBe('succeeded');
        expect(bodies).toHaveLength(3);
        expect(bodies.map(b => b.chargeKey)).toEqual([String(job._id), String(job._id), String(job._id)]);
        expect(bodies.every(b => b.accountId === ACC && b.symbol === 'BTCUSDT' && b.mode === 'deep')).toBe(true);
        const j = (await getJob(job._id))!;
        expect([j.state, j.attempts]).toEqual(['succeeded', 3]);
    });

    it('two jobs send two different keys (two audits, two charges)', async () => {
        const a = await enqueue({ accountId: ACC, type: 'review', idempotencyKey: 'review-f1-000a', payload: { symbol: 'BTCUSDT', mode: 'quick' } });
        expect(await runOnce({ review: reviewHandler })).toBe('succeeded');
        await Job.updateOne({ _id: a.job._id }, { $set: { state: 'succeeded' } });
        const b = await enqueue({ accountId: ACC, type: 'review', idempotencyKey: 'review-f1-000b', payload: { symbol: 'BTCUSDT', mode: 'quick' } });
        expect(await runOnce({ review: reviewHandler })).toBe('succeeded');
        expect(bodies.map(x => x.chargeKey)).toEqual([String(a.job._id), String(b.job._id)]);
    });
});
