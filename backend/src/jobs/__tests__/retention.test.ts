import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { Job } from '../../models/Job';
import { WebhookDelivery } from '../../models/Webhook';
import { SyncJob } from '../../models/SyncJob';
import { acquireSyncLock, LEASE_MS } from '../../services/SyncJobService';
import { enqueue, claim, complete, fail, getJob } from '../queue';
import { releaseSyncLockOfDeadJob, runOnceWithHandlers } from '../handlers';

// F2 (order of 2026-12-07): retention and the sync lock of a dead job.
//  - jobs: a TTL index on `finishedAt` (set when a job succeeds or dies; absent while queued or leased, so a live job never expires),
//    expireAfterSeconds = 30 days = 30 x 86,400 = 2,592,000.
//  - webhook_deliveries: a TTL index on `createdAt`, the same 2,592,000 s.
//  - a sync job that ends dead because its lease ran out after the last attempt releases the account's sync lock when it is marked dead,
//    not when the lock's own 15-minute lease (LEASE_MS = 900,000 ms) runs out.
const THIRTY_DAYS_S = 30 * 86_400;
const ACC = 'jobs-retention';
const T0 = Date.now();                                   // real time: acquireSyncLock reads it, and the lock's lease is checked against it
const at = (ms: number) => new Date(T0 + ms);

beforeAll(async () => {
    process.env.JOBS_KICK = 'off';
    await mongoose.connect(process.env.MONGODB_URI!);
    await Job.init();
    await WebhookDelivery.init();
});
afterEach(async () => { await Job.deleteMany({ accountId: ACC }); await SyncJob.deleteMany({ accountId: ACC }); });
afterAll(async () => { delete process.env.JOBS_KICK; await mongoose.disconnect(); });

const ttlOf = async (coll: string, field: string) => {
    const idx = await mongoose.connection.collection(coll).indexes();
    return idx.find(i => Object.keys(i.key).length === 1 && i.key[field] === 1)?.expireAfterSeconds;
};

describe('TTL indexes exist', () => {
    it('jobs: finishedAt, 2,592,000 s (30 days)', async () => {
        expect(THIRTY_DAYS_S).toBe(2_592_000);
        expect(await ttlOf('jobs', 'finishedAt')).toBe(THIRTY_DAYS_S);
    });
    it('webhook_deliveries: createdAt, 2,592,000 s (30 days)', async () => {
        expect(await ttlOf('webhook_deliveries', 'createdAt')).toBe(THIRTY_DAYS_S);
    });
});

describe('finishedAt: set only when a job is finished', () => {
    it('queued and leased jobs have none; a succeeded job has the time it finished', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'review', idempotencyKey: 'ret-0000001' }, at(0));
        expect((await getJob(job._id))!.finishedAt ?? null).toBeNull();
        await claim('w', { leaseMs: 60_000 }, at(1000));
        expect((await getJob(job._id))!.finishedAt ?? null).toBeNull();
        await complete(job._id, 'w', { ok: true }, at(5000));
        expect((await getJob(job._id))!.finishedAt).toEqual(at(5000));
    });
    it('a retry has none; the last failed attempt sets it', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'review', idempotencyKey: 'ret-0000002', maxAttempts: 2 }, at(0));
        await claim('w', { leaseMs: 60_000 }, at(0));
        await fail(job._id, 'w', 'boom', {}, at(10));
        expect((await getJob(job._id))!.finishedAt ?? null).toBeNull();
        await claim('w', { leaseMs: 60_000 }, at(40_000));                        // after the 30 s backoff
        await fail(job._id, 'w', 'boom', {}, at(40_010));
        const j = (await getJob(job._id))!;
        expect([j.state, j.finishedAt]).toEqual(['dead', at(40_010)]);
    });
    it('a job that dies through repeated lease expiry sets it', async () => {
        const { job } = await enqueue({ accountId: ACC, type: 'review', idempotencyKey: 'ret-0000003', maxAttempts: 1 }, at(0));
        await claim('w1', { leaseMs: 1000 }, at(0));
        expect(await claim('w2', { leaseMs: 1000 }, at(2000))).toBeNull();
        const j = (await getJob(job._id))!;
        expect([j.state, j.finishedAt]).toEqual(['dead', at(2000)]);
    });
});

