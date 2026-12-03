/**
 * Time windows for the audit read routes (orders of 2026-12-03, step 1). A window is [from, to) in UTC: the start is
 * inclusive, the end exclusive, and either end can be open (null). The whole history is the window with both ends open.
 *
 * Membership: an order belongs to a window by its placement time (createdAt); its fills and its measurement follow the
 * order, even when a fill happened after the window's end. A fill with no stored order belongs by its own execution time.
 * Sums and counts are taken over what a window selects; nothing is estimated here and the measured grade is not recomputed
 * per window.
 */
import { parseUtcInstant } from '../validation/schemas';

/** The fewest orders a previous window must hold before its figures are shown: the floor the ranking (MIN_GROUP_N) and
 *  the measured grade (20 fills) use. Below it the previous period reads "insufficient data". */
export const MIN_WINDOW_ORDERS = 20;
const DAY_MS = 86_400_000;

export interface TimeWindow { from: Date | null; to: Date | null }
export interface ClosedWindow { from: Date; to: Date }

export function parseWindow(q: { from?: string; to?: string }): TimeWindow {
    return { from: q.from ? parseUtcInstant(q.from) : null, to: q.to ? parseUtcInstant(q.to) : null };
}

export const isClosed = (w: TimeWindow): w is ClosedWindow => w.from !== null && w.to !== null;

export function inWindow(at: Date | string | number, w: TimeWindow): boolean {
    const t = new Date(at).getTime();
    if (!Number.isFinite(t)) return false;
    if (w.from && t < w.from.getTime()) return false;
    if (w.to && t >= w.to.getTime()) return false;
    return true;
}

/** The window of the same length that ends where this one starts. */
export function previousOf(w: ClosedWindow): ClosedWindow {
    const len = w.to.getTime() - w.from.getTime();
    return { from: new Date(w.from.getTime() - len), to: new Date(w.from.getTime()) };
}

/** What the response says about the window it was computed over; null for the whole history. */
export function windowEcho(w: TimeWindow) {
    if (!w.from && !w.to) return null;
    return {
        from: w.from ? w.from.toISOString() : null,
        to: w.to ? w.to.toISOString() : null,
        days: isClosed(w) ? (w.to.getTime() - w.from.getTime()) / DAY_MS : null,
    };
}

type Keyed = { exchange?: string; symbol?: string; orderId?: string | null };
const keyOf = (x: Keyed) => `${x.exchange ?? ''}|${x.symbol ?? ''}|${x.orderId ?? ''}`;

/** The orders placed in the window, the fills of those orders, the fills that have no stored order but were executed in the
 *  window, and the measurements of the selected orders. An open window returns its input as it is. */
export function selectWindow<O extends Keyed & { createdAt: Date | string }, F extends Keyed & { executedAt: Date | string }, M extends Keyed>(
    orders: O[], fills: F[], measurements: M[], w: TimeWindow,
): { orders: O[]; fills: F[]; measurements: M[] } {
    if (!w.from && !w.to) return { orders, fills, measurements };
    const inOrders = orders.filter(o => inWindow(o.createdAt, w));
    const keys = new Set(inOrders.map(keyOf));
    const stored = new Set(orders.map(keyOf));
    return {
        orders: inOrders,
        fills: fills.filter(f => (f.orderId && stored.has(keyOf(f))) ? keys.has(keyOf(f)) : inWindow(f.executedAt, w)),
        measurements: measurements.filter(m => keys.has(keyOf(m))),
    };
}

const ymd = (y: number, m0: number) => `${y + Math.floor(m0 / 12)}-${String((m0 % 12) + 1).padStart(2, '0')}-01`;

/** The UTC calendar months that hold orders (by placement time), oldest first, for the period picker: `from` is the month's
 *  first day and `to` the next month's first day, so `from`/`to` are directly a window; `orders` is the count in it. */
export function monthsWithOrders(orders: Array<{ createdAt: Date | string }>) {
    const counts = new Map<string, { y: number; m0: number; n: number }>();
    for (const o of orders) {
        const d = new Date(o.createdAt);
        if (!Number.isFinite(d.getTime())) continue;
        const y = d.getUTCFullYear(), m0 = d.getUTCMonth(), key = ymd(y, m0).slice(0, 7);
        const c = counts.get(key);
        if (c) c.n++; else counts.set(key, { y, m0, n: 1 });
    }
    return [...counts.entries()].sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([month, c]) => ({ month, from: ymd(c.y, c.m0), to: ymd(c.y, c.m0 + 1), orders: c.n }));
}

export type PreviousStatus =
    | { available: true; orders: number }
    | { available: false; reason: 'no_orders_before' | 'too_few_orders'; orders: number; minimum: number; firstOrderAt: string | null };

/**
 * Whether the window before `w` holds enough orders to be shown. `no_orders_before`: the account's first order is not
 * earlier than the window's start, so there is nothing before it to compare with. `too_few_orders`: orders exist there
 * but fewer than the minimum. The served `orders` and `minimum` are the numbers the page names.
 */
export function previousStatus(orders: Array<{ createdAt: Date | string }>, w: ClosedWindow, minimum = MIN_WINDOW_ORDERS): PreviousStatus {
    const prev = previousOf(w);
    const n = orders.filter(o => inWindow(o.createdAt, prev)).length;
    if (n >= minimum) return { available: true, orders: n };
    const times = orders.map(o => new Date(o.createdAt).getTime()).filter(Number.isFinite);
    const first = times.length ? Math.min(...times) : null;
    const reason = first === null || first >= w.from.getTime() ? 'no_orders_before' : 'too_few_orders';
    return { available: false, reason, orders: n, minimum, firstOrderAt: first === null ? null : new Date(first).toISOString() };
}
