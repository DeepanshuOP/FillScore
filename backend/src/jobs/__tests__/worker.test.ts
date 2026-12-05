import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { spawn } from 'child_process';
import path from 'path';
import { Job } from '../../models/Job';
import { enqueue, getJob } from '../queue';
import { runOnce, NonRetryable } from '../worker';

// Order of 2026-12-05, phase C1: the worker loop and the crash guarantee. Real clock here (the queue tests use fixed times).
const ACC = 'jobs-worker';
beforeAll(async () => { await mongoose.connect(process.env.MONGODB_URI!); await Job.init(); });
beforeEach(async () => { await Job.deleteMany({ accountId: { $regex: '^jobs-' } }); await mongoose.connection.collection('job_effects').deleteMany({}); });
afterAll(async () => { await Job.deleteMany({ accountId: { $regex: '^jobs-' } }); await mongoose.connection.collection('job_effects').deleteMany({}); });

describe('runOnce', () => {
    it('returns null when nothing is due', async () => {
        expect(await runOnce({ sync: async () => 1 })).toBeNull();
    });
    it('runs the handler and stores its result and events', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' });
        const state = await runOnce({ sync: async ctx => { await ctx.event('progress', { done: 1 }); return { added: 4 }; } });
        expect(state).toBe('succeeded');
        const j = (await getJob(job._id))!;
        expect([j.state, (j.result as { added: number }).added, j.attempts]).toEqual(['succeeded', 4, 1]);
        expect(j.events.map(e => e.type)).toEqual(['queued', 'leased', 'progress', 'succeeded']);
        expect(j.events.map(e => e.seq)).toEqual([1, 2, 3, 4]);
    });
    it('a throwing handler goes back to queued with a 30 s backoff; only the error NAME is stored, never its text', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' });
        const before = Date.now();
        const state = await runOnce({ sync: async () => { throw new TypeError('https://user:pw@host/?token=abc'); } });
        expect(state).toBe('retry');
        const j = (await getJob(job._id))!;
        expect([j.state, j.lastError]).toEqual(['queued', 'TypeError']);
        expect(j.runAt.getTime() - before).toBeGreaterThanOrEqual(30_000 - 50);
        expect(j.runAt.getTime() - before).toBeLessThan(30_000 + 5_000);
        expect(JSON.stringify(j)).not.toContain('token=abc');
    });
    it('NonRetryable ends the job dead at once', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' });
        expect(await runOnce({ sync: async () => { throw new NonRetryable('no_connections'); } })).toBe('dead');
        expect((await getJob(job._id))!.lastError).toBe('no_connections');
    });
    it('a handler that outlives its lease cannot complete the job another worker took over', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' });
        const state = await runOnce({
            sync: async ctx => {
                await new Promise(r => setTimeout(r, 1200));      // lease is 400 ms and the heartbeat is off: it expires
                // another worker takes the job over meanwhile
                await Job.updateOne({ _id: ctx.job._id }, { $set: { leaseOwner: 'other', leaseExpiresAt: new Date(Date.now() + 60_000) } });
                return 'late';
            },
        }, { owner: 'slow', leaseMs: 400, heartbeatMs: 60_000 });
        expect(state).toBe('lost');
        const j = (await getJob(job._id))!;
        expect([j.state, j.leaseOwner, j.result]).toEqual(['leased', 'other', null]);
    });
    it('a heartbeat keeps a long handler\'s lease alive past its first expiry', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' });
        const state = await runOnce({ sync: async () => { await new Promise(r => setTimeout(r, 900)); return 'ok'; } },
            { owner: 'steady', leaseMs: 400, heartbeatMs: 100 });
        expect(state).toBe('succeeded');
        expect((await getJob(job._id))!.attempts).toBe(1);
    });
});

describe('crash: a worker killed mid-job (at-least-once, effect applied once)', () => {
    it('SIGKILL after the claim; a second worker takes the job after the lease; attempts 2, one effect', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'crash-key-1' });
        const child = spawn(process.execPath, ['-r', 'ts-node/register/transpile-only', path.join(__dirname, 'fixtures', 'crashWorker.ts')], {
            env: { ...process.env, MONGODB_URI: process.env.MONGODB_URI }, stdio: ['ignore', 'pipe', 'inherit'],
        });
        await new Promise<void>((resolve, reject) => {
            let buf = '';
            child.stdout.on('data', d => { buf += String(d); if (buf.includes('CLAIMED')) resolve(); });
            child.on('exit', code => reject(new Error(`child exited early (${code})`)));
            setTimeout(() => reject(new Error('child never claimed')), 30_000);
        });
        child.removeAllListeners('exit');
        child.kill('SIGKILL');
        await new Promise(r => child.on('exit', r));

        const mid = (await getJob(job._id))!;
        expect([mid.state, mid.leaseOwner, mid.attempts]).toEqual(['leased', 'child-worker', 1]);   // the dead worker still holds it
        expect(await runOnce({ sync: async () => 'x' }, { owner: 'rescuer' })).toBeNull();           // lease (1.5 s) has not run out yet

        await new Promise(r => setTimeout(r, 1700));
        const effects = mongoose.connection.collection('job_effects');
        const state = await runOnce({
            sync: async ctx => {
                await effects.updateOne({ jobId: String(ctx.job._id) }, { $set: { step: 'done' }, $inc: { runs: 1 } }, { upsert: true });
                return { ok: true };
            },
        }, { owner: 'rescuer' });
        expect(state).toBe('succeeded');
        const j = (await getJob(job._id))!;
        expect([j.state, j.attempts]).toEqual(['succeeded', 2]);
        // at-least-once: the handler began twice (runs 2), but the effect is one document, finished
        const docs = await effects.find({ jobId: String(job._id) }).toArray();
        expect(docs).toHaveLength(1);
        expect([docs[0].step, docs[0].runs]).toEqual(['done', 2]);
    }, 60_000);
});
