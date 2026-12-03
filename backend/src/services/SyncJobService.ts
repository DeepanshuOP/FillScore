import crypto from 'crypto';
import { SyncJob, SyncState } from '../models/SyncJob';
import { ExchangeConnection } from '../models/ExchangeConnection';
import { INGEST_DAYS_BACK } from '../config/ingestion';
import { recordUsage } from './usage';

/**
 * Background sync jobs. In-process: a Render restart kills a running job. The lease
 * (syncLockExpiresAt) expires after LEASE_MS, after which the lock can be retaken and the
 * status reads `failed: lease_expired`.
 *
 * State machine:  (none/idle) -> running -> done | partial | needs_attention | failed
 *                 running --lease expired--> (retakeable; reported as failed)
 */
export const LEASE_MS = 15 * 60_000;
export const WALL_CLOCK_CAP_MS = 10 * 60_000;
/** After the cap, wait this long for in-flight requests to settle before the lock is released. */
export const CAP_GRACE_MS = 2_000;
export const TIME_CAP_MESSAGE = 'The sync reached its 10 minute limit, so only part of your history was fetched. Sync again to continue where it stopped.';

export interface JobOutcome {
    state: Exclude<SyncState, 'running' | 'failed'>;
    partialReason?: string;
    partialMessage?: string;
    result?: Record<string, unknown>;
}
export interface JobControl {
    deadlineMs: number;
    progress: (p: { symbolsDone: number; symbolsTotal: number; tradesAdded: number }) => void;
}

/** Atomic lock: null when a job with a live lease is already running for this account. */
export async function acquireSyncLock(accountId: string, lookbackDays: number | undefined, now = Date.now()): Promise<{ syncId: string } | null> {
    const syncId = crypto.randomUUID();
    try {
        const doc = await SyncJob.findOneAndUpdate(
            { accountId, $or: [{ state: { $ne: 'running' } }, { syncLockExpiresAt: { $lt: new Date(now) } }] },
            {
                $set: {
                    syncId, state: 'running', startedAt: new Date(now), syncLockExpiresAt: new Date(now + LEASE_MS),
                    symbolsDone: 0, symbolsTotal: 0, tradesAdded: 0, ...(lookbackDays !== undefined ? { lookbackDays } : {}),
                },
                $unset: { finishedAt: '', partial: '', partialReason: '', partialMessage: '', error: '', result: '', ...(lookbackDays === undefined ? { lookbackDays: '' } : {}) },
            },
            { upsert: true, new: true },
        );
        if (doc) await recordUsage(accountId, 'sync', new Date(now));   // a sync that took the lock is one sync for the Usage page
        return doc ? { syncId } : null;
    } catch (e: any) {
        if (e?.code === 11000) return null; // lost the upsert race to a concurrent POST
        throw e;
    }
}

async function finish(accountId: string, syncId: string, set: Record<string, unknown>) {
    // filtered on syncId + running: a job that already hit the cap cannot be overwritten by a late result
    await SyncJob.updateOne({ accountId, syncId, state: 'running' }, { $set: { ...set, finishedAt: new Date() } });
}

export async function runSyncJob(accountId: string, syncId: string, work: (ctl: JobControl) => Promise<JobOutcome>, capMs = WALL_CLOCK_CAP_MS, graceMs = CAP_GRACE_MS): Promise<void> {
    const ctl: JobControl = {
        deadlineMs: Date.now() + capMs,
        progress: p => { SyncJob.updateOne({ accountId, syncId, state: 'running' }, { $set: p }).catch(() => {}); },
    };
    let timer: NodeJS.Timeout | undefined;
    const capped = new Promise<'cap'>(res => { timer = setTimeout(() => res('cap'), capMs); });
    try {
        const w = work(ctl);
        const out = await Promise.race([w, capped]);
        if (out === 'cap') {
            w.catch(() => undefined); // a late failure after the cap must not be an unhandled rejection
            // No new work starts after the deadline; give in-flight requests a bounded moment to settle before freeing the lock.
            await Promise.race([w.then(() => undefined, () => undefined), new Promise(r => setTimeout(r, graceMs))]);
            await finish(accountId, syncId, { state: 'partial', partial: true, partialReason: 'time_cap', partialMessage: TIME_CAP_MESSAGE });
        } else {
            await finish(accountId, syncId, {
                state: out.state, partial: out.state === 'partial', partialReason: out.partialReason, partialMessage: out.partialMessage, result: out.result,
            });
        }
        return;
    } catch (e: any) {
        console.error('[SyncJob] failed:', e?.message);
        // never reject: the caller does not await this, and an unhandled rejection kills Node 20
        await finish(accountId, syncId, { state: 'failed', error: 'sync_failed' }).catch(err => console.error('[SyncJob] could not record failure:', err?.name));
    } finally {
        if (timer) clearTimeout(timer);
    }
}

export const STALE_AFTER_HOURS = 24;

export async function getSyncStatus(accountId: string) {
    const job = await SyncJob.findOne({ accountId }).lean();
    // 3a G5 #6: the connections' current lookback wins unless a job is running (it ran with its own value)
    const conns = await ExchangeConnection.find({ accountId }, { lookbackDays: 1, lastSyncAt: 1 }).lean();
    const currentLookback = conns.length ? Math.max(...conns.map(c => c.lookbackDays ?? INGEST_DAYS_BACK)) : undefined;
    // How fresh the data is: the newest successful sync of any connection. Never synced (or no connection): unknown, so not "stale".
    const times = conns.map(c => c.lastSyncAt?.getTime()).filter((t): t is number => typeof t === 'number');
    const lastSyncAt = times.length ? new Date(Math.max(...times)) : undefined;
    const freshness = { lastSyncAt, stale: lastSyncAt ? Date.now() - lastSyncAt.getTime() > STALE_AFTER_HOURS * 3600_000 : null, staleAfterHours: STALE_AFTER_HOURS };
    if (!job) {
        const lookbackDays = currentLookback;
        return { state: 'idle' as const, symbolsDone: 0, symbolsTotal: 0, tradesAdded: 0, lookbackDays, ...freshness };
    }
    const lost = job.state === 'running' && job.syncLockExpiresAt.getTime() < Date.now();
    return {
        ...freshness,
        state: lost ? ('failed' as const) : job.state,
        syncId: job.syncId,
        symbolsDone: job.symbolsDone, symbolsTotal: job.symbolsTotal, tradesAdded: job.tradesAdded,
        lookbackDays: job.state === 'running' && !lost ? job.lookbackDays : (currentLookback ?? job.lookbackDays),
        partial: !!job.partial, partialReason: job.partialReason, partialMessage: job.partialMessage,
        error: lost ? 'lease_expired' : job.error,
        startedAt: job.startedAt, finishedAt: job.finishedAt,
        result: job.result,
    };
}
