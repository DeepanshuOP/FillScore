import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { toSyncResult, scoreText, countText } from './syncResult';

// Audit 2026-12, F-03: a sync cut short by the time cap has no score. The page showed "0.0" and grade "-": a number nobody measured.
// A value that was not computed stays null and is shown as "not computed yet"; a computed score keeps one decimal and its scale (/100).
describe('toSyncResult', () => {
    it('keeps a missing score and a missing grade as null, never 0 or a dash', () => {
        const r = toSyncResult({ tradesIngested: 5000 });
        expect(r.fillScore).toBeNull();
        expect(r.grade).toBeNull();
        expect(r.tradesIngested).toBe(5000);
        expect(r.tradesScored).toBe(0);
    });
    it('treats NaN and Infinity as not computed', () => {
        expect(toSyncResult({ fillScore: NaN, grade: 'A' }).fillScore).toBeNull();
        expect(toSyncResult({ fillScore: Infinity }).fillScore).toBeNull();
    });
    it('keeps a real score of exactly 0 (a value, not a gap)', () => {
        expect(toSyncResult({ fillScore: 0, grade: 'F' }).fillScore).toBe(0);
    });
    it('passes a computed score and grade through', () => {
        const r = toSyncResult({ fillScore: 84.8088, grade: 'B', tradesIngested: 120, tradesScored: 118 });
        expect(r).toEqual({ fillScore: 84.8088, grade: 'B', tradesIngested: 120, tradesScored: 118 });
    });
});

// Review of the Order 2026-12-16 commits, finding 4: a sync cut short by the time cap sends neither count, and the page printed 0 for both.
describe('countText', () => {
    it('a count the server did not send is "not computed yet", never 0', () => {
        expect(countText(undefined)).toBe('not computed yet');
        expect(countText(null)).toBe('not computed yet');
    });
    it('a served count is printed, 0 included', () => {
        expect(countText(0)).toBe('0');
        expect(countText(5000)).toBe('5000');
    });
    it('the onboarding page prints both counts through it, from the server\'s own fields', () => {
        const page = readFileSync(join(process.cwd(), 'app/onboarding/ConnectExchange.tsx'), 'utf8');
        expect(page).toContain('{countText(syncCounts.ingested)}');
        expect(page).toContain('{countText(syncCounts.scored)}');
        expect(page).toContain('setSyncCounts({ ingested: r.tradesIngested, scored: r.tradesScored })');
    });
});

describe('scoreText', () => {
    it('writes one decimal and the scale for a score, and "not computed yet" for null', () => {
        expect(scoreText(84.8088)).toBe('84.8 / 100');
        expect(scoreText(0)).toBe('0.0 / 100');
        expect(scoreText(null)).toBe('not computed yet');
    });
});
