/**
 * Writing the aggregates (phase A, 2026-12-05). The rules that keep a reader from seeing a wrong answer:
 *  1. A writer of orders, fills or measurements writes its data FIRST, then marks the affected UTC days dirty (`markDirty`, `$inc seq`).
 *  2. A refresh reads the mark (and its `seq`), recomputes the day from the raw documents, replaces the day's stored parts, and deletes
 *     the mark only when `seq` is unchanged and the build is still the one it wrote to. A write that lands during a refresh therefore
 *     leaves its mark behind.
 *  3. A reader reads the marks FIRST, then the buckets, and computes any marked day from the raw documents (read.ts).
 *  4. A full rebuild writes a new build id, flips the meta document, then deletes the old build. It never deletes marks.
 */
import { randomBytes } from 'crypto';
import { Order } from '../../models/Order';
import { Trade } from '../../models/Trade';
import { OrderMeasurement } from '../../models/OrderMeasurement';
import { OrderAggregate, OrderAggregateDirty, OrderAggregateMeta } from '../../models/OrderAggregate';
import { contribute, type BucketFill, type BucketOrder } from './contribution';
import { mergeBuckets } from './merge';
import { AGGREGATE_SCHEMA_VERSION, type Bucket } from './types';
import type { MeasurementLike } from '../orderSummary';

const DAY_MS = 86_400_000;
/** The day key of the whole-history bucket (measurements that follow no stored order). */
export const NULL_DAY = 'null';
/** Orders per stored part: a day with more is stored in several documents (a bucket holds about 8 numbers per order). */
export const PART_ORDERS = 20_000;
const IN_CHUNK = 5_000;

const ORDER_FIELDS = { exchange: 1, symbol: 1, orderId: 1, type: 1, status: 1, origQty: 1, executedQty: 1, restingMs: 1, createdAt: 1 };
const FILL_FIELDS = { exchange: 1, tradeId: 1, symbol: 1, orderId: 1, executedAt: 1 };
const MEASUREMENT_FIELDS = { exchange: 1, symbol: 1, orderId: 1, shortfall: 1, unmeasuredReason: 1 };

export const isoDay = (d: Date | string | number) => new Date(d).toISOString().slice(0, 10);
export const dayRange = (day: string): [Date, Date] => { const a = Date.parse(`${day}T00:00:00.000Z`); return [new Date(a), new Date(a + DAY_MS)]; };
const keyOf = (o: { orderId?: string | null; exchange?: string; symbol?: string }) => `${o.exchange ?? ''}|${o.symbol ?? ''}|${o.orderId ?? ''}`;
const chunks = <T>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };

// ---- marks ------------------------------------------------------------------------------------------------------------------------

/** Mark days dirty. `null` is the whole-history bucket. Call AFTER the data write. Never throws into a sync (the caller may ignore it). */
export async function markDirty(accountId: string, days: Array<string | Date | null>): Promise<void> {
    const keys = new Set(days.map(d => (d === null ? NULL_DAY : typeof d === 'string' ? d.slice(0, 10) : isoDay(d))));
    if (keys.size === 0) return;
    const now = new Date();
    await OrderAggregateDirty.bulkWrite([...keys].map(day => ({
        updateOne: { filter: { accountId, day }, update: { $inc: { seq: 1 }, $set: { markedAt: now } }, upsert: true },
    })));
}

export async function readMeta(accountId: string) {
    const m = await OrderAggregateMeta.findOne({ accountId }).lean();
    return m && m.schemaVersion === AGGREGATE_SCHEMA_VERSION ? m : null;
}

// ---- raw reads: one time range of one UTC day -> parts --------------------------------------------------------------------------------

/**
 * The bucket parts of the orders PLACED in [a, b) (a range inside one UTC day), with their fills and measurements, and the orphan fills
 * EXECUTED in [a, b) (fills whose order is not stored). The same rule as `window.selectWindow`: an order's fills and measurement follow
 * the order; a fill with no stored order belongs by its own time. Used for a whole day (a refresh) and for the part of a day a window cuts.
 */
