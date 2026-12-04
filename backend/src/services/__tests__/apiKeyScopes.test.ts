import { describe, it, expect } from 'vitest';
import { KeyRateLimiter, scopeForPath, isLegacyKey, API_KEY_SCOPES, LEGACY_KEY_PATHS } from '../apiKeys';
import { OPS } from '../../openapi/spec';

// C2 (orders of 2026-12-03, fifth): per-key scopes and the rate-limit state a keyed answer reports.

describe('KeyRateLimiter.state (hand values)', () => {
    // limit 5 per 60 000 ms window, clock at t = 1 000 000 ms. Three hits: remaining = 5 - 3 = 2.
    // The window began at the first hit (1 000 000), so it ends at 1 060 000 ms = 1060 s since the epoch: reset = 1060.
    it('reports limit, remaining and the epoch second the window ends', () => {
        let t = 1_000_000;
        const lim = new KeyRateLimiter(5, 60_000, () => t);
        expect(lim.state('k')).toEqual({ limit: 5, remaining: 5, resetS: 1060 });      // no hit yet: a fresh window would end at now + 60 s
        lim.take('k'); t += 10_000; lim.take('k'); lim.take('k');
        expect(lim.state('k')).toEqual({ limit: 5, remaining: 2, resetS: 1060 });
    });
    it('reports zero remaining at the limit and a new window after it ends', () => {
        let t = 1_000_000;
        const lim = new KeyRateLimiter(2, 60_000, () => t);
        lim.take('k'); lim.take('k');
        expect(lim.state('k')).toEqual({ limit: 2, remaining: 0, resetS: 1060 });
        t = 1_060_000;                                                                     // the window ended: a fresh one ends 60 s later
        expect(lim.state('k')).toEqual({ limit: 2, remaining: 2, resetS: 1120 });
    });
});

describe('scopeForPath', () => {
    it('maps each route to the scope the spec names', () => {
        expect(scopeForPath('/api/audit/orders-summary')).toBe('read:orders');
        expect(scopeForPath('/api/audit/orders/123/replay')).toBe('read:orders');
        expect(scopeForPath('/api/audit/trades')).toBe('read:fills');
        expect(scopeForPath('/api/audit/v2')).toBe('read:score');
        expect(scopeForPath('/api/evidence/pack')).toBe('read:reports');
    });
    it('knows no scope for a route a key may never call', () => {
        for (const p of ['/api/keys', '/api/account/export', '/api/auth/me', '/api/audit/run', '/api/audit/trades/export', '/api/audit/report', '/api/audit/coach', '/api/audit/analytics', '/api/audit/analytics/whale-correlation', '/api/nothing']) expect(scopeForPath(p), p).toBeNull();
    });
    it('agrees with the OpenAPI description for every read route (one table of truth, checked both ways)', () => {
        for (const op of OPS.filter((o) => o.auth === 'read' && o.m === 'get')) {
            const sample = op.p.replace(/:[A-Za-z0-9_]+/g, 'x');
            expect(scopeForPath(sample.replace(/\/$/, '')), `${op.p}`).toBe(op.scope ?? null);
        }
    });
});

describe('tools keys (no scopes stored)', () => {
    it('is a key with no scopes, and it may call the six MCP routes only', () => {
        expect(isLegacyKey({})).toBe(true);
        expect(isLegacyKey({ scopes: [] })).toBe(true);
        expect(isLegacyKey({ scopes: ['read:fills'] })).toBe(false);
        expect(LEGACY_KEY_PATHS).toHaveLength(6);
        expect([...API_KEY_SCOPES]).toEqual(['read:orders', 'read:fills', 'read:score', 'read:reports']);
    });
});
