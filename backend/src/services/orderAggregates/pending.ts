/**
 * The days a sync touched, collected while it writes and marked dirty when it flushes (phase A, 2026-12-05; rules in store.ts).
 * A writer calls `queueFill` / `queueOrder` right after a data write; the sync ends with `flushPending`, which writes the marks. The
 * queue lives in this process: if the process dies between a data write and the flush, those days are stale until the next write to
 * them or a rebuild (stated in docs/PERFORMANCE.md). A flush never throws into a sync.
 */
import { Order } from '../../models/Order';
import { markDirty, NULL_DAY } from './store';

interface OrderKey { exchange?: string; symbol: string; orderId: string }
interface Pending { days: Set<string>; orders: Map<string, OrderKey> }
const pending = new Map<string, Pending>();

const slot = (accountId: string): Pending => { let p = pending.get(accountId); if (!p) { p = { days: new Set(), orders: new Map() }; pending.set(accountId, p); } return p; };
const day = (d: Date | string | number) => new Date(d).toISOString().slice(0, 10);

/** A fill was stored: its execution day changed, and so did the day of the order it follows (resolved at the flush). */
export function queueFill(accountId: string, executedAt: Date | string, order?: OrderKey) {
    const p = slot(accountId);
    p.days.add(day(executedAt));
    if (order) p.orders.set(`${order.exchange ?? ''}|${order.symbol}|${order.orderId}`, order);
}

/** An order was stored or updated: the day it was placed changed. `newlyStored`: the order did not exist before, so a measurement stored
 *  earlier for it was an orphan in the whole-history ("null") bucket and now belongs to the order's day: that bucket changes too. */
export function queueOrder(accountId: string, createdAt: Date | string, newlyStored = false) {
    const p = slot(accountId);
    p.days.add(day(createdAt));
    if (newlyStored) p.days.add(NULL_DAY);
}

/** `mark` is injectable for tests. On a failure the queue is put back (merged with anything queued meanwhile), so the days are marked by
 *  the next flush rather than lost. */
export async function flushPending(accountId: string, mark: (accountId: string, days: string[]) => Promise<unknown> = markDirty): Promise<void> {
    const p = pending.get(accountId);
    if (!p) return;
    pending.delete(accountId);
    try {
        const all = new Set(p.days);
        const keys = [...p.orders.values()];
        for (let i = 0; i < keys.length; i += 500) {
            const found = await Order.find({ accountId, $or: keys.slice(i, i + 500) } as never, { createdAt: 1 }).lean();
            for (const o of found) all.add(day((o as { createdAt: Date }).createdAt));
        }
        await mark(accountId, [...all]);
    } catch (e: any) {
        const q = slot(accountId);
        for (const d of p.days) q.days.add(d);
        for (const [k, v] of p.orders) q.orders.set(k, v);
        console.error('[aggregates] flush failed, kept for the next flush:', e?.name);   // by name only
    }
}
