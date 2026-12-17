import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../../config/env';
import { Trade } from '../../models/Trade';
import { tradeFeeUsdOrNull } from '../../scoring/fees';
import { FEE_USD_OR_NULL_EXPR, isUnpricedFee } from '../unpricedFees';

// Review of Part A (2026-12-17), finding 3: the Mongo expression and the TypeScript helper must say the same about every fee, including a
// stored `feeAsset` of '' (old documents): the helper treats it as USD (`isUsdAsset('')` is true), so the expression must too.
// Hand values, one document each:
//   a  0.1 USDT                   -> 0.1
//   b  0.1 ''                      -> 0.1   (the bug: the expression gave null, the helper 0.1)
//   c  0.001 BNB, no feeUsd        -> null  (unpriced)
//   d  0 BNB                       -> 0     (a fee of exactly 0 is $0 in any asset)
//   e  0.2 BNB, feeUsd 0.5         -> 0.5   (feeUsd wins)
//   f  0.1 with no feeAsset field  -> 0.1   (very old documents)
loadEnv();
const ACC = 'acc-fee-expr';
const docs = [
    { k: 'a', fee: 0.1, feeAsset: 'USDT', want: 0.1 },
    { k: 'b', fee: 0.1, feeAsset: '', want: 0.1 },
    { k: 'c', fee: 0.001, feeAsset: 'BNB', want: null },
    { k: 'd', fee: 0, feeAsset: 'BNB', want: 0 },
    { k: 'e', fee: 0.2, feeAsset: 'BNB', feeUsd: 0.5, want: 0.5 },
    { k: 'f', fee: 0.1, want: 0.1 },
] as const;

describe('FEE_USD_OR_NULL_EXPR agrees with the helper', () => {
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Trade.collection.deleteMany({ accountId: ACC });
        await Trade.collection.insertMany(docs.map(({ want: _w, ...d }) => ({ ...d, accountId: ACC, tradeId: `t-${d.k}` })) as never[]);
    });
    afterAll(async () => { await Trade.collection.deleteMany({ accountId: ACC }); });

    it('gives the hand value for each document', async () => {
        const rows = await Trade.aggregate([{ $match: { accountId: ACC } }, { $project: { _id: 0, k: 1, v: FEE_USD_OR_NULL_EXPR } }]);
        const got = Object.fromEntries(rows.map((r: { k: string; v: number | null }) => [r.k, r.v]));
        expect(got).toEqual(Object.fromEntries(docs.map((d) => [d.k, d.want])));
    });

    it('is null exactly where isUnpricedFee is true', () => {
        for (const d of docs) {
            const helper = tradeFeeUsdOrNull(d as never);
            if (d.fee !== 0) expect(helper, d.k).toBe(d.want);     // a zero fee is $0 for `isUnpricedFee`; the bare helper cannot tell it from unpriced
            expect(isUnpricedFee(d as never), d.k).toBe(d.want === null);
        }
    });
});