export async function rawRangeParts(accountId: string, a: Date, b: Date): Promise<Bucket[]> {
    const orders = await Order.find({ accountId, createdAt: { $gte: a, $lt: b } }, ORDER_FIELDS).lean() as unknown as BucketOrder[];
    const orderIds = [...new Set(orders.map(o => String(o.orderId)))];
    const keys = new Set(orders.map(keyOf));
    const fills: BucketFill[] = [];
    const measurements: MeasurementLike[] = [];
    for (const ids of chunks(orderIds, IN_CHUNK)) {
        const [fs, ms] = await Promise.all([
            Trade.find({ accountId, orderId: { $in: ids } }, FILL_FIELDS).lean(),
            OrderMeasurement.find({ accountId, orderId: { $in: ids } }, MEASUREMENT_FIELDS).lean(),
        ]);
        for (const f of fs as unknown as BucketFill[]) if (keys.has(keyOf(f))) fills.push(f);
        for (const m of ms as unknown as MeasurementLike[]) if (keys.has(keyOf(m))) measurements.push(m);
    }
    // fills executed in the range whose order was placed elsewhere: they follow that order unless it is not stored
    const candidates = await Trade.find({ accountId, executedAt: { $gte: a, $lt: b } }, FILL_FIELDS).lean() as unknown as BucketFill[];
    const orphanFills: BucketFill[] = [];
    const maybe: BucketFill[] = [];
    for (const f of candidates) {
        if (!f.orderId) orphanFills.push(f);
        else if (!keys.has(keyOf(f))) maybe.push(f);
    }
    if (maybe.length) {
        const triples = new Map<string, { exchange?: string; symbol: string; orderId: string }>();
        for (const f of maybe) triples.set(keyOf(f), { exchange: f.exchange, symbol: f.symbol, orderId: String(f.orderId) });
        const stored = new Set<string>();
        for (const part of chunks([...triples.values()], 500)) {
            const found = await Order.find({ accountId, $or: part } as never, { exchange: 1, symbol: 1, orderId: 1 }).lean();
            for (const o of found as unknown as Array<{ exchange: string; symbol: string; orderId: string }>) stored.add(keyOf(o));
        }
        for (const f of maybe) if (!stored.has(keyOf(f))) orphanFills.push(f);
    }
    if (orders.length === 0) return [contribute({ orders: [], fills: [], measurements: [], orphanFills })];
    const parts: Bucket[] = [];
    chunks(orders, PART_ORDERS).forEach((os, i) => {
        const ks = new Set(os.map(keyOf));
        parts.push(contribute({
            orders: os, fills: fills.filter(f => ks.has(keyOf(f))), measurements: measurements.filter(m => ks.has(keyOf(m))),
            orphanFills: i === 0 ? orphanFills : [],
        }));
    });
    return parts;
}

export async function rawRange(accountId: string, a: Date, b: Date): Promise<Bucket> {
    return mergeBuckets(await rawRangeParts(accountId, a, b));
}

/** The whole-history bucket: measurements that follow no stored order. Scans the account's measurements (rebuild and a marked null day only). */
export async function rawNull(accountId: string): Promise<Bucket> {
    const stored = new Set((await Order.find({ accountId }, { exchange: 1, symbol: 1, orderId: 1 }).lean() as unknown as Array<{ exchange: string; symbol: string; orderId: string }>).map(keyOf));
    const orphans: MeasurementLike[] = [];
    for await (const m of OrderMeasurement.find({ accountId }, MEASUREMENT_FIELDS).lean().cursor()) {
        if (!stored.has(keyOf(m as never))) orphans.push(m as unknown as MeasurementLike);
    }
    return contribute({ orders: [], fills: [], measurements: [], orphanMeasurements: orphans });
}

const isEmpty = (b: Bucket) => b.orders === 0 && b.fills === 0 && b.measurements === 0;

// ---- storing a day ----------------------------------------------------------------------------------------------------------------

async function replaceDay(accountId: string, buildId: string, day: string, parts: Bucket[]) {
    const live = parts.filter(p => !isEmpty(p));
    for (let i = 0; i < live.length; i++) {
        await OrderAggregate.updateOne({ accountId, buildId, day, part: i },
            { $set: { schemaVersion: AGGREGATE_SCHEMA_VERSION, bucket: live[i] as unknown as Record<string, unknown> } }, { upsert: true });
    }
    await OrderAggregate.deleteMany({ accountId, buildId, day, part: { $gte: live.length } });
}

async function partsOfDay(accountId: string, day: string): Promise<Bucket[]> {
    if (day === NULL_DAY) return [await rawNull(accountId)];
    const [a, b] = dayRange(day);
    return rawRangeParts(accountId, a, b);
}

const REBUILD_STALE_MS = 2 * 3600 * 1000;

export type RefreshResult = 'no_build' | 'clean' | 'refreshed' | 'kept_dirty';

