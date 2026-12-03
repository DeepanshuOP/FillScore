/**
 * Live-site fixes, step 2 (2026-12-03): the public score card has ONE served source. The measured (v2) grade and score, the locked
 * rule-based (v1) grade and score, and the counts of orders and fills are built here, once, and the page, its title, the share image and
 * the share-link text all read this object. Nothing is rounded here: the browser formats with the shared formatter.
 */
import { describe, it, expect } from 'vitest';
import { buildShareCard } from '../shareCard';

describe('buildShareCard', () => {
    const v2 = { grade: 'A', composite: 93.40556873724222, scoringVersion: 'v2.3.0' };
    const audit = { fillGrade: 'B', avgFillScore: 84.80888516669383 };

    it('serves the measured score unrounded, the locked v1 value unrounded and the counts as given', () => {
        expect(buildShareCard({ audit, v2, orders: 245, fills: 607, makerRatio: 0.4 })).toEqual({
            measured: { grade: 'A', score: 93.40556873724222, scoringVersion: 'v2.3.0' },
            locked: { grade: 'B', score: 84.80888516669383 },
            counts: { orders: 245, fills: 607 },
            makerRatio: 0.4,
        });
    });

    it('has no measured block when v2 has no letter grade or no finite score, never a made-up one', () => {
        expect(buildShareCard({ audit, v2: { grade: null, composite: null, scoringVersion: 'v2.3.0' }, orders: 3, fills: 4, makerRatio: null }).measured).toBeNull();
        expect(buildShareCard({ audit, v2: { grade: 'A', composite: Number.NaN, scoringVersion: 'v2.3.0' }, orders: 3, fills: 4, makerRatio: null }).measured).toBeNull();
        expect(buildShareCard({ audit, v2: null, orders: 3, fills: 4, makerRatio: null }).measured).toBeNull();
    });

    it('has no locked block when the stored audit has no letter or no finite score ("N/A" is not a grade)', () => {
        expect(buildShareCard({ audit: { fillGrade: 'N/A', avgFillScore: 50 }, v2, orders: 1, fills: 1, makerRatio: null }).locked).toBeNull();
        expect(buildShareCard({ audit: { fillGrade: 'B', avgFillScore: null }, v2, orders: 1, fills: 1, makerRatio: null }).locked).toBeNull();
    });

    it('carries none of the v1 per-trade fields (trades analysed, average slippage, best symbol)', () => {
        const card = buildShareCard({ audit, v2, orders: 1, fills: 1, makerRatio: 0 }) as Record<string, unknown>;
        for (const k of ['topStats', 'tradesAnalysed', 'avgSlippageBps', 'bestSymbol', 'grade', 'score']) expect(card).not.toHaveProperty(k);
    });
});
