import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { Job } from '../../models/Job';
import { enqueue, claim, complete, fail, heartbeat, appendEvent, getJob, backoffMs, activeJob, BACKOFF_BASE_MS } from '../queue';

// Order of 2026-12-05, phase C1. Times are passed in, never read from the clock, so every value below is exact.
const ACC = 'jobs-acc';
const T0 = new Date('2026-12-05T10:00:00.000Z').getTime();
const at = (ms: number) => new Date(T0 + ms);

beforeAll(async () => { await mongoose.connect(process.env.MONGODB_URI!); await Job.init(); });
beforeEach(async () => { await Job.deleteMany({ accountId: { $regex: '^jobs-' } }); });
afterAll(async () => { await Job.deleteMany({ accountId: { $regex: '^jobs-' } }); });

describe('backoff (base 30 s, doubled each attempt, capped at 15 minutes)', () => {
    it('hand values: 30 s, 60 s, 120 s, 240 s, 480 s, then the cap', () => {
        expect(BACKOFF_BASE_MS).toBe(30_000);
        expect([1, 2, 3, 4, 5].map(backoffMs)).toEqual([30_000, 60_000, 120_000, 240_000, 480_000]);   // 30 x 2^(n-1)
        expect(backoffMs(6)).toBe(900_000);                                                              // 960 s would be 16 min: capped at 15
        expect(backoffMs(40)).toBe(900_000);
    });
});

describe('enqueue is idempotent on (account, type, key)', () => {
    it('the same key returns the same job and creates nothing', async () => {
        const a = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001', payload: { n: 1 } }, at(0));
        const b = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001', payload: { n: 2 } }, at(5));
        expect(a.created).toBe(true);
        expect(b.created).toBe(false);
        expect(String(b.job._id)).toBe(String(a.job._id));
        expect((b.job.payload as { n: number }).n).toBe(1);                 // the first payload stands
        expect(await Job.countDocuments({ accountId: ACC })).toBe(1);
    });
    it('another key, another type or another account is another job', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000002' }, at(0));
        await enqueue({ accountId: ACC, type: 'review', idempotencyKey: 'key-0000001' }, at(0));
        await enqueue({ accountId: 'jobs-other', type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        expect(await Job.countDocuments({ accountId: { $regex: '^jobs-' } })).toBe(4);
    });
    it('ten simultaneous enqueues with one key make one job', async () => {
        const rs = await Promise.all(Array.from({ length: 10 }, () => enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'race-key-01' }, at(0))));
        expect(rs.filter(r => r.created)).toHaveLength(1);
        expect(new Set(rs.map(r => String(r.job._id))).size).toBe(1);
        expect(await Job.countDocuments({ accountId: ACC })).toBe(1);
    });
});

describe('claim and lease', () => {
    it('claims a due job once: state leased, attempts 1, lease 60 s ahead, slot 0; a second claim finds nothing', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        const j = await claim('worker-a', { leaseMs: 60_000 }, at(1000));
        expect(j).not.toBeNull();
        expect([j!.state, j!.attempts, j!.slot, j!.leaseOwner]).toEqual(['leased', 1, 0, 'worker-a']);
        expect(j!.leaseExpiresAt!.getTime()).toBe(T0 + 1000 + 60_000);
        expect(await claim('worker-b', { leaseMs: 60_000 }, at(2000))).toBeNull();
    });
    it('does not claim a job before its runAt', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001', runAt: at(10_000) }, at(0));
        expect(await claim('w', { leaseMs: 1000 }, at(9_999))).toBeNull();
        expect(await claim('w', { leaseMs: 1000 }, at(10_000))).not.toBeNull();
    });
    it('a heartbeat moves the lease; a heartbeat by another owner does nothing', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        const j = (await claim('w', { leaseMs: 60_000 }, at(0)))!;
        expect(await heartbeat(j._id, 'w', 60_000, at(30_000))).toBe(true);
        expect((await getJob(j._id))!.leaseExpiresAt!.getTime()).toBe(T0 + 30_000 + 60_000);
        expect(await heartbeat(j._id, 'intruder', 60_000, at(40_000))).toBe(false);
        expect((await getJob(j._id))!.leaseExpiresAt!.getTime()).toBe(T0 + 90_000);
    });
    it('a job whose lease ran out is claimed again by another worker (attempts 2); before that it is not', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        await claim('dead-worker', { leaseMs: 60_000 }, at(0));
        expect(await claim('rescuer', { leaseMs: 60_000 }, at(59_999))).toBeNull();     // lease runs to 60,000 ms
        const again = await claim('rescuer', { leaseMs: 60_000 }, at(60_001));
        expect([again!.attempts, again!.leaseOwner, again!.slot]).toEqual([2, 'rescuer', 0]);
    });
    it('the old owner can no longer complete, fail or heartbeat a job that was taken over (fencing)', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        const first = (await claim('old', { leaseMs: 1000 }, at(0)))!;
        await claim('new', { leaseMs: 1000 }, at(2000));
        expect(await complete(first._id, 'old', { late: true }, at(3000))).toBe(false);
        expect(await fail(first._id, 'old', 'late failure', { maxAttempts: 3 }, at(3000))).toBeNull();
        expect(await heartbeat(first._id, 'old', 1000, at(3000))).toBe(false);
        expect((await getJob(first._id))!.state).toBe('leased');
        expect((await getJob(first._id))!.leaseOwner).toBe('new');
    });
});

