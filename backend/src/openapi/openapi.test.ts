import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { Validator } from '@seriousme/openapi-schema-validator';
import { createApp } from '../app';
import { listRoutes } from '../utils/listRoutes';
import { buildOpenApi, toOpenApiPath } from './spec';

// C1 (orders of 2026-12-03, fifth): the OpenAPI description and the app agree, in both directions, and the description is valid OpenAPI 3.1.
const app = createApp();
const routes = listRoutes(app);
const spec = buildOpenApi() as { openapi: string; paths: Record<string, Record<string, unknown>>; components: { securitySchemes: Record<string, unknown> } };
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const specOps = Object.entries(spec.paths).flatMap(([p, item]) => Object.keys(item).filter((k) => METHODS.includes(k)).map((m) => `${m.toUpperCase()} ${p}`));
const appOps = routes.map((r) => `${r.method} ${toOpenApiPath(r.path)}`);

describe('toOpenApiPath', () => {
    it('writes path parameters in braces and drops a trailing slash', () => {
        expect(toOpenApiPath('/api/audit/orders/:orderId/replay')).toBe('/api/audit/orders/{orderId}/replay');
        expect(toOpenApiPath('/api/keys/')).toBe('/api/keys');
        expect(toOpenApiPath('/api/keys/:id')).toBe('/api/keys/{id}');
        expect(toOpenApiPath('/health')).toBe('/health');
    });
});

describe('the description and the app agree', () => {
    it('every route the app serves is in the description', () => {
        const missing = appOps.filter((o) => !specOps.includes(o));
        expect(missing, `routes missing from backend/src/openapi/spec.ts: ${missing.join(', ')}`).toEqual([]);
    });
    it('every operation in the description is a route the app serves', () => {
        const extra = specOps.filter((o) => !appOps.includes(o));
        expect(extra, `operations in the description that the app does not serve: ${extra.join(', ')}`).toEqual([]);
    });
    it('lists each operation once (the express `/x/` and `/x` forms are one path)', () => {
        expect(new Set(appOps).size).toBe(appOps.length);
    });
});

describe('the description is valid OpenAPI 3.1', () => {
    it('passes the schema validator', async () => {
        const v = new Validator();
        const r = await v.validate(JSON.parse(JSON.stringify(spec)));
        expect(r.errors ?? r.valid, JSON.stringify(r.errors ?? '').slice(0, 800)).toSatisfy((x: unknown) => x === true || (Array.isArray(x) && x.length === 0));
        expect(spec.openapi).toBe('3.1.0');
    });
    it('names both security schemes and every operation declares its security', () => {
        expect(Object.keys(spec.components.securitySchemes).sort()).toEqual(['apiKey', 'bearerAuth']);
        for (const item of Object.values(spec.paths)) for (const [m, op] of Object.entries(item)) if (METHODS.includes(m)) expect(op as object).toHaveProperty('security');
    });
});

// Review of Phase C: the path test cannot see a wrong "auth" entry. This asks the real app, with no token, and compares: a route the description
// marks as needing a login token (jwt) must answer 401; a `read` route with no token and no demo userId must answer 401; a `public` route must not.
describe('the described auth matches what the app answers without a token', () => {
    const ops = spec as unknown as { paths: Record<string, Record<string, { security: Array<Record<string, unknown>>; parameters: Array<{ name: string; in: string; required: boolean }> }>> };
    const SKIP = new Set(['POST /api/billing/webhook', 'POST /api/billing/checkout',   // both answer 404 while billing is off (documented in their summaries)
 'GET /api/auth/github', 'GET /api/auth/github/callback', 'GET /api/auth/google', 'GET /api/auth/google/callback']);   // provider redirects and a signed webhook
    for (const [p, item] of Object.entries(ops.paths)) for (const [m, op] of Object.entries(item)) {
        if (!METHODS.includes(m) || SKIP.has(`${m.toUpperCase()} ${p}`)) continue;
        const isPublic = op.security.length === 0;
        it(`${m.toUpperCase()} ${p} is ${isPublic ? 'public' : 'protected'}`, async () => {
            const url = p.replace(/\{[^}]+\}/g, 'x').replace('/api/audit/rankings', '/api/audit/rankings?by=symbol');
            const r = await (request(app) as any)[m](url).send({});
            if (isPublic) expect(r.status, `${m} ${p} is described as public`).not.toBe(401);
            else expect(r.status, `${m} ${p} is described as protected`).toBe(401);
        });
    }
});

describe('GET /api/openapi.json', () => {
    it('serves the description to anyone, as JSON', async () => {
        const r = await request(app).get('/api/openapi.json');
        expect(r.status).toBe(200);
        expect(r.headers['content-type']).toMatch(/application\/json/);
        expect(r.body.openapi).toBe('3.1.0');
        expect(Object.keys(r.body.paths)).toContain('/api/audit/orders-summary');
    });
});
