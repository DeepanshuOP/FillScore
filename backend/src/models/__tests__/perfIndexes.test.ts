import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { Trade } from '../Trade';
import { Order } from '../Order';
import { OrderMeasurement } from '../OrderMeasurement';

// Performance lab, B3 (docs/PERFORMANCE.md): the compound indexes the explain("executionStats") plans called for. The plans before: fills page
// = IXSCAN(accountId_1) examining all 100,000 fills + an in-memory SORT; a month of orders = IXSCAN on the unique key examining all 40,000;
// the fills / measurements of 500 orders = a scan of the whole account. A test fails if one of these indexes is removed from a model.
const has = (idx: Array<{ key: Record<string, number> }>, key: Record<string, number>) =>
    idx.some((i) => JSON.stringify(i.key) === JSON.stringify(key));

describe('indexes the read routes depend on', () => {
    beforeAll(async () => { await mongoose.connect(process.env.MONGODB_URI!); });
    it('trades: account + time (newest first, _id as tie-break) and account + order', async () => {
        await Trade.syncIndexes();
        const idx = await Trade.collection.indexes() as Array<{ key: Record<string, number> }>;
        expect(has(idx, { accountId: 1, executedAt: -1, _id: -1 })).toBe(true);
        expect(has(idx, { accountId: 1, orderId: 1 })).toBe(true);
    });
    it('orders: account + placement time', async () => {
        await Order.syncIndexes();
        expect(has(await Order.collection.indexes() as never, { accountId: 1, createdAt: 1 })).toBe(true);
    });
    it('order_measurements: account + order id', async () => {
        await OrderMeasurement.syncIndexes();
        expect(has(await OrderMeasurement.collection.indexes() as never, { accountId: 1, orderId: 1 })).toBe(true);
    });
});
