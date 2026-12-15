/**
 * What each job type does (order of 2026-12-05, C1). Handlers may run more than once for one job (at-least-once), so each is safe to repeat:
 *  - sync: the sync upserts every record, and a second run for the same syncId only does the same upserts again.
 *  - review: the ml-service answers a repeated review of unchanged data from the Council's content-hash cache (no second budget charge),
 *    and every attempt sends the job's id as `chargeKey`, which the ml-service charges once (F1, order of 2026-12-07): an attempt that
 *    failed after the budget was taken does not make the retry pay again.
 */
import { SyncJob } from '../models/SyncJob';
import { acquireSyncLock } from '../services/SyncJobService';
import { runSyncAndMeasure } from '../services/syncPipeline';
import { callMlInternal, mlServiceSecret } from '../services/measureTrigger';
import { Handlers, JobContext, NonRetryable, runOnce, startWorker } from './worker';
import { JobLean } from './queue';
import { webhookHandler } from '../webhooks/deliver';
import { emitEvent } from '../webhooks/service';

export const REVIEW_TIMEOUT_MS = 10 * 60_000;

export async function syncHandler(ctx: JobContext): Promise<unknown> {
    const { accountId } = ctx.job;
    const payload = ctx.job.payload as { syncId: string; lookbackDays: number | null };
    let syncId = payload.syncId;
    // On EVERY attempt: if our lock is still the live one carry on with it (a first attempt, or a worker that died mid-sync). Otherwise the
    // lock expired while the job waited, or a retry follows a failed attempt: take a fresh one, or finish as joined when another sync already
    // holds it (so a job that sat queued never runs beside a newer sync).
    const cur = await SyncJob.findOne({ accountId }).lean();
    if (!(cur?.syncId === syncId && cur.state === 'running')) {
        const lock = await acquireSyncLock(accountId, payload.lookbackDays ?? undefined);
        if (!lock) return { joined: true };
        syncId = lock.syncId;
        await ctx.event('relock');
    }
    await ctx.event('sync_started', { syncId });
    await runSyncAndMeasure(accountId, syncId);
    const st = await SyncJob.findOne({ accountId, syncId }).lean();
    // A sync that ended `failed` is final for this job: the scheduler's own backoff (6 h) decides when to try again, so the queue does not
    // re-run a failed full-history sync against the exchange within seconds (and a retry would count as another sync in Usage).
    if (st?.state === 'failed') throw new NonRetryable('sync_failed');
    if (st) {
        // webhook event (C2): the sync's own outcome, copied from its stored result (deterministic code produced every value)
        const r = (st.result ?? {}) as Record<string, unknown>;
        const pick = (k: string) => (typeof r[k] === 'number' || typeof r[k] === 'string' ? { [k]: r[k] } : {});
        // the event id is the job's: a handler that runs twice (a crash after emitting) raises the same event, not a second one
        await emitEvent(accountId, 'sync.completed', { syncId, jobId: String(ctx.job._id), state: st.state, ...pick('tradesIngested'), ...pick('tradesScored'), ...pick('fillScore'), ...pick('grade') }, `evt_${ctx.job._id}`);
    }
    return { syncId, state: st?.state ?? 'superseded' };
}

export async function reviewHandler(ctx: JobContext): Promise<unknown> {
    const { accountId } = ctx.job;
    const { symbol, mode } = ctx.job.payload as { symbol: string; mode: 'quick' | 'deep' };
    const secret = mlServiceSecret();
    const baseUrl = process.env.ML_SERVICE_URL;
    if (!baseUrl || !secret) throw new NonRetryable('ml_not_configured');
    await ctx.event('review_started', { symbol, mode });
    const res = await callMlInternal('/internal/review', accountId, { baseUrl, secret, extraBody: { symbol, mode, chargeKey: String(ctx.job._id) }, signal: AbortSignal.timeout(REVIEW_TIMEOUT_MS) });
    if (!res.ok) {
        // 4xx other than 429 will not change on a retry (no data, demo account, bad input): end the job; 429, 5xx and network errors retry
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
            const body = await res.json().catch(() => ({})) as { detail?: { code?: string } };
            throw new NonRetryable(`ml_${res.status}${body?.detail?.code ? `_${String(body.detail.code).replace(/[^A-Z_]/g, '')}` : ''}`);
        }
        throw new Error(`ml_http_${res.status}`);
    }
    const out = await res.json() as { runId?: string | null; mode?: string };
    const result = { runId: out.runId ?? null, mode: out.mode ?? mode, symbol };
    await emitEvent(accountId, 'audit.ready', { jobId: String(ctx.job._id), ...result }, `evt_${ctx.job._id}`);      // webhook event (C2), id from the job
    return result;
}

/**
 * F2 (order of 2026-12-07): a sync job that ends dead releases the account's sync lock at once. Without this a job whose workers crashed on
 * every attempt left the lock until its own 15-minute lease ran out. Only a lock this job took is released: the payload's syncId, or one it
 * re-took (recorded in its `sync_started` events), and only while that lock is still running; a newer sync of another job is not touched.
 * The status then reads `failed: lease_expired`, the same as a lock whose lease ran out.
 */
export async function releaseSyncLockOfDeadJob(job: JobLean): Promise<void> {
    if (job.type !== 'sync') return;
    const ids = new Set<string>();
    const p = job.payload as { syncId?: unknown } | null;
    if (typeof p?.syncId === 'string') ids.add(p.syncId);
    for (const e of job.events ?? []) {
        const s = (e.data as { syncId?: unknown } | null)?.syncId;
        if (e.type === 'sync_started' && typeof s === 'string') ids.add(s);
    }
    if (!ids.size) return;
    await SyncJob.updateOne({ accountId: job.accountId, syncId: { $in: [...ids] }, state: 'running' },
        { $set: { state: 'failed', error: 'lease_expired', finishedAt: new Date() } });
}

export const handlers: Handlers = { sync: syncHandler, review: reviewHandler, webhook: webhookHandler };

export const runOnceWithHandlers = () => runOnce(handlers, { onDead: releaseSyncLockOfDeadJob });
export const startJobWorker = () => startWorker(handlers, { onDead: releaseSyncLockOfDeadJob });
