import { ExchangeConnection } from '../models/ExchangeConnection';
import { SyncJob } from '../models/SyncJob';
import { OrderMeasurement } from '../models/OrderMeasurement';
import { usageSummary } from './usage';

export type OnboardingKey = 'connectKey' | 'firstSync' | 'firstMeasuredOrder' | 'firstSignedReport' | 'exportCheck';

export interface OnboardingStep {
    key: OnboardingKey;
    done: boolean;
    optional: boolean;
    /** connectKey: the exchanges connected. */
    exchanges?: string[];
    /** firstSync: the latest sync job's state ('none' when there is no job) and when it finished. */
    state?: string;
    finishedAt?: string | null;
    /** firstMeasuredOrder: orders with a measured shortfall (an order with an unmeasured reason is not one). */
    measuredOrders?: number;
}

/**
 * The account's real state for each onboarding step (read only; nothing here writes). `next` is the first required step that is not done,
 * or null when the required steps are all done; the optional export check never decides it.
 */
export async function onboardingState(accountId: string, now: Date = new Date()): Promise<{ steps: OnboardingStep[]; next: OnboardingKey | null }> {
    const [connections, job, measuredOrders, usage] = await Promise.all([
        ExchangeConnection.find({ accountId }, { exchange: 1, lastSyncAt: 1 }).lean(),
        SyncJob.findOne({ accountId }).lean(),
        OrderMeasurement.countDocuments({ accountId, shortfall: { $ne: null }, unmeasuredReason: null }),
        usageSummary(accountId, now),
    ]);
    // a finished first sync: a job that finished with its work done (done, or partial: some of the history was fetched), or a stored sync time
    const jobFinished = !!job && (job.state === 'done' || job.state === 'partial');
    const syncedBefore = connections.some(c => !!c.lastSyncAt);
    // The time served is the last SUCCESSFUL sync: the newest stored sync time of any connection, else the latest job's finish when that job
    // finished its work. A failed re-sync after a good one never gives its own finish time (review of server features 2, finding 2).
    const syncTimes = connections.map(c => c.lastSyncAt?.getTime()).filter((t): t is number => typeof t === 'number');
    const syncTime = syncTimes.length ? new Date(Math.max(...syncTimes)).toISOString() : (jobFinished && job?.finishedAt ? job.finishedAt.toISOString() : null);
    const steps: OnboardingStep[] = [
        { key: 'connectKey', done: connections.length > 0, optional: false, exchanges: connections.map(c => c.exchange).sort() },
        { key: 'firstSync', done: jobFinished || syncedBefore, optional: false, state: job?.state ?? 'none', finishedAt: syncTime },
        { key: 'firstMeasuredOrder', done: measuredOrders > 0, optional: false, measuredOrders },
        { key: 'firstSignedReport', done: usage.signedReport.total > 0, optional: false },
        { key: 'exportCheck', done: usage.exportCheck.total > 0, optional: true },
    ];
    return { steps, next: steps.find(s => !s.optional && !s.done)?.key ?? null };
}
