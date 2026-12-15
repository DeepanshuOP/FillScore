/**
 * The job worker (order of 2026-12-05, phase C1). One loop per process: claim a due job, run its handler while a heartbeat renews the
 * lease, then complete it or record the failure (queue.ts: backoff 30 s, 60 s, 120 s ...; dead after the last attempt).
 *
 * At-least-once: a process that dies mid-handler leaves a leased job; once its lease runs out any worker claims it again, so a handler
 * must be safe to run twice. A handler that loses its lease (a heartbeat finds another owner) is told through `ctx.lost()`; whatever it
 * returns afterwards is ignored, because complete() and fail() are filtered by the lease owner.
 */
import crypto from 'crypto';
import { claim, complete, fail, heartbeat, appendEvent, JobLean } from './queue';
import { JobType } from '../models/Job';

export const LEASE_MS = 60_000;
export const HEARTBEAT_MS = 20_000;
export const POLL_MS = 2_000;

export interface JobContext {
    job: JobLean;
    owner: string;
    /** Append a progress event (read by GET /api/jobs/:id/events). */
    event: (type: string, data?: unknown) => Promise<void>;
    /** True once the lease was lost to another worker. */
    lost: () => boolean;
}
/** Return the job's result. Throw to fail the attempt; throw a NonRetryable to end the job at once. */
export type JobHandler = (ctx: JobContext) => Promise<unknown>;
export type Handlers = Partial<Record<JobType, JobHandler>>;

export class NonRetryable extends Error { constructor(message: string) { super(message); this.name = 'NonRetryable'; } }

export interface WorkerOptions {
    owner?: string;
    leaseMs?: number;
    heartbeatMs?: number;
    /** Concurrent jobs per account and type. */
    limit?: number;
    now?: () => Date;
    /** Called once a job ends dead (a failed last attempt, or a lease that ran out after it): release what it held (F2). */
    onDead?: (job: JobLean) => Promise<void>;
}

export const newOwner = () => `w-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;

/** Claim and run at most one job. Returns the job's final state as this worker left it, or null when nothing was due. */
export async function runOnce(handlers: Handlers, opts: WorkerOptions = {}): Promise<'succeeded' | 'retry' | 'dead' | 'lost' | null> {
    const owner = opts.owner ?? newOwner();
    const leaseMs = opts.leaseMs ?? LEASE_MS;
    const now = opts.now ?? (() => new Date());
    const job = await claim(owner, { leaseMs, limit: opts.limit ?? 1, types: Object.keys(handlers) as JobType[], onDead: opts.onDead }, now());
    if (!job) return null;
    const handler = handlers[job.type]!;
    let lostLease = false;
    const beat = setInterval(() => {
        heartbeat(job._id, owner, leaseMs, now()).then(ok => { if (!ok) lostLease = true; }).catch(() => undefined);
    }, opts.heartbeatMs ?? HEARTBEAT_MS);
    const ctx: JobContext = { job, owner, event: (t, d) => appendEvent(job._id, t, d, now()), lost: () => lostLease };
    try {
        const result = await handler(ctx);
        clearInterval(beat);
        return (await complete(job._id, owner, result ?? null, now())) ? 'succeeded' : 'lost';
    } catch (e: any) {
        clearInterval(beat);
        // the message of a thrown error can hold a URL or a key: only its name and our own NonRetryable text are stored
        const msg = e instanceof NonRetryable ? e.message : (e?.name ?? 'Error');
        const out = await fail(job._id, owner, msg, { retryable: !(e instanceof NonRetryable) }, now());
        if (out?.state === 'dead' && opts.onDead) await opts.onDead(out).catch((err: any) => console.error('[jobs] onDead failed:', err?.name));
        return out ? (out.state === 'dead' ? 'dead' : 'retry') : 'lost';
    } finally {
        clearInterval(beat);
    }
}

/** Run jobs until stop() is called. Never rejects; the timer does not keep the process alive. */
export function startWorker(handlers: Handlers, opts: WorkerOptions & { pollMs?: number } = {}): () => void {
    let stopped = false;
    let timer: NodeJS.Timeout | undefined;
    const owner = opts.owner ?? newOwner();
    const loop = async () => {
        let ran = false;
        try { ran = (await runOnce(handlers, { ...opts, owner })) !== null; } catch (e: any) { console.error('[jobs] worker error:', e?.name); }
        if (stopped) return;
        timer = setTimeout(loop, ran ? 0 : (opts.pollMs ?? POLL_MS));
        timer.unref();
    };
    timer = setTimeout(loop, 0);
    timer.unref();
    return () => { stopped = true; if (timer) clearTimeout(timer); };
}
