/** Buckets add up (phase A). Counts and term sums add, the value lists concatenate, the unrecorded groups are a union
 *  (one unrecorded order can have fills on two days, and it is one group). Merging is associative, so a day can be
 *  stored in parts and a window is the merge of its days. */
import { emptyBucket } from './contribution';
import { MEDIAN_TERMS, type Bucket, type Terms } from './types';

function addTerms(into: Terms, from: Terms) {
    for (const k of Object.keys(into) as Array<keyof Terms>) { into[k].usd += from[k].usd; into[k].notional += from[k].notional; into[k].n += from[k].n; }
}

export function mergeBuckets(list: Bucket[]): Bucket {
    const out = emptyBucket();
    const keys = new Set<string>();
    for (const b of list) {
        out.orders += b.orders; out.filled += b.filled; out.partial += b.partial; out.unfilled += b.unfilled; out.open += b.open;
        out.measurements += b.measurements; out.measured += b.measured; out.unfilledMeasured += b.unfilledMeasured;
        out.withFills += b.withFills; out.fills += b.fills;
        for (const v of b.restingMs) out.restingMs.push(v);
        for (const v of b.unfilledOppBps) out.unfilledOppBps.push(v);
        for (const t of MEDIAN_TERMS) for (const v of b.bps[t]) out.bps[t].push(v);
        for (const f of Object.keys(out.terms) as Array<keyof Bucket['terms']>) addTerms(out.terms[f], b.terms[f]);
        for (const k of b.unrecordedKeys) keys.add(k);
    }
    out.unrecordedKeys = [...keys];
    return out;
}
