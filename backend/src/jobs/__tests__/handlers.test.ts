import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import mongoose from 'mongoose';
import { Job } from '../../models/Job';
import { SyncJob } from '../../models/SyncJob';
import { acquireSyncLock } from '../../services/SyncJobService';
import { enqueue } from '../queue';
import { runOnce } from '../worker';

// Phase C reviewer, 2026-12-05: how the sync job handler treats the account's sync lock. Only the sync pipeline (the exchange and ml-service
// edge) is replaced; the queue, the worker, the lock and the Mongo documents are the real ones.
const run = vi.hoisted(() => ({ fn: vi.fn(async (_a: string, _s: string) => undefined) }));
vi.mock('../../services/syncPipeline', () => ({ runSyncAndMeasure: (a: string, s: string) => run.fn(a, s) }));
import { syncHandler } from '../handlers';

const ACC = 'hd-acc-1';
const clear = async () => { await Job.deleteMany({ accountId: ACC }); await SyncJob.deleteMany({ accountId: ACC }); };
beforeAll(async () => { process.env.JOBS_KICK = 'off'; await mongoose.connect(process.env.MONGODB_URI!); await Job.init(); });
afterEach(async () => { run.fn.mockReset(); run.fn.mockImplementation(async () => undefined); await clear(); });
afterAll(async () => { delete process.env.JOBS_KICK; await clear(); await mongoose.disconnect(); });

async function queueSync() {
    const lock = (await acquireSyncLock(ACC))!;
    const { job } = await enqueue({ accountId: ACC, type: 'sync', idempotencyKey: `sync:${lock.syncId}`, payload: { syncId: lock.syncId, lookbackDays: null } });
    return { lock, job };
}
const finishSync = (syncId: string, state: 'complete' | 'failed') => SyncJob.updateOne({ accountId: ACC, syncId }, { $set: { state, ...(state === 'failed' ? { error: 'sync_failed' } : { result: { tradesIngested: 3 } }) } });

describe('syncHandler and the sync lock', () => {
    it('a sync that ended failed ends the job at once: no retry, no second lock', async () => {
        const { lock, job } = await queueSync();
        run.fn.mockImplementation(async (_a, s) => { await finishSync(s, 'failed'); });
        expect(await runOnce({ sync: syncHandler })).toBe('dead');
        const j = (await Job.findById(job._id).lean())!;
        expect([j.state, j.attempts, j.lastError]).toEqual(['dead', 1, 'sync_failed']);
        expect(run.fn).toHaveBeenCalledTimes(1);
        expect(run.fn).toHaveBeenCalledWith(ACC, lock.syncId);
        expect((await SyncJob.findOne({ accountId: ACC }).lean())!.state).toBe('failed');       // the failure the scheduler's backoff reads
    });

    it('a job that finds its own lock live runs the sync under that lock, first attempt included', async () => {
        const { lock } = await queueSync();
        run.fn.mockImplementation(async (_a, s) => { await finishSync(s, 'complete'); });
        expect(await runOnce({ sync: syncHandler })).toBe('succeeded');
        expect(run.fn).toHaveBeenCalledWith(ACC, lock.syncId);
    });

    it('a job whose lock was replaced by a newer live sync finishes as joined and runs nothing beside it', async () => {
        const { job } = await queueSync();
        // the job waited in the queue; its lock ended and the user started a newer sync, which holds the lock now
        await SyncJob.updateOne({ accountId: ACC }, { $set: { state: 'complete' } });
        const newer = (await acquireSyncLock(ACC))!;
        expect(await runOnce({ sync: syncHandler })).toBe('succeeded');
        expect(run.fn).not.toHaveBeenCalled();
        expect((await Job.findById(job._id).lean())!.result).toEqual({ joined: true });
        expect((await SyncJob.findOne({ accountId: ACC }).lean())!.syncId).toBe(newer.syncId);
    });
});
