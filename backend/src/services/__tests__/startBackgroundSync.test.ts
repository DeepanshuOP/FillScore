import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import mongoose from 'mongoose';
import { Job } from '../../models/Job';
import { SyncJob } from '../../models/SyncJob';
import { startBackgroundSync } from '../syncPipeline';

// Phase C reviewer, 2026-12-05: the sync lock is taken before the idempotent enqueue. When a repeated Idempotency-Key loses that race (its
// "already queued?" lookup ran before the first request's job existed), the lock it took must not be left held with no job to release it.
const ACC = 'sb-acc-1';
const clear = async () => { await Job.deleteMany({ accountId: ACC }); await SyncJob.deleteMany({ accountId: ACC }); };
beforeAll(async () => { process.env.JOBS_KICK = 'off'; await mongoose.connect(process.env.MONGODB_URI!); await Job.init(); });
afterEach(async () => { vi.restoreAllMocks(); await clear(); });
afterAll(async () => { delete process.env.JOBS_KICK; await clear(); await mongoose.disconnect(); });

describe('startBackgroundSync with a repeated Idempotency-Key', () => {
    it('a plain repeat returns the first job and takes no lock', async () => {
        const a = (await startBackgroundSync(ACC, undefined, { idempotencyKey: 'key-aaaaaaaa' }))!;
        const b = (await startBackgroundSync(ACC, undefined, { idempotencyKey: 'key-aaaaaaaa' }))!;
        expect([b.jobId, b.syncId, b.replay]).toEqual([a.jobId, a.syncId, true]);
        expect(await Job.countDocuments({ accountId: ACC })).toBe(1);
    });

    it('a repeat that lost the race returns the first job and does not leave its own lock held', async () => {
        const a = (await startBackgroundSync(ACC, undefined, { idempotencyKey: 'key-bbbbbbbb' }))!;
        await SyncJob.updateOne({ accountId: ACC, syncId: a.syncId }, { $set: { state: 'complete' } });      // the first sync finished and released the lock
        // the second request's lookup ran before the first request's job existed: it sees nothing
        const real = Job.findOne.bind(Job);
        const spy = vi.spyOn(Job, 'findOne').mockImplementationOnce((() => ({ lean: async () => null })) as never);
        const b = (await startBackgroundSync(ACC, undefined, { idempotencyKey: 'key-bbbbbbbb' }))!;
        expect(spy).toHaveBeenCalled();
        expect(real).toBeTruthy();
        expect([b.jobId, b.replay]).toEqual([a.jobId, true]);
        expect(await Job.countDocuments({ accountId: ACC })).toBe(1);
        const lock = await SyncJob.findOne({ accountId: ACC }).lean();
        expect(lock?.state).not.toBe('running');          // before the fix: 'running' for the 15-minute lease, every POST answered 409
    });
});