describe('a sync job that dies after repeated lease expiry releases its sync lock when it is marked dead', () => {
    it('the lock is free at once (not after 15 minutes) and the status reads failed: lease_expired', async () => {
        const lock = (await acquireSyncLock(ACC, undefined))!;
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: `sync:${lock.syncId}`, maxAttempts: 2,
            payload: { syncId: lock.syncId, lookbackDays: null } }, at(0));
        const opts = { leaseMs: 1000, onDead: releaseSyncLockOfDeadJob };
        await claim('w1', opts, at(0));                                                // attempt 1: the worker crashes
        await claim('w2', opts, at(2000));                                             // attempt 2: crashes again
        expect(await claim('w3', opts, at(4000))).toBeNull();                         // the lease ran out after the last attempt: dead
        expect((await getJob(job._id))!.state).toBe('dead');
        // 4 s after the lock was taken, far inside its 900,000 ms lease
        expect(LEASE_MS).toBe(900_000);
        const s = (await SyncJob.findOne({ accountId: ACC }).lean())!;
        expect([s.syncId, s.state, s.error]).toEqual([lock.syncId, 'failed', 'lease_expired']);
        expect(s.finishedAt).toBeInstanceOf(Date);
        expect(await acquireSyncLock(ACC, undefined)).not.toBeNull();                 // a new sync can start now
    });

    it('a lock the job re-took (its sync_started event) is released too; a newer sync of another job is not touched', async () => {
        const first = (await acquireSyncLock(ACC, undefined))!;
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: `sync:${first.syncId}`, maxAttempts: 1,
            payload: { syncId: first.syncId, lookbackDays: null } }, at(0));
        // the job re-locked under a new syncId (handlers.ts), recorded in its sync_started event
        await SyncJob.updateOne({ accountId: ACC }, { $set: { state: 'done' } });
        const relock = (await acquireSyncLock(ACC, undefined))!;
        await Job.updateOne({ _id: job._id }, { $push: { events: { seq: 9, type: 'sync_started', data: { syncId: relock.syncId }, at: at(0) } } });
        await claim('w1', { leaseMs: 1000, onDead: releaseSyncLockOfDeadJob }, at(0));
        expect(await claim('w2', { leaseMs: 1000, onDead: releaseSyncLockOfDeadJob }, at(2000))).toBeNull();
        expect((await SyncJob.findOne({ accountId: ACC }).lean())!.state).toBe('failed');

        // another job's live sync: the dead job's ids do not match it, so it keeps running
        const other = (await acquireSyncLock(ACC, undefined))!;
        await releaseSyncLockOfDeadJob({ ...(await getJob(job._id))!, state: 'dead' });
        const s = (await SyncJob.findOne({ accountId: ACC }).lean())!;
        expect([s.syncId, s.state]).toEqual([other.syncId, 'running']);
    });

    it('the production worker (runOnceWithHandlers) passes the release: a crashed last attempt found by the next claim frees the lock', async () => {
        const lock = (await acquireSyncLock(ACC, undefined))!;
        const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: `sync:${lock.syncId}`, maxAttempts: 1,
            payload: { syncId: lock.syncId, lookbackDays: null } });
        // the state a crashed worker leaves: leased, its one attempt used, the 60 s job lease already past
        await Job.updateOne({ _id: job._id }, { $set: { state: 'leased', attempts: 1, slot: 0, leaseOwner: 'gone', leaseExpiresAt: new Date(Date.now() - 1000) } });
        expect(await runOnceWithHandlers()).toBeNull();
        expect((await getJob(job._id))!.state).toBe('dead');
        expect((await SyncJob.findOne({ accountId: ACC }).lean())!.state).toBe('failed');
    });

    it('a review job that dies leaves the sync lock alone', async () => {
        const lock = (await acquireSyncLock(ACC, undefined))!;
        await enqueue({ accountId: ACC, type: 'review', idempotencyKey: 'ret-0000004', maxAttempts: 1, payload: { syncId: lock.syncId } }, at(0));
        await claim('w1', { leaseMs: 1000, onDead: releaseSyncLockOfDeadJob }, at(0));
        expect(await claim('w2', { leaseMs: 1000, onDead: releaseSyncLockOfDeadJob }, at(2000))).toBeNull();
        expect((await SyncJob.findOne({ accountId: ACC }).lean())!.state).toBe('running');
    });
});
