/**
 * Child process for the crash test: claims one job, starts its effect, tells the parent, then hangs. The parent kills it with SIGKILL, so
 * nothing here ever completes or fails the job. Not a test file; run through ts-node by worker.crash.test.ts.
 */
import mongoose from 'mongoose';
import { runOnce } from '../../worker';

(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await runOnce({
        sync: async ctx => {
            // the effect is keyed by the job id: running it a second time must not add a second one
            await mongoose.connection.collection('job_effects').updateOne(
                { jobId: String(ctx.job._id) }, { $set: { step: 'started' }, $inc: { runs: 1 } }, { upsert: true });
            process.stdout.write('CLAIMED\n');
            await new Promise(() => undefined);      // hang until killed
            return null;
        },
    }, { owner: 'child-worker', leaseMs: 1500, heartbeatMs: 60_000 });
})().catch(e => { console.error('child failed:', e?.name); process.exit(2); });
