/**
 * What each job type does (order of 2026-12-05, C1). Handlers may run more than once for one job (at-least-once), so each is safe to repeat:
 *  - sync: the sync upserts every record, and a second run for the same syncId only does the same upserts again.
 *  - review: the ml-service answers a repeated review of unchanged data from the Council's content-hash cache (no second budget charge).
 */
import { SyncJob } from '../models/SyncJob';
import { acquireSyncLock } from '../services/SyncJobService';
import { runSyncAndMeasure } from '../services/syncPipeline';
import { callMlInternal, mlServiceSecret } from '../services/measureTrigger';
import { Handlers, JobContext, NonRetryable, runOnce, startWorker } from './worker';
import { webhookHandler } from '../webhooks/deliver';
import { emitEvent } from '../webhooks/service';

export const REVIEW_TIMEOUT_MS = 10 * 60_000;

export async function syncHandler(ctx: JobContext): Promise<unknown> {
    const { accountId } = ctx.job;
    const payload = ctx.job.payload as { syncId: string; lookbackDays: number | null };
    let syncId = payload.syncId;
    if (ctx.job.attempts > 1) {
        // A retry. If our lock is still the live one (the worker died mid-sync) carry on with it; otherwise the last attempt ended
        // failed or the lock expired: take a fresh one, or finish as joined when another sync already holds it.
        const cur = await SyncJob.findOne({ accountId }).lean();
        if (!(cur?.syncId === syncId && cur.state === 'running')) {
            const lock = await acquireSyncLock(accountId, payload.lookbackDays ?? undefined);
            if (!lock) return { joined: true };
            syncId = lock.syncId;
            await ctx.event('relock');
        }
    }
    await ctx.event('sync_started', { syncId });
    await runSyncAndMeasure(accountId, syncId);
    const st = await SyncJob.findOne({ accountId, syncId }).lean();
    if (st?.state === 'failed') throw new Error('sync_failed');     // the queue retries with backoff; the name only is stored
    if (st) {
        // webhook event (C2): the sync's own outcome, copied from its stored result (deterministic code produced every value)
        const r = (st.result ?? {}) as Record<string, unknown>;
        const pick = (k: string) => (typeof r[k] === 'number' || typeof r[k] === 'string' ? { [k]: r[k] } : {});
        await emitEvent(accountId, 'sync.completed', { syncId, jobId: String(ctx.job._id), state: st.state, ...pick('tradesIngested'), ...pick('tradesScored'), ...pick('fillScore'), ...pick('grade') });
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
    const res = await callMlInternal('/internal/review', accountId, { baseUrl, secret, extraBody: { symbol, mode }, signal: AbortSignal.timeout(REVIEW_TIMEOUT_MS) });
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
    await emitEvent(accountId, 'audit.ready', { jobId: String(ctx.job._id), ...result });      // webhook event (C2)
    return result;
}

export const handlers: Handlers = { sync: syncHandler, review: reviewHandler, webhook: webhookHandler };

export const runOnceWithHandlers = () => runOnce(handlers);
export const startJobWorker = () => startWorker(handlers);
