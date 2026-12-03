import { DEMO_FILL_VS_PUBLIC_JSON } from '../data/demoFillVsPublic';
import { VALID_DEMO_USERS } from '../middleware/resolveAccount';

/**
 * Each fill against the public trades, as served (orders of 2026-12-03, step 4). Nothing is computed here.
 *  - Demo accounts: the value of the committed artifact (ml-service/demo_v2/out/<demo>/fill_vs_public.json, copied into
 *    data/demoFillVsPublic.ts), computed offline by ml-service/scripts/fill_vs_public_demo.py from the stored prints.
 *  - Real accounts: the value the measurement job stored on the fill (`measurement.fillVsPublic`, ml-service/measure/enrich_fill.py).
 * `bps` is signed, in bps of the mid: positive = the fill was worse than the mid (paid above it on a buy, sold below it on a sell).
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

export function fillVsPublicOf(accountId: string, t: { tradeId: string; side: string; measurement?: Record<string, unknown> | null }): FillVsPublic {
    const side = sideOf(t.side);
    if (VALID_DEMO_USERS.has(accountId)) {
        const doc = artifactOf(accountId);
        const e = doc && Object.prototype.hasOwnProperty.call(doc.fills, t.tradeId) ? doc.fills[t.tradeId] : null;
        if (!doc || !e) return { bps: null, side, reason: REASON_NOT_STORED, methodVersion: doc?.methodVersion ?? null };
        if (e.bps !== null && !finite(e.bps)) return { bps: null, side, reason: REASON_BAD_VALUE, methodVersion: doc.methodVersion };
        return { bps: e.bps, side, reason: e.bps === null ? (e.reason ?? REASON_NOT_STORED) : null, methodVersion: doc.methodVersion };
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
