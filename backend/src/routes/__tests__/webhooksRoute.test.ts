import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import passport from 'passport';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { loadEnv } from '../../config/env';
import { setupSecurity } from '../../middleware/security';
import { onboardingRouter } from '../onboarding';
import { jobsRouter } from '../jobs';
import { webhooksRouter } from '../webhooks';
import { accountRouter } from '../account';
import { User } from '../../models/User';
import { SyncJob } from '../../models/SyncJob';
import { Job } from '../../models/Job';
import { WebhookDelivery, WebhookEndpoint } from '../../models/Webhook';
import { ExchangeConnection } from '../../models/ExchangeConnection';
import { encryptApiKey } from '../../utils/encryption';
import { waitUntil } from '../../test-utils/waitUntil';
import { hashPassword } from '../../utils/password';
import { setWebhookTransport, setWebhookResolver, type TransportRequest } from '../../webhooks/deliver';
import { verifySignature } from '../../webhooks/signature';

loadEnv();

vi.mock('../../services/SyncService', () => ({
    syncAccountTrades: vi.fn(async () => ({ inserted: 2, skipped: 0, failures: [], lookbackDays: 365, effectiveDays: { binance: 365 } })),
}));
vi.mock('../../services/MarketDataService', () => ({ MarketDataService: class { enrichAllPendingTrades = vi.fn().mockResolvedValue(true); } }));
vi.mock('../audit', async (orig) => ({
    ...(await orig() as any),
    executeAuditPipeline: vi.fn().mockResolvedValue({ savedAudit: { avgFillScore: 90, fillGrade: 'A' }, tradesScored: 2, totalIngested: 2 }),
}));

const app = express();
setupSecurity(app);
app.use(cookieParser());
app.use(passport.initialize());
app.use(express.json());
app.use('/api/onboarding', onboardingRouter);
app.use('/api/jobs', jobsRouter);
app.use('/api/webhooks', webhooksRouter);
app.use('/api/account', accountRouter);

const URL_OK = 'https://93.184.216.34/fillscore-hook';
const sent: TransportRequest[] = [];
let reply: () => Promise<{ status: number }> = async () => ({ status: 200 });
const realFetch = globalThis.fetch;

