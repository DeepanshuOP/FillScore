import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { Order } from '../../../models/Order';
import { OrderAggregate, OrderAggregateDirty, OrderAggregateMeta } from '../../../models/OrderAggregate';
import { markDirty, rebuildAccount, refreshDay, refreshSweep, deleteAccountAggregates } from '../store';

// Reviewer findings 2 and 3 on phase A (2026-12-05): the sweeper must not be starved by accounts that have no build, and a mark must
// survive a full rebuild that is in progress.
const BUILT = 'proto-built';
const GHOSTS = Array.from({ length: 25 }, (_, i) => `proto-ghost-${String(i).padStart(2, '0')}`);
const D = (s: string) => new Date(s);
const insertOrder = (accountId: string, orderId: string, createdAt: string) => Order.collection.insertOne({
    accountId, exchange: 'binance', symbol: 'BTCUSDT', orderId, side: 'BUY', type: 'MARKET', origQty: 1, executedQty: 1, status: 'FILLED',
    restingMs: null, createdAt: D(createdAt), updatedAt: D(createdAt), dataSource: 'real-user',
} as never);
const mark = (accountId: string, day: string) => OrderAggregateDirty.findOne({ accountId, day }).lean();

beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await Promise.all([Order.init(), OrderAggregate.init(), OrderAggregateMeta.init(), OrderAggregateDirty.init()]);
});
afterAll(async () => {
    for (const id of [BUILT, ...GHOSTS]) { await Order.deleteMany({ accountId: id }); await deleteAccountAggregates(id); }
});

describe('a mark survives a rebuild that is in progress', () => {
    it('refreshDay writes the day but keeps the mark while the meta says a rebuild started less than two hours ago', async () => {
        await insertOrder(BUILT, 'o1', '2024-05-01T10:00:00Z');
        await rebuildAccount(BUILT);
        await insertOrder(BUILT, 'o2', '2024-05-01T11:00:00Z');
        await markDirty(BUILT, ['2024-05-01']);
        await OrderAggregateMeta.updateOne({ accountId: BUILT }, { $set: { rebuildingSince: new Date() } });
        expect(await refreshDay(BUILT, '2024-05-01')).toBe('kept_dirty');
        expect(await mark(BUILT, '2024-05-01')).not.toBeNull();
    });

    it('a rebuild marker older than two hours (a rebuild that died) is ignored, so marks are not kept for ever', async () => {
        await OrderAggregateMeta.updateOne({ accountId: BUILT }, { $set: { rebuildingSince: new Date(Date.now() - 3 * 3600 * 1000) } });
        expect(await refreshDay(BUILT, '2024-05-01')).toBe('refreshed');
        expect(await mark(BUILT, '2024-05-01')).toBeNull();
    });

    it('a finished rebuild clears the marker and keeps the marks that were written meanwhile', async () => {
        await markDirty(BUILT, ['2024-05-01']);
        await OrderAggregateMeta.updateOne({ accountId: BUILT }, { $set: { rebuildingSince: new Date() } });
        await rebuildAccount(BUILT);
        const meta = (await OrderAggregateMeta.findOne({ accountId: BUILT }).lean()) as unknown as { rebuildingSince?: Date };
        expect(meta.rebuildingSince ?? null).toBeNull();
        expect(await mark(BUILT, '2024-05-01')).not.toBeNull();             // a rebuild never deletes marks
    });
});

describe('the sweeper is not starved by accounts without a build', () => {
    it('with 25 unbuilt accounts holding marks, a sweep of 20 still refreshes the built account', async () => {
        await OrderAggregateDirty.deleteMany({ accountId: BUILT });
        for (const g of GHOSTS) await markDirty(g, ['2024-05-01']);          // no build for these: refreshDay keeps their marks
        await insertOrder(BUILT, 'o3', '2024-05-02T10:00:00Z');
        await markDirty(BUILT, ['2024-05-02']);                              // 'proto-built' sorts before 'proto-ghost-*', so sort order alone would not starve it: use a later name
        const late = 'proto-zzz-built';
        await insertOrder(late, 'z1', '2024-05-01T10:00:00Z');
        await rebuildAccount(late);
        await insertOrder(late, 'z2', '2024-05-01T12:00:00Z');
        await markDirty(late, ['2024-05-01']);
        try {
            const n = await refreshSweep(20);
            expect(n).toBeGreaterThanOrEqual(1);
            expect(await mark(late, '2024-05-01')).toBeNull();                  // swept although 25 unbuilt accounts hold older marks
            expect(await mark(GHOSTS[0], '2024-05-01')).not.toBeNull();         // the unbuilt accounts' marks are untouched
        } finally {
            await Order.deleteMany({ accountId: late }); await deleteAccountAggregates(late);
        }
    });
});
