import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { createApp } from '../../app';
import { ApiKey } from '../../models/ApiKey';
import { ScoreV2 } from '../../models/ScoreV2';
import { apiKeyRateLimiter } from '../../services/apiKeys';
import { keyManagementLimiter } from '../apiKeys';

// C2 (orders of 2026-12-03, fifth): scopes enforced on the server, X-RateLimit-* on keyed answers, a log of the last 100 requests per key.
const app = createApp();
const PASSWORD = 'Password123!';
const DAY = 24 * 3600 * 1000;
const waitFor = async (fn: () => Promise<boolean>) => { for (let i = 0; i < 60; i++) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 25)); } return false; };

describe('API key scopes, rate-limit headers and request log', () => {
    let tokenA: string, idA: string, tokenB: string, idB: string;
    const mint = (token: string, body: Record<string, unknown>) =>
        request(app).post('/api/keys').set('Authorization', `Bearer ${token}`).send({ name: 'k', password: PASSWORD, ...body });
    const get = (key: string, path: string) => request(app).get(path).set('Authorization', `Bearer ${key}`);

    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        const a = await request(app).post('/api/auth/register').send({ email: 'scopes-a@example.com', password: PASSWORD });
        const b = await request(app).post('/api/auth/register').send({ email: 'scopes-b@example.com', password: PASSWORD });
        tokenA = a.body.accessToken; idA = a.body.userId; tokenB = b.body.accessToken; idB = b.body.userId;
        await ScoreV2.create({ accountId: idA, scoringVersion: 'v2.3.0', versionFileSha256: 'f'.repeat(64), measureVersion: '1.0.0', integrityHash: 'a'.repeat(64),
            inputKeys: [], computedAt: new Date('2026-11-01T00:00:00Z'), result: { components: {}, composite: null, grade: null, band: null, reason: 'x', orders: 1, fills: 1 } });
    });
    afterEach(async () => { await ApiKey.deleteMany({ userId: { $in: [idA, idB] } }); keyManagementLimiter.reset(); apiKeyRateLimiter.reset(); apiKeyRateLimiter.configure({ limit: 60 }); });
    afterAll(async () => { await ScoreV2.deleteMany({ accountId: idA }); });

    describe('creating with scopes', () => {
        it('stores and returns the chosen scopes', async () => {
            const r = await mint(tokenA, { scopes: ['read:fills', 'read:score'] });
            expect(r.status).toBe(201);
            expect(r.body.scopes).toEqual(['read:fills', 'read:score']);
            expect((await ApiKey.findOne({ userId: idA }).lean())!.scopes).toEqual(['read:fills', 'read:score']);
        });
        it('without scopes makes a tools key (scopes [], the six MCP routes only), so an older client keeps working', async () => {
            const r = await mint(tokenA, {});
            expect(r.status).toBe(201);
            expect(r.body.scopes).toEqual([]);
        });
        it('refuses an empty list, an unknown scope and a write scope (400)', async () => {
            for (const scopes of [[], ['read:everything'], ['write:orders'], ['read:fills', 'read:fills']]) expect((await mint(tokenA, { scopes })).status, JSON.stringify(scopes)).toBe(400);
            expect(await ApiKey.countDocuments({ userId: idA })).toBe(0);
        });
    });

    describe('enforcing scopes', () => {
        it('a score key reads the score and is refused the fills, naming the scope it lacks', async () => {
            const { body: { key } } = await mint(tokenA, { scopes: ['read:score'] });
            expect((await get(key, '/api/audit/v2')).status).toBe(200);
            const r = await get(key, '/api/audit/trades');
            expect(r.status).toBe(403);
            expect(r.body).toMatchObject({ error: 'api_key_scope', requiredScope: 'read:fills' });
        });
        it('a fills key reads the fills and is refused orders and score', async () => {
            const { body: { key } } = await mint(tokenA, { scopes: ['read:fills'] });
            expect((await get(key, '/api/audit/trades')).status).toBe(200);
            expect((await get(key, '/api/audit/orders-summary')).body.requiredScope).toBe('read:orders');
            expect((await get(key, '/api/audit/v2')).body.requiredScope).toBe('read:score');
        });
        it('an orders key reads orders-ledger, orders-summary and cost-by-day', async () => {
            const { body: { key } } = await mint(tokenA, { scopes: ['read:orders'] });
            for (const p of ['/api/audit/orders-ledger', '/api/audit/orders-summary', '/api/audit/cost-by-day']) expect((await get(key, p)).status, p).toBe(200);
        });
        it('a reports key is allowed the evidence pack route (not refused for scope) and nothing else', async () => {
            const { body: { key } } = await mint(tokenA, { scopes: ['read:reports'] });
            expect((await get(key, '/api/evidence/pack')).status).not.toBe(403);
            expect((await get(key, '/api/audit/v2')).status).toBe(403);
        });
        it('a key made before scopes existed (no scopes stored) keeps its six MCP routes and gains no route from the new scopes', async () => {
            const { body: { key, id } } = await mint(tokenA, {});
            await ApiKey.updateOne({ _id: id }, { $unset: { scopes: 1 } });
            expect((await get(key, '/api/audit/v2')).status).toBe(200);
            expect((await get(key, '/api/audit/orders-summary')).status).toBe(200);
            for (const p of ['/api/audit/trades', '/api/audit/orders-ledger', '/api/audit/cost-by-day', '/api/audit/history', '/api/evidence/pack']) expect((await get(key, p)).status, p).toBe(403);
        });
        it('still refuses writes, key management and routes outside the table, whatever the scopes', async () => {
            const { body: { key } } = await mint(tokenA, { scopes: ['read:orders', 'read:fills', 'read:score', 'read:reports'] });
            expect((await request(app).post('/api/audit/run').set('Authorization', `Bearer ${key}`)).status).toBe(403);
            expect((await request(app).patch('/api/audit/exceptions/o1').set('Authorization', `Bearer ${key}`).send({})).status).toBe(403);
            expect((await get(key, '/api/audit/report')).status).toBe(403);
            expect((await get(key, '/api/keys')).status).toBe(401);
        });
    });

    describe('rate-limit headers', () => {
        it('carry the limit, what is left and the epoch second the window ends, on every keyed answer', async () => {
            apiKeyRateLimiter.configure({ limit: 5 });
            const { body: { key } } = await mint(tokenA, { scopes: ['read:score'] });
            const t0 = Math.floor(Date.now() / 1000);
            const r1 = await get(key, '/api/audit/v2');
            const r2 = await get(key, '/api/audit/v2');
            const r3 = await get(key, '/api/audit/v2');
            expect([r1, r2, r3].map((r) => r.headers['x-ratelimit-limit'])).toEqual(['5', '5', '5']);
            expect([r1, r2, r3].map((r) => r.headers['x-ratelimit-remaining'])).toEqual(['4', '3', '2']);       // 5 - 1, 5 - 2, 5 - 3
            const reset = Number(r3.headers['x-ratelimit-reset']);
            expect(reset).toBeGreaterThanOrEqual(t0 + 59); expect(reset).toBeLessThanOrEqual(t0 + 61);        // a 60 s window that began at the first hit
            expect(r1.headers['x-ratelimit-reset']).toBe(r3.headers['x-ratelimit-reset']);
        });
        it('are on the refusal for a missing scope and on the 429, with Remaining 0', async () => {
            apiKeyRateLimiter.configure({ limit: 2 });
            const { body: { key } } = await mint(tokenA, { scopes: ['read:score'] });
            const refused = await get(key, '/api/audit/trades');
            expect(refused.status).toBe(403);
            expect(refused.headers['x-ratelimit-limit']).toBe('2');
            await get(key, '/api/audit/v2'); await get(key, '/api/audit/v2');
            const over = await get(key, '/api/audit/v2');
            expect(over.status).toBe(429);
            expect(over.headers['x-ratelimit-remaining']).toBe('0');
            expect(over.headers['retry-after']).toBeDefined();
        });
        it('are the key\'s own, not the per-IP limiter\'s: a login token and an unknown key get the IP limiter\'s numbers', async () => {
            apiKeyRateLimiter.configure({ limit: 5 });
            const { body: { key } } = await mint(tokenA, { scopes: ['read:score'] });
            expect((await get(key, '/api/audit/v2')).headers['x-ratelimit-limit']).toBe('5');
            const login = await request(app).get('/api/audit/v2').set('Authorization', `Bearer ${tokenA}`);
            expect(login.headers['x-ratelimit-limit']).not.toBe('5');
            const bad = await get('fsk_00000000_' + 'A'.repeat(43), '/api/audit/v2');
            expect(bad.status).toBe(401);
            expect(bad.headers['x-ratelimit-limit']).not.toBe('5');
        });
    });

    describe('request log', () => {
        const log = (token: string, id: string) => request(app).get(`/api/keys/${id}/requests`).set('Authorization', `Bearer ${token}`);

        it('records time, route pattern, status and latency of each keyed request, newest first', async () => {
            const { body: { key, id } } = await mint(tokenA, { scopes: ['read:score'] });
            await get(key, '/api/audit/v2');
            await get(key, '/api/audit/trades');
            expect(await waitFor(async () => ((await ApiKey.findById(id).lean())!.requestLog ?? []).length === 2)).toBe(true);
            const r = await log(tokenA, id);
            expect(r.status).toBe(200);
            expect(r.body.requests.map((x: { route: string; status: number }) => [x.route, x.status])).toEqual([['/api/audit/trades', 403], ['/api/audit/v2', 200]]);
            const first = r.body.requests[1];
            expect(Object.keys(first).sort()).toEqual(['at', 'latencyMs', 'route', 'status']);
            expect(typeof first.at).toBe('string'); expect(first.latencyMs).toBeGreaterThanOrEqual(0);
        });
        it('keeps the last 100: 105 requests leave 100 and the oldest 5 are dropped', async () => {
            const { body: { id } } = await mint(tokenA, { scopes: ['read:score'] });
            const { appendRequestLog } = await import('../../services/apiKeys');
            for (let i = 1; i <= 105; i++) await appendRequestLog(id, { at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)), route: `/r${i}`, status: 200, latencyMs: i });
            const doc = await ApiKey.findById(id).lean();
            expect(doc!.requestLog).toHaveLength(100);
            expect(doc!.requestLog![0].route).toBe('/r6');
            expect(doc!.requestLog![99].route).toBe('/r105');
            const r = await log(tokenA, id);
            expect(r.body.requests).toHaveLength(100);
            expect(r.body.requests[0].route).toBe('/r105');
        });
        it('is the owner\'s only: another account gets 404, an API key gets 401', async () => {
            const { body: { key, id } } = await mint(tokenA, { scopes: ['read:score'] });
            expect((await log(tokenB, id)).status).toBe(404);
            expect((await log(key, id)).status).toBe(401);
            expect((await log(tokenA, 'not-an-id')).status).toBe(404);
        });
        it('is not in the key list (the list stays small)', async () => {
            await mint(tokenA, { scopes: ['read:score'] });
            const r = await request(app).get('/api/keys').set('Authorization', `Bearer ${tokenA}`);
            expect(JSON.stringify(r.body)).not.toContain('requestLog');
            expect(r.body.keys[0].scopes).toEqual(['read:score']);
        });
    });
});
