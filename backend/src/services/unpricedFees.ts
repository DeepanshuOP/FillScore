/**
 * A fee paid in an asset that could not be priced in USD is "not measured", never $0 (audit F-01). Scoring v1 (`scoring/`, frozen)
 * counts such a fee as 0 in its own sums, so what is served or printed from those sums is corrected here, outside it.
 */
import { tradeFeeUsdOrNull } from '../scoring/fees';

type FeeFields = { fee?: number | null; feeUsd?: number | null; feeAsset?: string | null };

/** True for a fee that was paid and has no USD value. A fee of exactly 0 is $0 in any asset. */
export function isUnpricedFee(t: FeeFields): boolean {
    return t.fee != null && t.fee !== 0 && tradeFeeUsdOrNull(t) === null;
}

const USD_QUOTES = ['FDUSD', 'USDT', 'USDC', 'BUSD', 'TUSD', 'DAI', 'USD'];

/** Mongo expression for the fee in USD, null where `isUnpricedFee` is true, so `$avg` leaves the fill out. */
export const FEE_USD_OR_NULL_EXPR = {
    $ifNull: ['$feeUsd', {
        $cond: [
            { $or: [
                { $in: [{ $toUpper: { $ifNull: ['$feeAsset', 'USDT'] } }, USD_QUOTES] },
                { $eq: ['$feeAsset', ''] },                          // `isUsdAsset('')` is true: an old document with an empty asset is USD
                { $eq: [{ $ifNull: ['$fee', 0] }, 0] },
            ] },
            { $ifNull: ['$fee', 0] },
            null,
        ],
    }],
};

type CostRow = { feeCost: number; totalCost: number };
type Measured<T extends CostRow> = Omit<T, 'feeCost' | 'totalCost'> & { feeCost: number | null; totalCost: number | null; feesUnpriced: number };

function row<T extends CostRow>(costs: T, unpriced: number): Measured<T> {
    return { ...costs, feeCost: unpriced > 0 ? null : costs.feeCost, totalCost: unpriced > 0 ? null : costs.totalCost, feesUnpriced: unpriced };
}

/** A v1 cost attribution as it is served and printed: fee cost and total are null wherever a fee in them could not be priced, with the count. */
export function withMeasuredFeeTotals<S extends CostRow, A extends CostRow & { bySymbol: Record<string, S> }>(
    attribution: A, trades: (FeeFields & { symbol: string })[],
): Omit<Measured<A>, 'bySymbol'> & { bySymbol: Record<string, Measured<S>> } {
    const bySymbol = new Map<string, number>();
    let all = 0;
    for (const t of trades) {
        if (!isUnpricedFee(t)) continue;
        all++;
        bySymbol.set(t.symbol, (bySymbol.get(t.symbol) ?? 0) + 1);
    }
    return { ...row(attribution, all), bySymbol: Object.fromEntries(Object.entries(attribution.bySymbol).map(([s, c]) => [s, row(c, bySymbol.get(s) ?? 0)])) };
}
