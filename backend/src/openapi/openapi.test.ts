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

describe('GET /api/openapi.json', () => {
    it('serves the description to anyone, as JSON', async () => {
        const r = await request(app).get('/api/openapi.json');
        expect(r.status).toBe(200);
        expect(r.headers['content-type']).toMatch(/application\/json/);
        expect(r.body.openapi).toBe('3.1.0');
        expect(Object.keys(r.body.paths)).toContain('/api/audit/orders-summary');
    });
});
