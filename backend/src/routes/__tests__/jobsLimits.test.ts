import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import http from 'http';
import { AddressInfo } from 'net';
import cookieParser from 'cookie-parser';
import passport from 'passport';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { loadEnv } from '../../config/env';
import { setupSecurity } from '../../middleware/security';
import { jobsRouter, sseLimits, REVIEW_QUEUE_MAX } from '../jobs';
import { User } from '../../models/User';
import { Job } from '../../models/Job';
import { enqueue } from '../../jobs/queue';

// Phase C reviewer, 2026-12-05: queueing a review is rate limited, and an event stream is bounded (streams per account, and a maximum age).
loadEnv();
const app = express();
setupSecurity(app);
app.use(cookieParser());
app.use(passport.initialize());
app.use(express.json());
app.use('/api/jobs', jobsRouter);

describe('review queueing limit', () => {
    it('allows REVIEW_QUEUE_MAX requests in a window and answers 429 with RATE_LIMIT after that', async () => {
        expect(REVIEW_QUEUE_MAX).toBe(20);
        for (let i = 0; i < REVIEW_QUEUE_MAX; i++) expect((await request(app).post('/api/jobs/review').send({})).status).toBe(401);      // counted, not signed in
        const over = await request(app).post('/api/jobs/review').send({});
        expect([over.status, over.body.code]).toEqual([429, 'RATE_LIMIT']);
    });
});

describe('event streams are bounded', () => {
    let token = ''; let userId = ''; let jobId = ''; let server: http.Server; let base = '';
    const saved = { ...sseLimits };
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        const u = await User.create({ email: `test_jobs_lim_${Date.now()}@example.com`, passwordHash: 'x' });
        userId = u._id.toString();
        token = jwt.sign({ userId, typ: 'access' }, process.env.JWT_ACCESS_SECRET || 'test1', { expiresIn: '15m' });
        // queued far in the future: no worker takes it, so its streams stay open
        const { job } = await enqueue({ accountId: userId, type: 'review', idempotencyKey: 'lim-key-0001', payload: { symbol: 'BTCUSDT', mode: 'deep' }, runAt: new Date(Date.now() + 3_600_000) });
        jobId = String(job._id);
        server = http.createServer(app); await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterEach(() => { Object.assign(sseLimits, saved); });
    afterAll(async () => {
        server.closeAllConnections(); await new Promise(r => server.close(r));
        await Job.deleteMany({ accountId: userId }); await User.deleteMany({ email: /^test_jobs_lim_/ }); await mongoose.disconnect();
    });

    const open = (): Promise<{ status: number; res: http.IncomingMessage; req: http.ClientRequest }> => new Promise((resolve, reject) => {
        const req = http.get(`${base}/api/jobs/${jobId}/events`, { headers: { Authorization: `Bearer ${token}` } }, res => resolve({ status: res.statusCode ?? 0, res, req }));
        req.on('error', reject);
    });

    it('a sixth stream of one account is refused with 429 until one of the five closes', async () => {
        expect(sseLimits.perAccount).toBe(5);
        const five = await Promise.all([open(), open(), open(), open(), open()]);
        expect(five.map(s => s.status)).toEqual([200, 200, 200, 200, 200]);
        const sixth = await open();
        expect(sixth.status).toBe(429);
        sixth.res.resume();
        five[0].req.destroy();
        await new Promise(r => setTimeout(r, 1200));             // the server notices the close on its next poll (500 ms)
        const again = await open();
        expect(again.status).toBe(200);
        again.req.destroy(); five.slice(1).forEach(s => s.req.destroy());
        await new Promise(r => setTimeout(r, 800));
    });

    it('a stream ends itself after the maximum age with a reconnect event', async () => {
        sseLimits.maxMs = 700;
        const s = await open();
        const text = await new Promise<string>(resolve => { let b = ''; s.res.on('data', d => { b += d; }); s.res.on('end', () => resolve(b)); });
        expect(text).toContain('event: reconnect');
    });
});