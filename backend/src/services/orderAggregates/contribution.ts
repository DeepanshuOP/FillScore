/**
 * Documents of one bucket -> the bucket (phase A, 2026-12-05). Pure: it reads the documents it is given and nothing else.
 * The rules are copied from the read-time code and must stay equal to it (the property test compares the two):
 *  - the order counts and the unfilled rule: `orderSummary.summariseOrders` (final status other than FILLED, nothing executed, tolerance 1e-9);
 *  - the term sums: `orderSummary.termTotals` (usd = bps x intended notional / 10,000, only for a finite value and a notional above 0);
 *  - the type families: `orderSummary.totalsByType` (a measurement with no order of the bucket counts as "other");
 *  - the ledger counts: `orderLedger.orderCounts` (a fill with no order id is its own group, keyed by trade id).
 */
import { TERMS, typeFamily, type MeasurementLike, type OrderLike } from '../orderSummary';
import { MEDIAN_TERMS, TERM_NAMES, type Bucket, type TermAcc, type Terms } from './types';

const FINAL = new Set(['FILLED', 'CANCELED', 'REJECTED', 'EXPIRED', 'EXPIRED_IN_MATCH']);
const QTY_TOL = 1e-9;

export type BucketOrder = OrderLike & { createdAt: Date | string };
export interface BucketFill { exchange?: string; tradeId?: string; symbol: string; orderId?: string | null; executedAt: Date | string }

export interface BucketInput {
    /** The orders placed in the bucket. */
    orders: BucketOrder[];
    /** Their fills (every fill of those orders, whenever it happened). */
    fills: BucketFill[];
    /** Their measurements. */
    measurements: MeasurementLike[];
    /** Fills that follow no stored order, executed in the bucket. */
    orphanFills?: BucketFill[];
    /** Measurements that follow no stored order (only the whole-history bucket holds them). */
    orphanMeasurements?: MeasurementLike[];
}

export const emptyTerms = (): Terms => Object.fromEntries(TERM_NAMES.map(t => [t, { usd: 0, notional: 0, n: 0 }])) as Terms;

export function emptyBucket(): Bucket {
    return {
        orders: 0, filled: 0, partial: 0, unfilled: 0, open: 0, restingMs: [], measurements: 0, measured: 0,
        bps: { execution: [], spread: [], impactTiming: [], opportunity: [], total: [] },
        terms: { all: emptyTerms(), market: emptyTerms(), limit: emptyTerms(), other: emptyTerms(), unfilled: emptyTerms() },
        unfilledOppBps: [], unfilledMeasured: 0, withFills: 0, fills: 0, unrecordedKeys: [],
    };
}

const keyOf = (o: { orderId?: string | null; exchange?: string; symbol?: string }) => `${o.exchange ?? ''}|${o.symbol ?? ''}|${o.orderId ?? ''}`;
const fillGroup = (f: BucketFill) => f.orderId ? keyOf(f) : `trade|${f.symbol}|${f.tradeId ?? new Date(f.executedAt).toISOString()}`;
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function addShortfall(terms: Terms, sf: Record<string, any>) {
    for (const [name, key] of TERMS) {
        const b = sf[key], nt = sf.intendedNotional;
        if (!fin(b) || !fin(nt) || !(nt > 0)) continue;
        const acc: TermAcc = terms[name as keyof Terms];
        acc.usd += b * nt / 1e4; acc.notional += nt; acc.n++;
    }
}

function addMeasurement(b: Bucket, m: MeasurementLike, family: 'market' | 'limit' | 'other', unfilled: boolean) {
    b.measurements++;
    if (!m.shortfall || m.unmeasuredReason) return;
    const sf = m.shortfall as Record<string, any>;
    b.measured++;
    for (const t of MEDIAN_TERMS) { const v = sf[`${t}Bps`]; if (fin(v)) b.bps[t].push(v); }
    addShortfall(b.terms.all, sf);
    addShortfall(b.terms[family], sf);
    if (unfilled) {
        b.unfilledMeasured++;
        addShortfall(b.terms.unfilled, sf);
        if (fin(sf.opportunityBps)) b.unfilledOppBps.push(sf.opportunityBps);
    }
}

export function contribute(input: BucketInput): Bucket {
    const b = emptyBucket();
    const family = new Map<string, 'market' | 'limit' | 'other'>();
    const unfilledKeys = new Set<string>();
    for (const o of input.orders) {
        b.orders++;
        const k = keyOf(o);
        family.set(k, typeFamily(o.type));
        const none = o.executedQty <= o.origQty * QTY_TOL;
        if (!FINAL.has(o.status)) b.open++;
        else if (o.status === 'FILLED') b.filled++;
        else if (none) { b.unfilled++; unfilledKeys.add(k); }
        else b.partial++;
        if (fin(o.restingMs)) b.restingMs.push(o.restingMs);
    }
    for (const m of input.measurements) addMeasurement(b, m, family.get(keyOf(m)) ?? 'other', unfilledKeys.has(keyOf(m)));
    for (const m of input.orphanMeasurements ?? []) addMeasurement(b, m, 'other', false);

    const groups = new Set<string>();
    for (const f of input.fills) if (f.orderId) groups.add(keyOf(f));
    for (const o of input.orders) if (groups.has(keyOf(o))) b.withFills++;
    const orphanGroups = new Set<string>();
    for (const f of input.orphanFills ?? []) orphanGroups.add(fillGroup(f));
    b.fills = input.fills.length + (input.orphanFills?.length ?? 0);
    b.unrecordedKeys = [...orphanGroups];
    return b;
}