describe('per-account concurrency limit', () => {
    it('with a limit of 1 a second job of the same account and type waits until the first ends; another account is not held back', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000002' }, at(1));
        await enqueue({ accountId: 'jobs-other', type: 'sync', idempotencyKey: 'key-0000001' }, at(2));
        const a = (await claim('w1', { leaseMs: 60_000, limit: 1 }, at(10)))!;
        const b = (await claim('w2', { leaseMs: 60_000, limit: 1 }, at(11)))!;
        expect([a.accountId, b.accountId]).toEqual([ACC, 'jobs-other']);                 // the second ACC job was skipped
        expect(await claim('w3', { leaseMs: 60_000, limit: 1 }, at(12))).toBeNull();
        await complete(a._id, 'w1', {}, at(20));
        const c = await claim('w3', { leaseMs: 60_000, limit: 1 }, at(21));
        expect([c!.accountId, c!.idempotencyKey]).toEqual([ACC, 'key-0000002']);
    });
    it('under 10 concurrent claims with a limit of 2, exactly 2 jobs of one account are leased', async () => {
        for (let i = 0; i < 6; i++) await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: `many-key-0${i}` }, at(i));
        const got = await Promise.all(Array.from({ length: 10 }, (_, i) => claim(`w${i}`, { leaseMs: 60_000, limit: 2 }, at(100))));
        expect(got.filter(Boolean)).toHaveLength(2);
        expect(await Job.countDocuments({ accountId: ACC, state: 'leased' })).toBe(2);
        expect((await Job.find({ accountId: ACC, state: 'leased' }).lean()).map(j => j.slot).sort()).toEqual([0, 1]);
    });
    it('the limit is per type: a review runs beside a sync of the same account', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        await enqueue({ accountId: ACC, type: 'review', idempotencyKey: 'key-0000001' }, at(1));
        const a = await claim('w1', { leaseMs: 60_000, limit: 1 }, at(10));
        const b = await claim('w2', { leaseMs: 60_000, limit: 1 }, at(11));
        expect([a!.type, b!.type].sort()).toEqual(['review', 'sync']);
    });
});

