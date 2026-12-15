import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { createApp } from '../../app';
import { listRoutes } from '../../utils/listRoutes';
import { loadEnv } from '../../config/env';

loadEnv();
const app = createApp();

// ASVS V4 (access control): every route the app serves is either listed here as public, with the reason, or it must
// refuse a request that carries no token. A new route that is in neither list fails this test, so the author has to decide.
// Format: "METHOD path" exactly as `npm run docs:routes` prints it.
const PUBLIC: Record<string, string> = {
    'GET /health': 'liveness probe',
    'GET /ready': 'readiness probe',
    'GET /version': 'deployed commit',
    'GET /api/health': 'liveness probe',
    'GET /api/ready': 'readiness probe',
    'GET /api/version': 'deployed commit',
    'GET /api/openapi.json': 'public API description',
    'GET /api/preflight/exchanges': 'is each exchange reachable from here (no account data)',
    'POST /api/check/sample': 'runs the committed sample file; throttled per IP',
    'POST /api/analytics/event': 'daily counters with no identifiers',
    'GET /api/evidence/public-key': 'the public half of the signing key',
    'POST /api/evidence/verify': 'checks a signature over the body it is given',
    'GET /api/audit/share/:userId': 'public score card of a demo or a shared account',
    'POST /api/auth/register': 'sign-up',
    'POST /api/auth/login': 'sign-in',
    'POST /api/auth/logout': 'clears cookies',
    'POST /api/auth/refresh': 'uses the refresh cookie; 204 without one',
    'GET /api/auth/me': 'answers 204 without a cookie (one console-clean contract)',
    'POST /api/auth/forgot-password': 'sign-in help',
    'POST /api/auth/reset-password': 'carries its own one-time token',
    'POST /api/auth/verify-email': 'carries its own one-time token',
    'POST /api/auth/resend-verification': 'sign-in help',
    'POST /api/auth/oauth/exchange': 'carries its own one-time code',
    'GET /api/auth/github': 'OAuth start',
    'GET /api/auth/github/callback': 'OAuth return',
    'GET /api/auth/google': 'OAuth start',
    'GET /api/auth/google/callback': 'OAuth return',
    'POST /api/billing/webhook': 'Stripe signature, 404 while billing is off',
};

// Routes whose answer without a token is a documented demo read (`?userId=demo-*`) are NOT public without userId: they still refuse.
// Billing answers 404 while BILLING_ENABLED is off, before it asks for a token.
const ACCEPT_WITHOUT_TOKEN: Record<string, number[]> = {
    'POST /api/billing/checkout': [401, 404],
    // Deprecated: answers 410 Gone and says to use /api/onboarding/connect; it reads and writes nothing.
    'POST /api/connect': [401, 410],
};

function fill(path: string): string {
    return path.replace(/:[A-Za-z]+/g, '507f1f77bcf86cd799439011');
}

describe('every route without a token', () => {
    const routes = listRoutes(app);

    it('the public list names only routes that exist', () => {
        const have = new Set(routes.map((r) => `${r.method} ${r.path}`.replace(/\/$/, '')));
        for (const key of Object.keys(PUBLIC)) expect(have.has(key), key).toBe(true);
    });

    for (const r of routes) {
        const key = `${r.method} ${r.path}`.replace(/\/$/, '');
        if (PUBLIC[key]) continue;
        it(`${key} refuses a request with no token`, async () => {
            const url = fill(r.path);
            const agent = request(app) as any;
            const res = await agent[r.method.toLowerCase()](url).send(r.method === 'GET' ? undefined : {});
            const ok = ACCEPT_WITHOUT_TOKEN[key] ?? [401];
            expect(ok, `${key} answered ${res.status} ${JSON.stringify(res.body).slice(0, 120)}`).toContain(res.status);
        });
    }
});
