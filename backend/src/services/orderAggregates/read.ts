/**
 * Answers of `GET /audit/orders-summary` and `GET /audit/cost-by-day` from the stored aggregates (phase A, 2026-12-05).
 * Each function returns the same body the read-time code returned (`orderSummaryLegacy.ts`, which stays as the fallback and as the
 * oracle of the property test), or `null` when the account has no current build, so the caller falls back to the old path.
 *
 * Which parts of a window come from where:
 *  - a UTC day wholly inside the window: its stored bucket;
 *  - a day the window cuts (a window that starts or ends inside a day): computed from the raw documents of the cut part, because the
 *    figures of a part of a day cannot be taken from the day's total;
 *  - a day with a dirty mark (it changed after its bucket was written): computed from the raw documents of the whole day.
 * Marks are read BEFORE the buckets (see store.ts for why), and a build that changed during the read is retried once.
 */
import { Order } from '../../models/Order';
import { OrderAggregate, OrderAggregateDirty } from '../../models/OrderAggregate';
import { isClosed, parseWindow, previousOf, windowEcho, MIN_WINDOW_ORDERS, type ClosedWindow, type TimeWindow, type PreviousStatus } from '../window';
import { coveringRange } from '../windowedReads';
import { MAX_LISTED_DAYS, type DayRow } from '../costByDay';
import { mergeBuckets } from './merge';
import { dayFiguresOf, summaryOf } from './finalize';
import { isoDay, NULL_DAY, rawNull, rawRange, rawRangeParts, dayRange, readMeta } from './store';
import { AGGREGATE_SCHEMA_VERSION, type Bucket } from './types';

const DAY_MS = 86_400_000;

export interface WindowQuery { from?: string; to?: string; compare?: 'previous' }

interface Ctx { accountId: string; byDay: Map<string, Bucket[]>; dirty: Set<string> }

/** Marks first, then the buckets of the covering range; null when there is no current build. */
async function loadContext(accountId: string, covering: TimeWindow, retry = true): Promise<Ctx | null> {
    const meta = await readMeta(accountId);
    if (!meta) return null;
    const dirty = new Set((await OrderAggregateDirty.find({ accountId }, { day: 1 }).lean()).map(d => d.day));
    const whole = !covering.from && !covering.to;
    const day: Record<string, string> = {};
    if (covering.from) day.$gte = isoDay(covering.from);
    if (covering.to) day.$lte = isoDay(covering.to);
    if (!whole) day.$ne = NULL_DAY;
    const docs = await OrderAggregate.find({ accountId, buildId: meta.buildId, schemaVersion: AGGREGATE_SCHEMA_VERSION, ...(whole ? {} : { day }) }).lean();
    const after = await readMeta(accountId);
    if (!after || after.buildId !== meta.buildId) return retry ? loadContext(accountId, covering, false) : null;
    const byDay = new Map<string, Bucket[]>();
    for (const d of docs) { const l = byDay.get(d.day); if (l) l.push(d.bucket as unknown as Bucket); else byDay.set(d.day, [d.bucket as unknown as Bucket]); }
    return { accountId, byDay, dirty };
}

async function dayBucket(ctx: Ctx, day: string): Promise<Bucket> {
    if (ctx.dirty.has(day)) {
        if (day === NULL_DAY) return rawNull(ctx.accountId);
        const [a, b] = dayRange(day);
        return mergeBuckets(await rawRangeParts(ctx.accountId, a, b));
    }
    return mergeBuckets(ctx.byDay.get(day) ?? []);
}

/** The buckets of a window, one per UTC day it touches (a cut day holds only the cut part). The whole-history window adds the `null` bucket. */
export async function windowSegments(ctx: Ctx, w: TimeWindow): Promise<Map<string, Bucket>> {
    const out = new Map<string, Bucket>();
    const from = w.from ? w.from.getTime() : null, to = w.to ? w.to.getTime() : null;
    const F = from === null ? -Infinity : Math.ceil(from / DAY_MS) * DAY_MS;   // first midnight inside the window
    const T = to === null ? Infinity : Math.floor(to / DAY_MS) * DAY_MS;       // last midnight inside the window (the end is exclusive)
    const cut = async (a: number, b: number) => { out.set(isoDay(a), await rawRange(ctx.accountId, new Date(a), new Date(b))); };
    if (from !== null && to !== null && F > T) { await cut(from, to); return out; }   // inside one day, not covering it
    if (from !== null && from < F) await cut(from, F);
    if (to !== null && T < to) await cut(T, to);
    const lo = F === -Infinity ? null : isoDay(F), hi = T === Infinity ? null : isoDay(T);
    const inRange = (d: string) => d !== NULL_DAY && (lo === null || d >= lo) && (hi === null || d < hi);
    for (const d of new Set([...ctx.byDay.keys(), ...ctx.dirty])) if (inRange(d)) out.set(d, await dayBucket(ctx, d));
    if (from === null && to === null && (ctx.byDay.has(NULL_DAY) || ctx.dirty.has(NULL_DAY))) out.set(NULL_DAY, await dayBucket(ctx, NULL_DAY));
    return out;
}

