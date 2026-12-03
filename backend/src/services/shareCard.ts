/**
 * The served source of the public score card (live-site fixes, step 2, 2026-12-03). The page, its title, the share image and the share-link
 * text all read this one object, so they cannot disagree. Values are passed through unrounded (the browser formats them with the shared
 * formatter): the measured (v2) grade and score, the locked rule-based (v1) grade and score as stored, and the counts of orders and fills
 * from the order and trade collections. The v1 per-trade fields (trades analysed, average slippage, best symbol) are not served: they were
 * never measured for the rebuilt demos and "best" is judging wording.
 */
export interface ShareCardInput {
    audit: { fillGrade?: string | null; avgFillScore?: number | null };
    v2: { grade: string | null; composite: number | null; scoringVersion: string } | null;
    orders: number;
    fills: number;
    makerRatio: number | null;
}

export interface ShareCard {
    measured: { grade: string; score: number; scoringVersion: string } | null;
    locked: { grade: string; score: number } | null;
    counts: { orders: number; fills: number };
    makerRatio: number | null;
}

const isGrade = (g: unknown): g is string => typeof g === 'string' && /^[A-F]$/.test(g);
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function buildShareCard(i: ShareCardInput): ShareCard {
    const measured = i.v2 && isGrade(i.v2.grade) && isNum(i.v2.composite)
        ? { grade: i.v2.grade, score: i.v2.composite, scoringVersion: i.v2.scoringVersion } : null;
    const locked = isGrade(i.audit.fillGrade) && isNum(i.audit.avgFillScore) ? { grade: i.audit.fillGrade, score: i.audit.avgFillScore } : null;
    return { measured, locked, counts: { orders: i.orders, fills: i.fills }, makerRatio: isNum(i.makerRatio) ? i.makerRatio : null };
}
