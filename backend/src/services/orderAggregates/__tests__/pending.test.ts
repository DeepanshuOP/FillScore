import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { Order } from '../../../models/Order';
import { Trade } from '../../../models/Trade';
import { OrderAggregateDirty } from '../../../models/OrderAggregate';
import { flushPending, queueFill, queueOrder } from '../pending';
import { storeTradeIfAbsent } from '../../TradeIngestionService';

const ACC = 'pending-acc';
const D = (s: string) => new Date(s);
const days = async () => (await OrderAggregateDirty.find({ accountId: ACC }).sort({ day: 1 }).lean()).map((m) => [m.day, m.seq]);

beforeAll(async () => { await mongoose.connect(process.env.MONGODB_URI!); });
afterAll(async () => { await Promise.all([Order.deleteMany({ accountId: ACC }), Trade.deleteMany({ accountId: ACC }), OrderAggregateDirty.deleteMany({ accountId: ACC })]); });

describe('writers queue the days they touch; a flush marks them once', () => {
    it('a flush with nothing queued writes nothing', async () => {
        await flushPending(ACC);
        expect(await days()).toEqual([]);
    });

    it('a fill marks its execution day and, once the order is looked up, the day the order was placed', async () => {
        // order placed Jun 3 23:59, filled Jun 4 00:01 (two UTC days); a second fill the same day must not raise seq twice
        await Order.collection.insertOne({ accountId: ACC, exchange: 'binance', symbol: 'BTCUSDT', orderId: 'o1', side: 'BUY', type: 'LIMIT', origQty: 1, executedQty: 1, status: 'FILLED',
            restingMs: null, createdAt: D('2024-06-03T23:59:00Z'), updatedAt: D('2024-06-04T00:01:00Z'), dataSource: 'real-user' } as never);
        queueFill(ACC, D('2024-06-04T00:01:00Z'), { exchange: 'binance', symbol: 'BTCUSDT', orderId: 'o1' });
        queueFill(ACC, D('2024-06-04T00:02:00Z'), { exchange: 'binance', symbol: 'BTCUSDT', orderId: 'o1' });
        await flushPending(ACC);
        expect(await days()).toEqual([['2024-06-03', 1], ['2024-06-04', 1]]);   // seq 1 each: marked once per flush
        await flushPending(ACC);                                                  // the queue was cleared
        expect(await days()).toEqual([['2024-06-03', 1], ['2024-06-04', 1]]);
    });

    it('a new order marks its own day', async () => {
        queueOrder(ACC, D('2024-06-10T12:00:00Z'));
        await flushPending(ACC);
        expect(await days()).toEqual([['2024-06-03', 1], ['2024-06-04', 1], ['2024-06-10', 1]]);
    });

    it('a newly stored order marks the whole-history "null" day too: a measurement stored before the order was an orphan there (reviewer, phase A)', async () => {
        queueOrder(ACC, D('2024-08-01T09:00:00Z'), true);
        await flushPending(ACC);
        const marked = (await days()).map((d) => d[0]);
        expect(marked).toContain('2024-08-01');
        expect(marked).toContain('null');
        const seqNull = (await OrderAggregateDirty.findOne({ accountId: ACC, day: 'null' }).lean())!.seq;
        queueOrder(ACC, D('2024-08-02T09:00:00Z'));                        // an update of a stored order does not move any measurement
        await flushPending(ACC);
        expect((await OrderAggregateDirty.findOne({ accountId: ACC, day: 'null' }).lean())!.seq).toBe(seqNull);
    });

    it('a failed flush keeps its days queued for the next flush instead of losing them (reviewer, phase A)', async () => {
        queueOrder(ACC, D('2024-09-05T09:00:00Z'));
        await flushPending(ACC, async () => { throw new Error('database unavailable'); });
        expect((await days()).map((d) => d[0])).not.toContain('2024-09-05');
        await flushPending(ACC);
        expect((await days()).map((d) => d[0])).toContain('2024-09-05');
    });

    it('storeTradeIfAbsent queues an inserted fill and not an existing one', async () => {
        const filter = { accountId: ACC, userId: ACC, exchange: 'binance', symbol: 'ETHUSDT', tradeId: 't-1' };
        const doc = { ...filter, orderId: 'nope', side: 'BUY', quantity: 1, executionPrice: 1, notional: 1, executedAt: D('2024-07-01T05:00:00Z'), dataSource: 'real-user' };
        expect(await storeTradeIfAbsent(filter, doc)).toBe('inserted');
        await flushPending(ACC);
        expect((await days()).map((d) => d[0])).toContain('2024-07-01');   // the order is not stored: only the execution day
        const seq = (await OrderAggregateDirty.findOne({ accountId: ACC, day: '2024-07-01' }).lean())!.seq;
        expect(await storeTradeIfAbsent(filter, doc)).toBe('existing');
        await flushPending(ACC);
        expect((await OrderAggregateDirty.findOne({ accountId: ACC, day: '2024-07-01' }).lean())!.seq).toBe(seq);
    });
});
