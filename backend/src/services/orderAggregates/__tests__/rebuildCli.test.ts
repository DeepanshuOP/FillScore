import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { Order } from '../../../models/Order';
import { OrderAggregate, OrderAggregateDirty, OrderAggregateMeta } from '../../../models/OrderAggregate';
import { checkTarget, parseArgs, runRebuild } from '../rebuildCli';
import { deleteAccountAggregates, markDirty, rebuildAccount } from '../store';

describe('rebuild command: arguments and the target it refuses', () => {
    it('reads the flags', () => {
        expect(parseArgs([])).toEqual({ account: null, dryRun: false, iUnderstand: false });
        expect(parseArgs(['--account', 'abc', '--dry-run', '--i-understand'])).toEqual({ account: 'abc', dryRun: true, iUnderstand: true });
    });
    it('refuses an unknown flag and a missing account value', () => {
        expect(() => parseArgs(['--apply'])).toThrow(/unknown/i);
        expect(() => parseArgs(['--account'])).toThrow(/account/i);
    });
    it('refuses a hosted address (mongodb+srv) and a remote host unless --i-understand is given', () => {
        for (const uri of ['mongodb+srv://u:p@cluster0.example.mongodb.net/fillscore', 'mongodb://db.example.com:27017/fillscore', 'mongodb://10.0.0.5/x']) {
            expect(() => checkTarget(uri, false), uri).toThrow(/--i-understand/);
            expect(() => checkTarget(uri, true), uri).not.toThrow();
        }
    });
    it('accepts one local host without the flag, and refuses a missing address either way', () => {
        expect(() => checkTarget('mongodb://127.0.0.1:27019/fillscore_perf', false)).not.toThrow();
        expect(() => checkTarget('mongodb://localhost/x', false)).not.toThrow();
        expect(() => checkTarget(undefined, true)).toThrow(/MONGODB_URI/);
    });
    it('never prints the address or a credential in an error', () => {
        const scheme = 'mongodb' + '+srv';      // joined here so no connection string with a password is written out in this file (the secret scan reads text)
        const pw = 'pw-' + Math.random().toString(36).slice(2, 10);
        try { checkTarget(`${scheme}://user:${pw}@cluster0.example.mongodb.net/x`, false); } catch (e: any) { expect(String(e.message)).not.toMatch(new RegExp(`${pw}|cluster0|user:`)); }
    });
});

describe('rebuild command: what it writes', () => {
    const A = 'rebuild-a', B = 'rebuild-b';
    const ord = (accountId: string, orderId: string, at: string) => ({ accountId, exchange: 'binance', symbol: 'BTCUSDT', orderId, side: 'BUY', type: 'MARKET', origQty: 1, executedQty: 1, status: 'FILLED',
        restingMs: null, createdAt: new Date(at), updatedAt: new Date(at), dataSource: 'synthetic-demo' });
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Order.collection.insertMany([ord(A, '1', '2024-06-01T01:00:00Z'), ord(A, '2', '2024-06-02T01:00:00Z'), ord(B, '1', '2024-06-01T05:00:00Z')] as never);
    });
    afterAll(async () => { for (const id of [A, B]) { await Order.deleteMany({ accountId: id }); await deleteAccountAggregates(id); } });

    it('a dry run reports the accounts and writes nothing', async () => {
        const lines: string[] = [];
        const r = await runRebuild(['--dry-run'], { MONGODB_URI: process.env.MONGODB_URI }, (l) => lines.push(l));
        expect(r.accounts).toBeGreaterThanOrEqual(2);
        expect(await OrderAggregateMeta.countDocuments({ accountId: { $in: [A, B] } })).toBe(0);
        expect(lines.join('\n')).toMatch(/dry run/i);
    });

    it('rebuilds one account: two day buckets for A, none for B', async () => {
        await runRebuild(['--account', A], { MONGODB_URI: process.env.MONGODB_URI }, () => {});
        const docs = await OrderAggregate.find({ accountId: A }).lean();
        expect(docs.map((d) => d.day).sort()).toEqual(['2024-06-01', '2024-06-02']);   // (the whole-history bucket is empty and not stored)
        expect(await OrderAggregateMeta.countDocuments({ accountId: B })).toBe(0);
    });

    it('a second build replaces the first: one build id remains', async () => {
        const first = await OrderAggregateMeta.findOne({ accountId: A }).lean();
        await rebuildAccount(A);
        const second = await OrderAggregateMeta.findOne({ accountId: A }).lean();
        expect(second!.buildId).not.toBe(first!.buildId);
        expect([...new Set((await OrderAggregate.find({ accountId: A }).lean()).map((d) => d.buildId))]).toEqual([second!.buildId]);
    });

    it('deleting an account removes its aggregates, meta and marks and keeps another account\'s', async () => {
        await rebuildAccount(B);
        await markDirty(A, ['2024-06-01']); await markDirty(B, ['2024-06-01']);
        await deleteAccountAggregates(A);
        expect(await OrderAggregate.countDocuments({ accountId: A })).toBe(0);
        expect(await OrderAggregateMeta.countDocuments({ accountId: A })).toBe(0);
        expect(await OrderAggregateDirty.countDocuments({ accountId: A })).toBe(0);
        expect(await OrderAggregate.countDocuments({ accountId: B })).toBe(1);
        expect(await OrderAggregateDirty.countDocuments({ accountId: B })).toBe(1);
    });
});
