import { describe, it, expect, afterEach } from 'vitest';
import { periodLabel } from '../periodLabel';

// Audit 2026-12, F-07: every time FillScore shows is UTC. The PDF and the share card formatted the period in the HOST's zone, so a
// period that ends 2024-01-31T00:00:00Z read "Jan 30, 2024" on a host in Los Angeles (UTC-8): one day early.
// Hand arithmetic: 2024-01-31T00:00:00Z minus 8 h = 2024-01-30T16:00 local -> "Jan 30"; the UTC label is "Jan 31".
const ORIGINAL_TZ = process.env.TZ;
afterEach(() => { if (ORIGINAL_TZ === undefined) delete process.env.TZ; else process.env.TZ = ORIGINAL_TZ; });

describe('periodLabel', () => {
    it('reads the UTC calendar day whatever the host zone is', () => {
        process.env.TZ = 'America/Los_Angeles';
        // the test would prove nothing if the zone had no effect: the old expression, run here, gives the wrong day
        expect(new Date('2024-01-31T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })).toBe('Jan 30, 2024');
        expect(periodLabel('2024-01-01T00:00:00Z', '2024-01-31T00:00:00Z')).toBe('Jan 1 - Jan 31, 2024');
        process.env.TZ = 'Pacific/Kiritimati'; // UTC+14: a late-evening UTC instant is already the next day locally
        expect(periodLabel('2024-01-01T23:00:00Z', '2024-01-31T23:00:00Z')).toBe('Jan 1 - Jan 31, 2024');
    });
    it('says "All Time" when either end is missing', () => {
        expect(periodLabel(undefined, '2024-01-31T00:00:00Z')).toBe('All Time');
        expect(periodLabel('2024-01-01T00:00:00Z', undefined)).toBe('All Time');
    });
});