/** Recompute one marked day from the raw documents. See the rules at the top of this file. */
export async function refreshDay(accountId: string, day: string): Promise<RefreshResult> {
    const meta = await readMeta(accountId);
    if (!meta) return 'no_build';
    const mark = await OrderAggregateDirty.findOne({ accountId, day }).lean();
    if (!mark) return 'clean';
    await replaceDay(accountId, meta.buildId, day, await partsOfDay(accountId, day));
    const after = await readMeta(accountId);
    if (!after || after.buildId !== meta.buildId) return 'kept_dirty';   // a rebuild flipped meanwhile: the next refresh writes to the new build
    // A rebuild that started before this point may have read the day before the write this mark stands for, and will flip to a build that
    // lacks it: keep the mark until the rebuild is over (a marker older than REBUILD_STALE_MS is a rebuild that died, and is ignored).
    if (after.rebuildingSince && Date.now() - new Date(after.rebuildingSince).getTime() < REBUILD_STALE_MS) return 'kept_dirty';
    const del = await OrderAggregateDirty.deleteOne({ accountId, day, seq: mark.seq });
    return del.deletedCount ? 'refreshed' : 'kept_dirty';
}

/** Refresh every marked day of one account (oldest mark first, at most `limit`). Returns how many days were refreshed. */
export async function refreshAccount(accountId: string, limit = 400): Promise<number> {
    const marks = await OrderAggregateDirty.find({ accountId }).sort({ markedAt: 1 }).limit(limit).lean();
    let n = 0;
    for (const m of marks) if ((await refreshDay(accountId, m.day)) === 'refreshed') n++;
    return n;
}

/** One sweep for the background tick: accounts that have marks and a build. Bounded, so one tick cannot run long. */
export async function refreshSweep(maxAccounts = 20): Promise<number> {
    // Only accounts that have a build: an account without one keeps its marks (refreshDay answers no_build), and must not use up the
    // bounded slots of a tick (reviewer, phase A).
    const marked = await OrderAggregateDirty.distinct('accountId') as string[];
    const built = new Set((await OrderAggregateMeta.find({ accountId: { $in: marked }, schemaVersion: AGGREGATE_SCHEMA_VERSION }, { accountId: 1 }).lean()).map(m => String(m.accountId)));
    const accounts = marked.filter(id => built.has(String(id))).slice(0, maxAccounts);
    let n = 0;
    for (const id of accounts) n += await refreshAccount(String(id), 100);
    return n;
}

// ---- full rebuild -----------------------------------------------------------------------------------------------------------------

const DAY_GROUP = (field: string) => ({ $dateToString: { format: '%Y-%m-%d', date: `$${field}`, timezone: 'UTC' } });

export interface RebuildResult { accountId: string; buildId: string; days: number; orders: number; ms: number }

export async function rebuildAccount(accountId: string): Promise<RebuildResult> {
    const t0 = Date.now();
    const buildId = randomBytes(8).toString('hex');
    // Before reading any raw data: tell refreshes not to delete marks (no upsert: with no meta nobody reads or refreshes this account).
    await OrderAggregateMeta.updateOne({ accountId }, { $set: { rebuildingSince: new Date() } });
    const [od, fd] = await Promise.all([
        Order.aggregate([{ $match: { accountId } }, { $group: { _id: DAY_GROUP('createdAt') } }]),
        Trade.aggregate([{ $match: { accountId } }, { $group: { _id: DAY_GROUP('executedAt') } }]),
    ]);
    const days = [...new Set([...od, ...fd].map(r => r._id as string).filter(Boolean))].sort();
    let orders = 0, stored = 0;
    for (const day of days) {
        const parts = await partsOfDay(accountId, day);
        orders += parts.reduce((s, p) => s + p.orders, 0);
        await replaceDay(accountId, buildId, day, parts);
        if (parts.some(p => !isEmpty(p))) stored++;
    }
    await replaceDay(accountId, buildId, NULL_DAY, [await rawNull(accountId)]);
    await OrderAggregateMeta.updateOne({ accountId },
        { $set: { buildId, schemaVersion: AGGREGATE_SCHEMA_VERSION, builtAt: new Date(), days: stored, rebuildingSince: null } }, { upsert: true });
    await OrderAggregate.deleteMany({ accountId, buildId: { $ne: buildId } });
    return { accountId, buildId, days: stored, orders, ms: Date.now() - t0 };
}

/** Account deletion: aggregates, meta and marks go with the account. */
export async function deleteAccountAggregates(accountId: string): Promise<void> {
    await Promise.all([OrderAggregate.deleteMany({ accountId }), OrderAggregateMeta.deleteMany({ accountId }), OrderAggregateDirty.deleteMany({ accountId })]);
}
