import { describe, it, expect } from 'vitest';
import { coveringRange, fillQuery, measurementQuery, orderIdsIn } from '../windowedReads';

// Performance lab, B3: a windowed read asks the database only for the fills and measurements the window can select.
// Window W = [2024-06-01, 2024-07-01) is 30 days long; its previous window is [2024-05-02, 2024-06-01); together [2024-05-02, 2024-07-01).
const D = (s: string) => new Date(s);
const W = { from: D('2024-06-01T00:00:00Z'), to: D('2024-07-01T00:00:00Z') };

describe('coveringRange', () => {
    it('is the window itself, or the window and the one before it when they are compared', () => {
        expect(coveringRange(W, false)).toEqual(W);
        expect(coveringRange(W, true)).toEqual({ from: D('2024-05-02T00:00:00Z'), to: D('2024-07-01T00:00:00Z') });
    });
    it('is open for the whole history and for a half-open window (compare needs both ends)', () => {
        expect(coveringRange({ from: null, to: null }, true)).toEqual({ from: null, to: null });
        expect(coveringRange({ from: W.from, to: null }, true)).toEqual({ from: W.from, to: null });
        expect(coveringRange({ from: null, to: W.to }, true)).toEqual({ from: null, to: W.to });
    });
});

describe('orderIdsIn', () => {
    it('lists the ids of the orders placed in the range, the end exclusive', () => {
        const orders = [
            { orderId: 'a', createdAt: D('2024-05-31T23:59:59.999Z') }, { orderId: 'b', createdAt: D('2024-06-01T00:00:00.000Z') },
            { orderId: 'c', createdAt: D('2024-06-30T23:59:59.999Z') }, { orderId: 'd', createdAt: D('2024-07-01T00:00:00.000Z') },
        ];
        expect(orderIdsIn(orders, W)).toEqual(['b', 'c']);
        expect(orderIdsIn(orders, { from: null, to: null })).toEqual(['a', 'b', 'c', 'd']);
    });
});

describe('fillQuery and measurementQuery', () => {
    it('ask for everything of the account when the range is open', () => {
        expect(fillQuery('acc', { from: null, to: null }, ['x'])).toEqual({ accountId: 'acc' });
        expect(measurementQuery('acc', { from: null, to: null }, ['x'])).toEqual({ accountId: 'acc' });
    });
    it('ask for the fills of the range\'s orders or executed inside the range, and the measurements of those orders', () => {
        expect(fillQuery('acc', W, ['b', 'c'])).toEqual({ accountId: 'acc', $or: [{ orderId: { $in: ['b', 'c'] } }, { executedAt: { $gte: W.from, $lt: W.to } }] });
        expect(measurementQuery('acc', W, ['b', 'c'])).toEqual({ accountId: 'acc', orderId: { $in: ['b', 'c'] } });
    });
    it('keeps one open end open', () => {
        expect(fillQuery('acc', { from: W.from, to: null }, [])).toEqual({ accountId: 'acc', $or: [{ orderId: { $in: [] } }, { executedAt: { $gte: W.from } }] });
    });
});
