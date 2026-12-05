/**
 * Precomputed order aggregates (order of 2026-12-05, phase A). One bucket holds the mergeable inputs of every figure the order summary,
 * the ledger counts and cost-by-day print, for the orders placed on one UTC day (plus the fills and measurements that follow those orders,
 * and the "orphans" that follow no order). Buckets add up: any set of buckets merges into the inputs of the figures of that set, so a
 * window is the merge of its days. Everything here is JSON (numbers, strings, arrays) so a bucket is stored as is.
 *
 * The figures are the ones the routes computed on read (`orderSummary.ts`, `orderLedger.ts`, `costByDay.ts`); this layer changes how
 * they are summed, not what they mean. A value that was null stays null.
 */

/** Bump when the stored shape or the meaning of a bucket changes. Readers ignore a build of another version. */
export const AGGREGATE_SCHEMA_VERSION = 1;

/** The six shortfall terms, in the order `orderSummary.TERMS` lists them. */
export const TERM_NAMES = ['execution', 'spread', 'impactTiming', 'opportunity', 'fees', 'total'] as const;
export type TermName = (typeof TERM_NAMES)[number];

/** Sum of `bps x intendedNotional / 10,000` over the orders that state the term (usd), their notional, and how many (n). */
export interface TermAcc { usd: number; notional: number; n: number }
export type Terms = Record<TermName, TermAcc>;

/** The five terms whose per-order values feed a median (`total` and `fees` are summed only, `fees` has no median). */
export const MEDIAN_TERMS = ['execution', 'spread', 'impactTiming', 'opportunity', 'total'] as const;
export type MedianTerm = (typeof MEDIAN_TERMS)[number];

export const FAMILIES = ['market', 'limit', 'other'] as const;

export interface Bucket {
    // how the orders ended (orderSummary.summariseOrders)
    orders: number; filled: number; partial: number; unfilled: number; open: number;
    /** `restingMs` of every order that has a finite one. */
    restingMs: number[];
    // measurements of these orders (all of them, and those that carry a measured shortfall)
    measurements: number; measured: number;
    /** Finite per-order values of the measured orders, for the medians. Kept as lists so a merged median is exact. */
    bps: Record<MedianTerm, number[]>;
    /** Term sums over the measured orders: all, by order type family, and over the unfilled orders only. */
    terms: { all: Terms; market: Terms; limit: Terms; other: Terms; unfilled: Terms };
    /** `opportunityBps` of the measured unfilled orders, and how many unfilled orders are measured. */
    unfilledOppBps: number[]; unfilledMeasured: number;
    // ledger counts (orderLedger.orderCounts): orders with a fill, fills, and the unrecorded order groups
    withFills: number; fills: number; unrecordedKeys: string[];
}