const merged = (m: Map<string, Bucket>) => mergeBuckets([...m.values()]);

/** `window.previousStatus` from a count: the orders of the previous window, and the account's first order for the reason. */
async function previousStatusOf(accountId: string, w: ClosedWindow, n: number, minimum = MIN_WINDOW_ORDERS): Promise<PreviousStatus> {
    if (n >= minimum) return { available: true, orders: n };
    const first = await Order.findOne({ accountId }, { createdAt: 1 }).sort({ createdAt: 1 }).lean();
    const t = first ? new Date(first.createdAt).getTime() : null;
    const reason = t === null || t >= w.from.getTime() ? 'no_orders_before' : 'too_few_orders';
    return { available: false, reason, orders: n, minimum, firstOrderAt: t === null ? null : new Date(t).toISOString() };
}

export async function aggregateOrdersSummary(accountId: string, q: WindowQuery): Promise<Record<string, unknown> | null> {
    const w = parseWindow(q);
    const compare = q.compare === 'previous';
    const ctx = await loadContext(accountId, coveringRange(w, compare));
    if (!ctx) return null;
    if (!(await Order.exists({ accountId }))) return { available: false, reason: 'no_orders' };
    const cur = merged(await windowSegments(ctx, w));
    const echo = windowEcho(w);
    if (cur.orders === 0) return { available: false, reason: 'no_orders_in_window', window: echo };
    const body: Record<string, unknown> = { available: true, ...summaryOf(cur), window: echo };
    if (compare && isClosed(w)) {
        const prevW = previousOf(w);
        const prev = merged(await windowSegments(ctx, prevW));
        const status = await previousStatusOf(accountId, w, prev.orders);
        body.previous = status.available ? { window: windowEcho(prevW), ...status, figures: summaryOf(prev) } : { window: windowEcho(prevW), ...status };
    }
    return body;
}

const nullRow = (day: string, index: number | null): DayRow => ({ day, index, orders: 0, totalUsd: null, feesUsd: null, unfilledUsd: null, executionUsd: null });

/** `costByDay.costByDay`'s layout (every UTC day of a closed window up to MAX_LISTED_DAYS, else only the days with orders) over stored buckets. */
export function layoutDays(byDay: Map<string, Bucket>, w: ClosedWindow | null): DayRow[] {
    const mk = (day: string, index: number | null): DayRow => { const b = byDay.get(day); return b && b.orders > 0 ? { day, index, ...dayFiguresOf(b) } : nullRow(day, index); };
    const withOrders = [...byDay.entries()].filter(([, b]) => b.orders > 0).map(([d]) => d).sort();
    if (w) {
        const startDay = Date.parse(isoDay(w.from));
        const n = Math.ceil((w.to.getTime() - startDay) / DAY_MS);
        if (n <= MAX_LISTED_DAYS) return Array.from({ length: n }, (_, i) => mk(isoDay(startDay + i * DAY_MS), i));
        return withOrders.map(d => mk(d, Math.round((Date.parse(d) - startDay) / DAY_MS)));
    }
    return withOrders.map(d => mk(d, null));
}

export async function aggregateCostByDay(accountId: string, q: WindowQuery): Promise<Record<string, unknown> | null> {
    const w = parseWindow(q);
    const compare = q.compare === 'previous';
    const ctx = await loadContext(accountId, coveringRange(w, compare));
    if (!ctx) return null;
    if (!(await Order.exists({ accountId }))) return { available: false, reason: 'no_orders' };
    const echo = windowEcho(w);
    const cur = await windowSegments(ctx, w);
    if (echo && merged(cur).orders === 0) return { available: false, reason: 'no_orders_in_window', window: echo };
    const body: Record<string, unknown> = { available: true, window: echo, days: layoutDays(cur, isClosed(w) ? w : null) };
    if (compare && isClosed(w)) {
        const prevW = previousOf(w);
        const prev = await windowSegments(ctx, prevW);
        const status = await previousStatusOf(accountId, w, merged(prev).orders);
        body.previous = { window: windowEcho(prevW), ...status, ...(status.available ? { days: layoutDays(prev, prevW) } : {}) };
    }
    return body;
}