describe('webhook endpoints, test events and the events of sync and review', () => {
    let token: string; let userId: string; let otherToken: string; let otherId: string;
    const mlSecret = crypto.randomBytes(24).toString('hex');
    const PASSWORD = 'Password123!';
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Job.init(); await SyncJob.syncIndexes();
        const u = await User.create({ email: `test_wh_${Date.now()}@example.com`, passwordHash: await hashPassword(PASSWORD) });
        const o = await User.create({ email: `test_wh_o_${Date.now()}@example.com`, passwordHash: 'x' });
        userId = u._id.toString(); otherId = o._id.toString();
        const sign = (id: string) => jwt.sign({ userId: id, typ: 'access' }, process.env.JWT_ACCESS_SECRET || 'test1', { expiresIn: '15m' });
        token = sign(userId); otherToken = sign(otherId);
        await ExchangeConnection.create({ accountId: userId, exchange: 'binance', encryptedApiKey: encryptApiKey('k'), encryptedApiSecret: encryptApiKey('s'), lookbackDays: 365 });
        process.env.ML_SERVICE_URL = 'http://ml.test';
        process.env.ML_SERVICE_TOKEN_SECRET = mlSecret;
        vi.stubGlobal('fetch', async (url: string, init: any) => String(url).startsWith('http://ml.test')
            ? new Response(JSON.stringify({ runId: 'run-9', mode: 'deep' }), { status: 200 }) : realFetch(url, init));
        setWebhookTransport(async r => { sent.push(r); return reply(); });
    });
    afterEach(async () => {
        sent.length = 0; reply = async () => ({ status: 200 });
        await waitUntil(async () => (await Job.countDocuments({ accountId: { $in: [userId, otherId] }, state: 'leased' })) === 0, 'jobs to settle');
        await Job.deleteMany({ accountId: { $in: [userId, otherId] } });
        await SyncJob.deleteMany({ accountId: userId });
        await WebhookEndpoint.deleteMany({ accountId: { $in: [userId, otherId] } });
        await WebhookDelivery.deleteMany({ accountId: { $in: [userId, otherId] } });
    });
    afterAll(async () => {
        setWebhookTransport(null); setWebhookResolver(null); vi.unstubAllGlobals();
        delete process.env.ML_SERVICE_URL; delete process.env.ML_SERVICE_TOKEN_SECRET;
        await User.deleteMany({ email: /^test_wh_/ }); await ExchangeConnection.deleteMany({ accountId: userId }); await mongoose.disconnect();
    });

    const auth = (t = token) => ({ Authorization: `Bearer ${t}` });
    const create = (body: object, t = token) => request(app).post('/api/webhooks').set(auth(t)).send(body);
    const deliveries = async () => (await request(app).get('/api/webhooks/deliveries').set(auth())).body.deliveries as any[];

    it('no API-key scope reaches the webhook or job routes (a key cannot call a route outside the scope table)', async () => {
        const { scopeForPath } = await import('../../services/apiKeys');
        for (const p of ['/api/webhooks', '/api/webhooks/deliveries', '/api/webhooks/abc', '/api/jobs/abc', '/api/jobs/abc/events', '/api/onboarding/sync']) expect(scopeForPath(p)).toBeNull();
    });

    it('adds an endpoint (201, the secret once), lists it without the secret, and normalises nothing it was not given', async () => {
        const r = await create({ url: URL_OK, events: ['sync.completed', 'audit.ready'] });
        expect(r.status).toBe(201);
        expect(r.body.secret).toMatch(/^whsec_[0-9a-f]{48}$/);
        expect(r.body).toMatchObject({ url: URL_OK, events: ['sync.completed', 'audit.ready'] });
        const list = await request(app).get('/api/webhooks').set(auth());
        expect(list.status).toBe(200);
        expect(list.body.endpoints).toHaveLength(1);
        expect(Object.keys(list.body.endpoints[0]).sort()).toEqual(['createdAt', 'events', 'id', 'url']);
        expect(JSON.stringify(list.body)).not.toContain(r.body.secret);
        expect(list.body.events).toEqual(['sync.completed', 'audit.ready']);
    });

    it('refuses an unsafe URL with a reason, and bad input, and stores nothing (SSRF at creation)', async () => {
        const cases: [string, string][] = [
            ['http://93.184.216.34/h', 'not_https'], ['https://127.0.0.1/h', 'address_not_allowed'], ['https://[::1]/h', 'address_not_allowed'],
            ['https://169.254.169.254/latest/meta-data/', 'address_not_allowed'], ['https://10.0.0.5/h', 'address_not_allowed'],
            ['https://192.168.1.1/h', 'address_not_allowed'], ['https://user:pw@93.184.216.34/h', 'credentials_in_url'], ['not a url', 'invalid_url'],
        ];
        for (const [url, reason] of cases) {
            const r = await create({ url, events: ['sync.completed'] });
            expect([r.status, r.body.error, r.body.reason]).toEqual([400, 'url_not_allowed', reason]);
        }
        setWebhookResolver(async () => [{ address: '10.9.9.9', family: 4 }]);
        const named = await create({ url: 'https://looks-public.example.com/h', events: ['sync.completed'] });
        expect([named.status, named.body.reason]).toEqual([400, 'address_not_allowed']);
        setWebhookResolver(null);
        expect((await create({ url: URL_OK, events: [] })).status).toBe(400);
        expect((await create({ url: URL_OK, events: ['nope'] })).status).toBe(400);
        expect((await create({ url: URL_OK, events: ['sync.completed'], accountId: otherId })).status).toBe(400);
        expect(await WebhookEndpoint.countDocuments({ accountId: userId })).toBe(0);
    });

    it('at most 5 endpoints per account', async () => {
        for (let i = 0; i < 5; i++) expect((await create({ url: `${URL_OK}${i}`, events: ['sync.completed'] })).status).toBe(201);
        const sixth = await create({ url: `${URL_OK}6`, events: ['sync.completed'] });
        expect([sixth.status, sixth.body.error]).toEqual([409, 'too_many_endpoints']);
    });

    it('needs a login token; another account cannot read, test or delete an endpoint', async () => {
        const made = await create({ url: URL_OK, events: ['sync.completed'] });
        for (const [m, p] of [['get', '/api/webhooks'], ['get', '/api/webhooks/deliveries'], ['post', '/api/webhooks'], ['delete', `/api/webhooks/${made.body.id}`], ['post', `/api/webhooks/${made.body.id}/test`]] as const) {
            expect((await (request(app) as any)[m](p)).status).toBe(401);
        }
        expect((await request(app).post(`/api/webhooks/${made.body.id}/test`).set(auth(otherToken))).status).toBe(404);
        expect((await request(app).delete(`/api/webhooks/${made.body.id}`).set(auth(otherToken))).status).toBe(404);
        expect((await request(app).get('/api/webhooks').set(auth(otherToken))).body.endpoints).toEqual([]);
        expect((await request(app).delete('/api/webhooks/not-an-id').set(auth())).status).toBe(404);
        expect(await WebhookEndpoint.countDocuments({ accountId: userId })).toBe(1);
        expect((await request(app).delete(`/api/webhooks/${made.body.id}`).set(auth())).status).toBe(200);
        expect(await WebhookEndpoint.countDocuments({ accountId: userId })).toBe(0);
    });

    it('"Send test event": 202, a signed webhook.test delivery reaches the endpoint, and the log shows status and duration without the body', async () => {
        const made = await create({ url: URL_OK, events: ['sync.completed'] });
        const t = await request(app).post(`/api/webhooks/${made.body.id}/test`).set(auth());
        expect(t.status).toBe(202);
        await waitUntil(async () => (await deliveries())[0]?.state === 'delivered', 'the test delivery');
        expect(sent).toHaveLength(1);
        expect(verifySignature(made.body.secret, sent[0].headers['FillScore-Signature'], sent[0].body)).toEqual({ ok: true });
        expect(JSON.parse(sent[0].body)).toMatchObject({ event: 'webhook.test', data: { message: expect.any(String) } });
        const log = (await deliveries())[0];
        expect(Object.keys(log).sort()).toEqual(['attempts', 'createdAt', 'endpointId', 'event', 'id', 'state']);
        expect(log).toMatchObject({ id: t.body.deliveryId, event: 'webhook.test', state: 'delivered', endpointId: made.body.id });
        expect(log.attempts).toHaveLength(1);
        expect(log.attempts[0]).toMatchObject({ status: 200, error: null });
    });

    it('a test event is capped at 5 pending per endpoint (429)', async () => {
        reply = async () => ({ status: 500 });            // stays pending: the retry is 30 s away
        const made = await create({ url: URL_OK, events: ['sync.completed'] });
        for (let i = 0; i < 5; i++) expect((await request(app).post(`/api/webhooks/${made.body.id}/test`).set(auth())).status).toBe(202);
        const sixth = await request(app).post(`/api/webhooks/${made.body.id}/test`).set(auth());
        expect([sixth.status, sixth.body.error]).toEqual([429, 'too_many_pending_tests']);
    });

    // Phase C reviewer, 2026-12-05: a test delivery stuck pending (its job died on an expired lease) must not block the button for ever, and
    // delivered tests must not allow unlimited outbound requests either.
    it('a test delivery stuck pending for over an hour no longer counts toward the pending cap', async () => {
        const made = await create({ url: URL_OK, events: ['sync.completed'] });
        const stale = new Date(Date.now() - 2 * 3_600_000);
        for (let i = 0; i < 5; i++) await WebhookDelivery.create({ accountId: userId, endpointId: made.body.id, eventId: `evt_old_${i}`, event: 'webhook.test', body: '{}', state: 'pending', attempts: [], createdAt: stale });
        expect((await request(app).post(`/api/webhooks/${made.body.id}/test`).set(auth())).status).toBe(202);
    });
    it('test events are capped at 20 per endpoint in ten minutes, whatever their state (429 too_many_tests)', async () => {
        const made = await create({ url: URL_OK, events: ['sync.completed'] });
        const recent = new Date(Date.now() - 60_000);
        for (let i = 0; i < 20; i++) await WebhookDelivery.create({ accountId: userId, endpointId: made.body.id, eventId: `evt_done_${i}`, event: 'webhook.test', body: '{}', state: 'delivered', attempts: [], createdAt: recent });
        const over = await request(app).post(`/api/webhooks/${made.body.id}/test`).set(auth());
        expect([over.status, over.body.error]).toEqual([429, 'too_many_tests']);
    });

    it('sync.completed: a finished sync job delivers the sync\'s own outcome to subscribed endpoints only', async () => {
        const sub = await create({ url: URL_OK, events: ['sync.completed'] });
        await create({ url: `${URL_OK}-other`, events: ['audit.ready'] });
        const r = await request(app).post('/api/onboarding/sync').set(auth());
        expect(r.status).toBe(202);
        await waitUntil(async () => (await deliveries()).some(d => d.event === 'sync.completed' && d.state === 'delivered'), 'the sync.completed delivery');
        // late sends of the previous test's retried test events may share `sent`: look at the sync.completed ones only
        const mine = sent.filter(s => JSON.parse(s.body).event === 'sync.completed');
        expect(mine).toHaveLength(1);
        expect(mine[0].url).toBe(URL_OK);                       // the audit.ready-only endpoint received nothing
        const body = JSON.parse(mine[0].body);
        expect(body.data).toEqual({ syncId: r.body.syncId, jobId: r.body.jobId, state: 'done', tradesIngested: 2, tradesScored: 2, fillScore: 90, grade: 'A' });
        expect(verifySignature(sub.body.secret, mine[0].headers['FillScore-Signature'], mine[0].body).ok).toBe(true);
    });

    it('audit.ready: a finished review job delivers its run id', async () => {
        await create({ url: URL_OK, events: ['audit.ready'] });
        const r = await request(app).post('/api/jobs/review').set(auth()).send({ symbol: 'ETHUSDT' });
        await waitUntil(async () => (await deliveries()).some(d => d.event === 'audit.ready' && d.state === 'delivered'), 'the audit.ready delivery');
        expect(JSON.parse(sent[0].body).data).toEqual({ jobId: r.body.jobId, runId: 'run-9', mode: 'deep', symbol: 'ETHUSDT' });
    });

    it('the account export lists endpoints and deliveries without any secret or body; erasing the account removes them', async () => {
        const made = await create({ url: URL_OK, events: ['sync.completed'] });
        await request(app).post(`/api/webhooks/${made.body.id}/test`).set(auth());
        await waitUntil(async () => (await deliveries())[0]?.state === 'delivered', 'the test delivery');
        const ex = JSON.parse((await request(app).get('/api/account/export').set(auth())).text);
        expect(ex.webhooks).toEqual([{ url: URL_OK, events: ['sync.completed'], createdAt: expect.any(String) }]);
        expect(ex.webhookDeliveries).toHaveLength(1);
        expect(JSON.stringify(ex)).not.toContain(made.body.secret);
        expect(JSON.stringify(ex.webhookDeliveries)).not.toContain('"body"');

        const del = await request(app).delete('/api/account').set(auth()).send({ password: PASSWORD });
        expect(del.status).toBe(200);
        expect(await WebhookEndpoint.countDocuments({ accountId: userId })).toBe(0);
        expect(await WebhookDelivery.countDocuments({ accountId: userId })).toBe(0);
    });
});
