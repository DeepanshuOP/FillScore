/**
 * The queue operations (order of 2026-12-05, phase C1). Delivery is AT LEAST ONCE: a job whose worker dies is claimed again after its lease
 * runs out, so a handler may run more than once and must be idempotent (the sync upserts; the review is keyed by the job id).
 *
 *  - enqueue: idempotent on (account, type, key) through a unique index.
 *  - claim: one atomic findOneAndUpdate on a due queued job or an expired lease; the per-account limit is the unique partial index on
 *    (account, type, slot) among leased jobs, so a taken slot makes the update fail and the next slot is tried.
 *  - complete / fail / heartbeat: filtered by the lease owner (fencing): a worker that lost its lease cannot change the job.
 *  - retry: runAt = now + 30 s x 2^(attempt - 1), at most 15 minutes; the last allowed attempt that fails makes the job dead.
 * `now` is always a parameter, so the time rules are tested with exact values.
 */
import { Types } from 'mongoose';
import { Job, JobDocument, JobType } from '../models/Job';

export const BACKOFF_BASE_MS = 30_000;
export const BACKOFF_CAP_MS = 15 * 60_000;
export const EVENTS_KEPT = 200;
export const DEFAULT_MAX_ATTEMPTS = 3;

export const backoffMs = (attempt: number): number => Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, attempt - 1));

type Id = Types.ObjectId | string;
export type JobLean = JobDocument;

export interface EnqueueInput { accountId: string; type: JobType; idempotencyKey: string; payload?: unknown; maxAttempts?: number; runAt?: Date }

export async function enqueue(input: EnqueueInput, now = new Date()): Promise<{ job: JobLean; created: boolean }> {
    const key = { accountId: input.accountId, type: input.type, idempotencyKey: input.idempotencyKey };
    try {
        const doc = await Job.create({
            ...key, payload: input.payload ?? null, state: 'queued', attempts: 0, maxAttempts: input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
            runAt: input.runAt ?? now, events: [{ seq: 1, type: 'queued', at: now }], eventSeq: 1, createdAt: now, updatedAt: now,
        });
        return { job: doc.toObject() as JobLean, created: true };
    } catch (e: any) {
        if (e?.code !== 11000) throw e;
        const existing = await Job.findOne(key).lean();
        if (!existing) throw e;
        return { job: existing as JobLean, created: false };
    }
}

export const getJob = async (id: Id): Promise<JobLean | null> => (await Job.findById(id).lean()) as JobLean | null;

/** A queued or leased job of the account and type (the one a new request should join). */
export async function activeJob(accountId: string, type: JobType): Promise<JobLean | null> {
    return (await Job.findOne({ accountId, type, state: { $in: ['queued', 'leased'] } }).sort({ createdAt: 1 }).lean()) as JobLean | null;
}

const lit = (v: unknown) => ({ $literal: v });

/**
 * The fields of an update-pipeline `$set` stage that append one event: next seq, the event pushed, the array cut to the newest EVENTS_KEPT.
 * One stage reads the document as it was, so the seq and the array are changed together in ONE atomic update: concurrent appends cannot put
 * seq 3 before seq 2, and a state change that carries its event never shows without it. `data` may hold aggregation expressions.
 */
const eventFields = (type: string, data: unknown, now: Date) => ({
    eventSeq: { $add: ['$eventSeq', 1] },
    events: { $slice: [{ $concatArrays: ['$events', [{ seq: { $add: ['$eventSeq', 1] }, type: lit(type), data, at: lit(now) }]] }, -EVENTS_KEPT] },
});

export async function appendEvent(id: Id, type: string, data?: unknown, now = new Date()): Promise<void> {
    await Job.updateOne({ _id: id }, [{ $set: { ...eventFields(type, lit(data ?? null), now), updatedAt: lit(now) } }], { updatePipeline: true });
}

export interface ClaimOptions {
    leaseMs: number; limit?: number; types?: JobType[];
    /** Called with a job that claim() marked dead (its lease ran out after the last attempt). Its failure never stops the claim. */
    onDead?: (job: JobLean) => Promise<void>;
}

