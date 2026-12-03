import { DEMO_FILL_VS_PUBLIC_JSON } from '../data/demoFillVsPublic';

/**
 * Each fill against the public trades, as served (orders of 2026-12-03, step 4). Nothing is computed here.
 *  - Demo accounts: the value of the committed artifact (ml-service/demo_v2/out/<demo>/fill_vs_public.json, copied into
 *    data/demoFillVsPublic.ts), computed offline by ml-service/scripts/fill_vs_public_demo.py from the stored prints.
 *  - Real accounts: the value the measurement job stored on the fill (`measurement.fillVsPublic`, ml-service/measure/enrich_fill.py).
 * `bps` is signed, in bps of the mid: positive = the fill price was above the mid on a buy, or below it on a sell.
 * A fill with no value has `bps: null` and a `reason` in words; it is never served as 0.
 */
export interface FillVsPublic { bps: number | null; side: 'buy' | 'sell'; reason: string | null; methodVersion: string | null }

type Artifact = { methodVersion: string; fills: Record<string, { bps: number | null; side?: string; reason: string | null }> };
const parsed = new Map<string, Artifact>();

function artifactOf(demo: string): Artifact | null {
    if (!Object.prototype.hasOwnProperty.call(DEMO_FILL_VS_PUBLIC_JSON, demo)) return null;
    let doc = parsed.get(demo);
    if (!doc) {
        doc = JSON.parse(DEMO_FILL_VS_PUBLIC_JSON[demo]) as Artifact;       // parsed once per demo, on first use
        parsed.set(demo, doc);
    }
    return doc;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const sideOf = (s: unknown): 'buy' | 'sell' => (s === 'SELL' || s === 'sell' ? 'sell' : 'buy');

export const REASON_NOT_STORED = 'no stored public trades for this fill';
export const REASON_PENDING = 'this fill has not been measured yet';
export const REASON_OLD_VERSION = 'measured before this value existed';
const REASON_BAD_VALUE = 'the stored value is not a number';
const ONE_SIDE = 'no public trade on one side within 5 s';   // ml-service/measure/fill_vs_public.py REASON_ONE_SIDE

/** A demo keeps only the 60 prints nearest each order (a cut), so "none on one side" can mean "none kept": the reason says "in the stored trades". */
const demoReason = (r: string | null | undefined): string => (r === ONE_SIDE ? `${ONE_SIDE} in the stored trades` : (r ?? REASON_NOT_STORED));

/** True for a demo account (one the committed artifact holds): its coverage is a lower bound, because its stored prints are a cut. */
export const isDemoArtifact = (accountId: string): boolean => artifactOf(accountId) !== null;

export function fillVsPublicOf(accountId: string, t: { tradeId: string; side: string; measurement?: Record<string, unknown> | null }): FillVsPublic {
    const side = sideOf(t.side);
    // A demo account is exactly one the committed artifact holds (its keys are the demo-* ids); no other account id can match one.
    // (This file imports no middleware, so the offline QA scripts can load it without the backend's environment.)
    const doc = artifactOf(accountId);
    if (doc) {
        const e = Object.prototype.hasOwnProperty.call(doc.fills, t.tradeId) ? doc.fills[t.tradeId] : null;
        if (!e) return { bps: null, side, reason: REASON_NOT_STORED, methodVersion: doc.methodVersion };
        if (e.bps !== null && !finite(e.bps)) return { bps: null, side, reason: REASON_BAD_VALUE, methodVersion: doc.methodVersion };
        return { bps: e.bps, side, reason: e.bps === null ? demoReason(e.reason) : null, methodVersion: doc.methodVersion };
    }
    const m = t.measurement;
    if (!m) return { bps: null, side, reason: REASON_PENDING, methodVersion: null };
    const f = m.fillVsPublic as { bps?: unknown; reason?: unknown; methodVersion?: unknown } | undefined;
    if (!f || typeof f !== 'object') {
        // measured by an earlier job version, or a venue the job cannot measure (its own reason is stored)
        return { bps: null, side, reason: typeof m.unmeasuredReason === 'string' && m.unmeasuredReason ? m.unmeasuredReason : REASON_OLD_VERSION, methodVersion: null };
    }
    const methodVersion = typeof f.methodVersion === 'string' ? f.methodVersion : null;
    if (f.bps === null || f.bps === undefined) return { bps: null, side, reason: typeof f.reason === 'string' && f.reason ? f.reason : REASON_OLD_VERSION, methodVersion };
    if (!finite(f.bps)) return { bps: null, side, reason: REASON_BAD_VALUE, methodVersion };
    return { bps: f.bps, side, reason: null, methodVersion };
}

/** The fills that have a value, out of all of them. A value of exactly 0 is a value. */
export function fillVsPublicCoverage(list: FillVsPublic[]): { fills: number; covered: number } {
    return { fills: list.length, covered: list.filter((f) => f.bps !== null).length };
}
