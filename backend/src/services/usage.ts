import { UsageCounter, USAGE_KINDS, type UsageKind } from '../models/UsageCounter';
import { VALID_DEMO_USERS } from '../middleware/resolveAccount';

/** The UTC day of an instant, `YYYY-MM-DD`. */
export const dayOf = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * Count one use. Never throws (a counter must not break the action it counts) and never counts a demo account
 * (a demo account has no use of its own).
 */
export async function recordUsage(accountId: string, kind: UsageKind, now: Date = new Date()): Promise<void> {
    if (!accountId || VALID_DEMO_USERS.has(accountId)) return;
    try {
        await UsageCounter.updateOne({ accountId, kind, day: dayOf(now) }, { $inc: { count: 1 } }, { upsert: true });
    } catch (e) {
        console.error('[usage] not recorded:', (e as Error)?.name);
    }
}

export interface UsageCount { today: number; month: number; total: number }
export type UsageSummary = Record<UsageKind, UsageCount>;

/** What the account has done, counted by the server: today and this month by the UTC calendar, and all time since counting began. */
export async function usageSummary(accountId: string, now: Date = new Date()): Promise<UsageSummary> {
    const today = dayOf(now);
    const month = today.slice(0, 7);
    const out = Object.fromEntries(USAGE_KINDS.map(k => [k, { today: 0, month: 0, total: 0 }])) as UsageSummary;
    const rows = await UsageCounter.find({ accountId }).lean();
    for (const r of rows) {
        const c = out[r.kind];
        if (!c) continue;
        c.total += r.count;
        if (r.day.slice(0, 7) === month) c.month += r.count;
        if (r.day === today) c.today += r.count;
    }
    return out;
}