/** Claim one job for `owner`, or null. Skips an account whose slots (the limit) are all leased. */
export async function claim(owner: string, opts: ClaimOptions, now = new Date()): Promise<JobLean | null> {
    const limit = opts.limit ?? 1;
    const typeFilter = opts.types ? { type: { $in: opts.types } } : {};
    const skipped = new Map<string, { accountId: string; type: JobType }>();      // account and type pairs with every slot taken
    for (let guard = 0; guard < 50; guard++) {
        const candidate = await Job.findOne({
            ...typeFilter,
            $or: [{ state: 'queued', runAt: { $lte: now } }, { state: 'leased', leaseExpiresAt: { $lt: now } }],
            ...(skipped.size ? { $nor: [...skipped.values()] } : {}),
        }).sort({ runAt: 1 }).lean() as JobLean | null;
        if (!candidate) return null;
        // a lease that ran out after the last allowed attempt: the job crashed its workers every time. It ends dead; it is not run again.
        if (candidate.state === 'leased' && candidate.attempts >= candidate.maxAttempts) {
            const dead = await Job.findOneAndUpdate(
                { _id: candidate._id, state: 'leased', leaseExpiresAt: { $lt: now } },
                [{ $set: { state: lit('dead'), slot: null, leaseOwner: null, leaseExpiresAt: null, lastError: lit('lease_expired_after_max_attempts'), updatedAt: lit(now),
                    finishedAt: lit(now), ...eventFields('dead', lit({ reason: 'lease_expired_after_max_attempts' }), now) } }], { returnDocument: 'after', updatePipeline: true });
            // F2: what the dead job held (a sync lock) is released now, not when that lock's own lease runs out
            if (dead && opts.onDead) await opts.onDead(dead.toObject() as JobLean).catch((e: any) => console.error('[jobs] onDead failed:', e?.name));
            continue;
        }
        for (let slot = 0; slot < limit; slot++) {
            try {
                const won = await Job.findOneAndUpdate(
                    { _id: candidate._id, $or: [{ state: 'queued', runAt: { $lte: now } }, { state: 'leased', leaseExpiresAt: { $lt: now } }] },
                    [{ $set: { state: lit('leased'), slot: lit(slot), leaseOwner: lit(owner), leaseExpiresAt: lit(new Date(now.getTime() + opts.leaseMs)), updatedAt: lit(now),
                        attempts: { $add: ['$attempts', 1] },
                        ...eventFields('leased', { attempt: { $add: ['$attempts', 1] }, owner: lit(owner) }, now) } }],
                    { returnDocument: 'after', updatePipeline: true });
                if (!won) break;                 // someone else took this very job: look at the next candidate
                return won.toObject() as JobLean;
            } catch (e: any) {
                if (e?.code !== 11000) throw e;   // slot taken by another leased job of this account and type: try the next slot
            }
        }
        if (!(await Job.exists({ _id: candidate._id, $or: [{ state: 'queued' }, { state: 'leased', leaseExpiresAt: { $lt: now } }] }))) continue;
        skipped.set(`${candidate.accountId}|${candidate.type}`, { accountId: candidate.accountId, type: candidate.type });   // every slot of this account and type is taken: leave its jobs for later
    }
    return null;
}

export async function heartbeat(id: Id, owner: string, leaseMs: number, now = new Date()): Promise<boolean> {
    const r = await Job.updateOne({ _id: id, state: 'leased', leaseOwner: owner }, { $set: { leaseExpiresAt: new Date(now.getTime() + leaseMs), updatedAt: now } });
    return r.modifiedCount === 1;
}

export async function complete(id: Id, owner: string, result: unknown, now = new Date()): Promise<boolean> {
    const r = await Job.updateOne({ _id: id, state: 'leased', leaseOwner: owner },
        [{ $set: { state: lit('succeeded'), slot: null, leaseOwner: null, leaseExpiresAt: null, result: lit(result ?? null), lastError: null, updatedAt: lit(now), finishedAt: lit(now),
            ...eventFields('succeeded', lit(result ?? null), now) } }], { updatePipeline: true });
    return r.modifiedCount === 1;
}

/** Record a failed attempt: back to queued with a backoff, or dead when it was the last attempt (or not retryable). Null when `owner` no longer holds the lease. */
export async function fail(id: Id, owner: string, error: string, opts: { maxAttempts?: number; retryable?: boolean } = {}, now = new Date()): Promise<JobLean | null> {
    const cur = await Job.findOne({ _id: id, state: 'leased', leaseOwner: owner }).lean();
    if (!cur) return null;
    const max = opts.maxAttempts ?? cur.maxAttempts;
    const dead = opts.retryable === false || cur.attempts >= max;
    const runAt = new Date(now.getTime() + backoffMs(cur.attempts));
    const set = dead
        ? { state: lit('dead'), slot: null, leaseOwner: null, leaseExpiresAt: null, lastError: lit(error), updatedAt: lit(now), finishedAt: lit(now) }
        : { state: lit('queued'), slot: null, leaseOwner: null, leaseExpiresAt: null, lastError: lit(error), runAt: lit(runAt), updatedAt: lit(now) };
    const out = await Job.findOneAndUpdate({ _id: id, state: 'leased', leaseOwner: owner },
        [{ $set: { ...set, ...eventFields(dead ? 'dead' : 'retry', lit({ error, attempt: cur.attempts, ...(dead ? {} : { runAt }) }), now) } }], { returnDocument: 'after', updatePipeline: true });
    if (!out) return null;
    return out.toObject() as JobLean;
}
