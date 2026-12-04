import { describe, it, expect } from 'vitest';
import { assertLocalUri, generatePerfData, PERF_ACCOUNT_ID } from './perfData';

// The performance lab's synthetic account (orders of 2026-12-03, B1). Hand values for the small case orders=100, fills=250:
//   cancelled orders: every 10th (index % 10 === 9) -> 10; filled orders: 90.
//   fills: 90 filled orders get 1 each = 90; the 160 left over are shared evenly: floor(160 / 90) = 1 each (90) and the first
//   160 % 90 = 70 filled orders get one more (70). So 70 orders hold 1 + 1 + 1 = 3 fills and 20 hold 1 + 1 = 2: 70 * 3 + 20 * 2 = 250.
describe('assertLocalUri', () => {
    it('accepts only a single local host', () => {
        expect(assertLocalUri('mongodb://127.0.0.1:27019/perf')).toBe('mongodb://127.0.0.1:27019/perf');
        expect(assertLocalUri('mongodb://localhost/perf')).toBe('mongodb://localhost/perf');
    });
    it.each([
        undefined, '', 'mongodb+srv://u:p@cluster0.abcde.mongodb.net/fillscore', 'mongodb://db.example.com:27017/x',
        'mongodb://127.0.0.1,db.example.com/x', 'mongodb://user:pw@10.0.0.5:27017/x', 'http://127.0.0.1/x', 'not a uri',
    ])('refuses %s', (uri) => {
        expect(() => assertLocalUri(uri as string | undefined)).toThrow(/local/i);
    });
});

describe('generatePerfData', () => {
    const d = generatePerfData({ orders: 100, fills: 250 });
    it('refuses options that send the connection elsewhere (proxy, replica set, srv name)', () => {
        for (const q of ['proxyHost=evil.com', 'proxyPort=1080', 'replicaSet=r', 'srvServiceName=x', 'PROXYHOST=evil.com'])
            expect(() => assertLocalUri(`mongodb://localhost/perf?${q}`), q).toThrow(/local/i);
        expect(assertLocalUri('mongodb://localhost/perf?maxPoolSize=5')).toBe('mongodb://localhost/perf?maxPoolSize=5');
    });
    it('has the stated counts and marks everything synthetic', () => {
        expect(d.orders).toHaveLength(100);
        expect(d.measurements).toHaveLength(100);
        expect(d.fills).toHaveLength(250);
        for (const x of [...d.orders, ...d.fills]) expect(x.dataSource).toBe('synthetic-demo');
        for (const x of [...d.orders, ...d.fills, ...d.measurements]) expect(x.accountId).toBe(PERF_ACCOUNT_ID);
    });
    it('shares the fills as the hand values say', () => {
        expect(d.orders.filter((o) => o.status === 'CANCELED')).toHaveLength(10);
        const per = new Map<string, number>();
        for (const f of d.fills) per.set(f.orderId, (per.get(f.orderId) ?? 0) + 1);
        expect(per.size).toBe(90);
        expect([...per.values()].filter((n) => n === 3)).toHaveLength(70);
        expect([...per.values()].filter((n) => n === 2)).toHaveLength(20);
    });
    it('keeps each order consistent with its fills and its measurement', () => {
        for (const o of d.orders) {
            const fills = d.fills.filter((f) => f.orderId === o.orderId);
            expect(fills.reduce((s, f) => s + f.quantity, 0)).toBeCloseTo(o.executedQty, 9);
            expect(fills.length === 0).toBe(o.status === 'CANCELED');
        }
        expect(new Set(d.fills.map((f) => f.tradeId)).size).toBe(250);
        expect(new Set(d.orders.map((o) => o.orderId)).size).toBe(100);
        const m = new Map(d.measurements.map((x) => [x.orderId, x]));
        for (const o of d.orders) expect(m.has(o.orderId)).toBe(true);
    });
    it('is the same every time (fixed seed) and stays inside 2024', () => {
        expect(generatePerfData({ orders: 100, fills: 250 })).toEqual(d);
        for (const o of d.orders) { expect(o.createdAt.getUTCFullYear()).toBe(2024); }
        for (const f of d.fills) { expect(f.executedAt.getUTCFullYear()).toBeGreaterThanOrEqual(2024); }
    });
    it('refuses fewer fills than filled orders', () => {
        expect(() => generatePerfData({ orders: 100, fills: 50 })).toThrow(/fills/);
    });
});
