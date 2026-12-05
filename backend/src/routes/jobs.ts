/**
 * Background jobs (order of 2026-12-05, C1): queue a full AI review, read a job, follow its events over SSE.
 * The sync job is queued by POST /api/onboarding/sync (same queue). Every job here belongs to the signed-in account; another account's job
 * id reads as 404. Events come from the job document, so any instance can serve them and `Last-Event-ID` resumes after a reconnect.
 */
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/requireAuth';
import { accountExists } from './onboarding';
import { parseOrReject } from '../validation/schemas';
import { activeJob, enqueue, getJob, JobLean } from '../jobs/queue';
import { kickWorker } from '../jobs/kick';
import { Job } from '../models/Job';

export const jobsRouter = Router();

export const SSE_POLL_MS = 500;
export const SSE_HEARTBEAT_MS = 15_000;
/** Phase C reviewer, 2026-12-05: a stream polls the job document, so it is bounded: a few per account, and each ends after a while (the client
 *  reconnects with Last-Event-ID and misses nothing). `sseLimits` is mutable only so tests can use small values. */
export const sseLimits = { perAccount: 5, maxMs: 15 * 60_000 };
const openStreams = new Map<string, number>();

// A full review is one Council run (a budget charge), so queueing one is limited like the interactive audit run, per client address.
export const REVIEW_QUEUE_MAX = 20;
export const reviewQueueLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, max: REVIEW_QUEUE_MAX,
    message: { error: 'Too many reviews queued, please try again later.', code: 'RATE_LIMIT' },
});
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_.:-]{8,128}$/;

const reviewBodySchema = z.object({
    symbol: z.string().regex(/^[A-Z0-9]{2,20}$/).default('BTCUSDT'),
    mode: z.enum(['quick', 'deep']).default('deep'),
}).strict();

/** What a client may see of a job: no lease owner, no slot, no raw payload. */
export function publicJob(j: JobLean) {
    return {
        id: String(j._id), type: j.type, state: j.state, attempts: j.attempts, maxAttempts: j.maxAttempts,
        runAt: j.runAt, createdAt: j.createdAt, updatedAt: j.updatedAt,
        result: j.state === 'succeeded' ? j.result ?? null : null,
        error: j.state === 'dead' ? j.lastError ?? 'failed' : null,
    };
}
const publicEvent = (e: JobLean['events'][number]) => {
    const { owner: _owner, ...data } = (e.data && typeof e.data === 'object' ? e.data : {}) as Record<string, unknown>;   // the worker id is not for clients
    return { seq: e.seq, type: e.type, at: e.at, data };
};

jobsRouter.post('/review', reviewQueueLimiter, requireAuth, accountExists, async (req: Request, res: Response) => {
    try {
        const accountId = req.userId!;
        const body = parseOrReject(reviewBodySchema, req.body ?? {}, res);
        if (!body) return;
        const header = req.header('Idempotency-Key');
        if (header !== undefined && !IDEMPOTENCY_KEY.test(header)) return res.status(400).json({ error: 'invalid_idempotency_key' });
        if (!header) {
            // no key: join a review of the same account, symbol and mode that is already queued or running (one review is one budget charge)
            const active = await activeJob(accountId, 'review');
            const p = active?.payload as { symbol?: string; mode?: string } | undefined;
            if (active && p?.symbol === body.symbol && p?.mode === body.mode) return res.status(202).json({ jobId: String(active._id), replay: true });
        }
        const { job, created } = await enqueue({
            accountId, type: 'review', idempotencyKey: header ?? `review:${new mongoose.Types.ObjectId().toHexString()}`, payload: body, maxAttempts: 3,
        });
        if (created) kickWorker();
        return res.status(202).json({ jobId: String(job._id), ...(created ? {} : { replay: true }) });
    } catch (error) {
        console.error('Error queueing review:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

async function ownJob(req: Request): Promise<JobLean | null> {
    const id = req.params.id;
    if (!mongoose.isValidObjectId(id)) return null;
    const j = await getJob(id);
    return j && j.accountId === req.userId ? j : null;
}

jobsRouter.get('/:id', requireAuth, async (req: Request, res: Response) => {
    try {
        const j = await ownJob(req);
        if (!j) return res.status(404).json({ error: 'job_not_found' });
        return res.status(200).json(publicJob(j));
    } catch (error) {
        console.error('Error reading job:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

jobsRouter.get('/:id/events', requireAuth, async (req: Request, res: Response) => {
    let j: JobLean | null;
    try { j = await ownJob(req); } catch { return res.status(500).json({ error: 'Internal server error' }); }
    if (!j) return res.status(404).json({ error: 'job_not_found' });
    const raw = req.header('Last-Event-ID') ?? (typeof req.query.lastEventId === 'string' ? req.query.lastEventId : undefined);
    let last = 0;
    if (raw !== undefined && raw !== '') {
        if (!/^\d{1,9}$/.test(raw)) return res.status(400).json({ error: 'invalid_last_event_id' });
        last = Number(raw);
    }
    const account = req.userId!;
    if ((openStreams.get(account) ?? 0) >= sseLimits.perAccount) return res.status(429).json({ error: 'too_many_streams' });
    openStreams.set(account, (openStreams.get(account) ?? 0) + 1);
    res.status(200).set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders?.();
    let closed = false;
    req.on('close', () => { closed = true; });
    const id = j._id;
    const startedAt = Date.now();
    let lastWrite = Date.now();
    const write = (s: string) => { res.write(s); lastWrite = Date.now(); };
    try {
        for (;;) {
            const cur = (await Job.findById(id).lean()) as JobLean | null;
            if (closed || !cur) break;
            if (Date.now() - startedAt >= sseLimits.maxMs) { write('event: reconnect\ndata: {}\n\n'); break; }
            for (const e of cur.events) {
                if (e.seq <= last) continue;
                write(`id: ${e.seq}\nevent: ${e.type}\ndata: ${JSON.stringify(publicEvent(e))}\n\n`);
                last = e.seq;
            }
            if (cur.state === 'succeeded' || cur.state === 'dead') {
                write(`event: end\ndata: ${JSON.stringify(publicJob(cur))}\n\n`);
                break;
            }
            if (Date.now() - lastWrite >= SSE_HEARTBEAT_MS) write(': keep-alive\n\n');
            await new Promise(r => setTimeout(r, SSE_POLL_MS));
        }
    } catch (error) {
        console.error('Error streaming job events:', (error as Error)?.name);
    } finally {
        const n = (openStreams.get(account) ?? 1) - 1;
        if (n <= 0) openStreams.delete(account); else openStreams.set(account, n);
        res.end();
    }
});