describe('failure, retry and dead', () => {
    it('a failure under the attempt limit goes back to queued with runAt 30 s, then 60 s later (hand values), freeing its slot', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001', maxAttempts: 3 }, at(0));
        const j1 = (await claim('w', { leaseMs: 1000 }, at(0)))!;
        const r1 = await fail(j1._id, 'w', 'boom', { maxAttempts: 3 }, at(1000));
        expect([r1!.state, r1!.attempts, r1!.slot ?? null, r1!.lastError]).toEqual(['queued', 1, null, 'boom']);
        expect(r1!.runAt.getTime()).toBe(T0 + 1000 + 30_000);                            // attempt 1: 30 s
        expect(await claim('w', { leaseMs: 1000 }, at(30_999))).toBeNull();
        const j2 = (await claim('w', { leaseMs: 1000 }, at(31_000)))!;
        const r2 = await fail(j2._id, 'w', 'boom again', { maxAttempts: 3 }, at(32_000));
        expect(r2!.runAt.getTime()).toBe(T0 + 32_000 + 60_000);                          // attempt 2: 60 s
    });
    it('the failure of the last attempt makes the job dead; it is never claimed again', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001', maxAttempts: 2 }, at(0));
        const j1 = (await claim('w', { leaseMs: 1000 }, at(0)))!;
        await fail(j1._id, 'w', 'one', { maxAttempts: 2 }, at(1));
        const j2 = (await claim('w', { leaseMs: 1000 }, at(1_000_000)))!;
        const dead = await fail(j2._id, 'w', 'two', { maxAttempts: 2 }, at(1_000_001));
        expect([dead!.state, dead!.attempts]).toEqual(['dead', 2]);
        expect(await claim('w', { leaseMs: 1000 }, at(99_000_000))).toBeNull();
    });
    it('a job that keeps expiring its lease (crashes) ends dead after its attempts, not retried for ever', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001', maxAttempts: 2 }, at(0));
        await claim('w1', { leaseMs: 1000 }, at(0));
        await claim('w2', { leaseMs: 1000 }, at(2000));                                   // attempt 2 (the rescue)
        const third = await claim('w3', { leaseMs: 1000 }, at(4000));                      // the lease expired a second time: attempts would be 3 of 2
        expect(third).toBeNull();
        const j = (await Job.findOne({ accountId: ACC }).lean())!;
        expect([j.state, j.attempts]).toEqual(['dead', 2]);
    });
    it('a non-retryable failure is dead at once', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001', maxAttempts: 5 }, at(0));
        const j = (await claim('w', { leaseMs: 1000 }, at(0)))!;
        const r = await fail(j._id, 'w', 'bad request', { maxAttempts: 5, retryable: false }, at(10));
        expect(r!.state).toBe('dead');
    });
    it('complete stores the result, frees the slot and ends the job', async () => {
        await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        const j = (await claim('w', { leaseMs: 1000 }, at(0)))!;
        expect(await complete(j._id, 'w', { added: 3 }, at(5))).toBe(true);
        const done = (await getJob(j._id))!;
        expect([done.state, done.slot ?? null, (done.result as { added: number }).added]).toEqual(['succeeded', null, 3]);
        expect(await claim('w', { leaseMs: 1000 }, at(10))).toBeNull();
    });
});

describe('events and the active job', () => {
    it('events get increasing ids from 1 and keep only the newest 200', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        for (let i = 0; i < 205; i++) await appendEvent(job._id, 'progress', { i }, at(i));
        const j = (await getJob(job._id))!;
        expect(j.events).toHaveLength(200);
        expect([j.events[0].seq, j.events[199].seq]).toEqual([7, 206]);                   // 'queued' is event 1, then 205 more: 206 in all, the first 6 dropped
    });
    // Phase C reviewer, 2026-12-05: the SSE reader skips every event whose seq is not above the last one it sent, so the array must hold the
    // events in seq order with no gaps, even when appends run at the same time.
    it('concurrent appends leave every seq in the array, in order, with none missing', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        await Promise.all(Array.from({ length: 40 }, (_, i) => appendEvent(job._id, 'progress', { i }, at(i))));
        const seqs = (await getJob(job._id))!.events.map(e => e.seq);
        expect(seqs).toEqual(Array.from({ length: 41 }, (_, i) => i + 1));              // 'queued' is 1, then 40 appends: 2..41
        expect((await getJob(job._id))!.eventSeq).toBe(41);
    });
    it('the terminal event is stored with the state change, never after it', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        const j = (await claim('w', { leaseMs: 1000 }, at(0)))!;
        await complete(j._id, 'w', { ok: 1 }, at(1));
        const done = (await getJob(job._id))!;
        expect([done.state, done.events[done.events.length - 1].type, done.events[done.events.length - 1].seq, done.eventSeq]).toEqual(['succeeded', 'succeeded', 3, 3]);   // queued 1, leased 2, succeeded 3
        const j2 = (await enqueue({ accountId: ACC, type: 'review', idempotencyKey: 'key-0000002', maxAttempts: 1 }, at(0))).job;
        const c = (await claim('w', { leaseMs: 1000 }, at(0), ))!;
        expect(String(c._id)).toBe(String(j2._id));
        await fail(c._id, 'w', 'boom', {}, at(2));
        const dead = (await getJob(j2._id))!;
        expect([dead.state, dead.events[dead.events.length - 1].type, dead.eventSeq]).toEqual(['dead', 'dead', 3]);
    });
    it('activeJob finds a queued or leased job of the account and type, not a finished one', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: 'key-0000001' }, at(0));
        expect(String((await activeJob(ACC, 'sync'))!._id)).toBe(String(job._id));
        const j = (await claim('w', { leaseMs: 1000 }, at(0)))!;
        expect(await activeJob(ACC, 'sync')).not.toBeNull();
        await complete(j._id, 'w', {}, at(1));
        expect(await activeJob(ACC, 'sync')).toBeNull();
        expect(await activeJob(ACC, 'review')).toBeNull();
    });
});
