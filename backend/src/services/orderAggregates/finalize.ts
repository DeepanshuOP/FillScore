/**
 * A merged bucket -> the exact shapes the read routes served before the aggregates existed (phase A, 2026-12-05):
 * `summaryFigures` (orders-summary) and one `costByDay` row. Pure. The formulas are the read-time code's and are not
 * improved here; `orderAggregates.property.test.ts` compares both over random accounts.
 */
import { costStrip, quantile, TERMS } from '../orderSummary';
import type { DayRow } from '../costByDay';
import { MEDIAN_TERMS, type Bucket, type Terms } from './types';

type TermOut = { usd: number; bps: number; n: number } | null;

/** `orderSummary.termTotals` from stored sums: bps = usd over the same orders' notional; null when no order states the term. */
export function termsOut(t: Terms): Record<string, { usd: number; bps: number; n: number }> | null {
    const out: Record<string, TermOut> = {};
    let any = false;
    for (const [name] of TERMS) {
        const a = t[name as keyof Terms];
        out[name] = a.n ? { usd: a.usd, bps: a.usd / a.notional * 1e4, n: a.n } : null;
        if (a.n) any = true;
    }
    return any ? out as Record<string, { usd: number; bps: number; n: number }> : null;
}

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const snapDust = (x: number) => (Math.abs(x) < 1e-9 ? 0 : x);

/** `orderSummary.unfilledCost`: 0, 0, 0 when no order went unfilled; null dollars when some did and none was measured. */
export function unfilledCostOf(b: Bucket) {
    if (b.unfilled === 0) return { usd: 0, count: 0, measured: 0 };
    return { usd: termsOut(b.terms.unfilled)?.total?.usd ?? null, count: b.unfilled, measured: b.unfilledMeasured };
}

export function summaryOf(b: Bucket) {
    const totals = termsOut(b.terms.all);
    const median = (v: number[]) => quantile(v, 0.5);
    const uc = unfilledCostOf(b);
    const shortfall = b.measured ? {
        n: b.measured,
        unmeasured: b.measurements - b.measured,
        medianBps: Object.fromEntries(MEDIAN_TERMS.map(t => [t, median(b.bps[t])])),
        totals,
    } : null;
    return {
        orders: { total: b.orders, filled: b.filled, partial: b.partial, unfilled: b.unfilled, open: b.open },
        restingMs: b.restingMs.length ? { n: b.restingMs.length, medianMs: median(b.restingMs), p90Ms: quantile(b.restingMs, 0.9) } : null,
        shortfall,
        unfilled: b.unfilledMeasured ? { n: b.unfilledMeasured, medianOpportunityBps: median(b.unfilledOppBps) } : null,
        counts: { orders: b.orders, withFills: b.withFills, fills: b.fills, unrecorded: b.unrecordedKeys.length },
        byType: { all: totals, market: termsOut(b.terms.market), limit: termsOut(b.terms.limit), other: termsOut(b.terms.other) },
        unfilledCost: uc,
        strip: costStrip(shortfall?.totals as any, uc.usd),
    };
}

/** `costByDay.figures` for one day's bucket: the Costs strip's parts in dollars. */
export function dayFiguresOf(b: Bucket): Omit<DayRow, 'day' | 'index'> {
    const t = termsOut(b.terms.all);
    const total = t?.total?.usd, fees = t?.fees?.usd;
    if (!fin(total)) return { orders: b.orders, totalUsd: null, feesUsd: null, unfilledUsd: null, executionUsd: null };
    const missed = unfilledCostOf(b).usd;
    return {
        orders: b.orders, totalUsd: total, feesUsd: fin(fees) ? fees : null, unfilledUsd: missed,
        executionUsd: fin(fees) ? snapDust(total - fees - (fin(missed) ? missed : 0)) : null,
    };
}
