import { describe, it, expect } from 'vitest';
import { toSyncResult, scoreText } from './syncResult';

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

describe('scoreText', () => {
    it('writes one decimal and the scale for a score, and "not computed yet" for null', () => {
        expect(scoreText(84.8088)).toBe('84.8 / 100');
        expect(scoreText(0)).toBe('0.0 / 100');
        expect(scoreText(null)).toBe('not computed yet');
    });
});
