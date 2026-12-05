import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { Job } from '../../models/Job';
import { WebhookDelivery, WebhookEndpoint } from '../../models/Webhook';
import { createEndpoint, emitEvent } from '../service';
import { webhookHandler, httpsTransport, setWebhookTransport, setWebhookResolver, WEBHOOK_MAX_ATTEMPTS, type TransportRequest } from '../deliver';
import { runOnce } from '../../jobs/worker';
import { verifySignature } from '../signature';
import { decryptApiKey } from '../../utils/encryption';
import { secretContext } from '../secrets';

// Order of 2026-12-05, C2: the delivery handler, run through the real job queue and worker; only the network edge is faked.
const ACC = 'wh-acc-1';
const OTHER = 'wh-acc-2';
const URL_OK = 'https://93.184.216.34/hook';         // an IP literal: no DNS involved

const sent: TransportRequest[] = [];
let reply: (r: TransportRequest) => Promise<{ status: number }> = async () => ({ status: 200 });
const run = () => runOnce({ webhook: webhookHandler });
const clear = async () => {
    await Job.deleteMany({ accountId: { $regex: '^wh-' } });
    await WebhookEndpoint.deleteMany({ accountId: { $regex: '^wh-' } });
    await WebhookDelivery.deleteMany({ accountId: { $regex: '^wh-' } });
};
const makeDue = () => Job.updateMany({ accountId: ACC, state: 'queued' }, { $set: { runAt: new Date(Date.now() - 1000) } });

beforeAll(async () => { process.env.JOBS_KICK = 'off'; await mongoose.connect(process.env.MONGODB_URI!); await Job.init(); });
afterEach(async () => { sent.length = 0; reply = async () => ({ status: 200 }); setWebhookTransport(null); setWebhookResolver(null); await clear(); });
afterAll(async () => { delete process.env.JOBS_KICK; await clear(); await mongoose.disconnect(); });

const arm = () => setWebhookTransport(async r => { sent.push(r); return reply(r); });

describe('emitEvent', () => {
    it('queues one delivery and one webhook job per subscribed endpoint only', async () => {
        const a = await createEndpoint(ACC, URL_OK, ['sync.completed']);
        await createEndpoint(ACC, URL_OK, ['audit.ready']);
        await createEndpoint(OTHER, URL_OK, ['sync.completed']);
        expect(await emitEvent(ACC, 'sync.completed', { syncId: 's1' })).toBe(1);
        const ds = await WebhookDelivery.find({ accountId: ACC }).lean();
        expect(ds).toHaveLength(1);
        expect([String(ds[0].endpointId), ds[0].event, ds[0].state]).toEqual([String(a.endpoint._id), 'sync.completed', 'pending']);
        expect(await Job.countDocuments({ accountId: ACC, type: 'webhook' })).toBe(1);
        expect(await Job.countDocuments({ accountId: OTHER })).toBe(0);
    });
    it('the body holds the event id, name, time and data only', async () => {
        await createEndpoint(ACC, URL_OK, ['audit.ready']);
        await emitEvent(ACC, 'audit.ready', { jobId: 'j1', runId: 'r1', symbol: 'BTCUSDT', mode: 'deep' });
        const d = (await WebhookDelivery.findOne({ accountId: ACC }).lean())!;
        const body = JSON.parse(d.body);
        expect(Object.keys(body).sort()).toEqual(['createdAt', 'data', 'event', 'id']);
        expect(body.event).toBe('audit.ready');
        expect(body.id).toBe(d.eventId);
        expect(body.data).toEqual({ jobId: 'j1', runId: 'r1', symbol: 'BTCUSDT', mode: 'deep' });
    });
    it('no endpoint, no delivery; and it never throws', async () => {
        expect(await emitEvent(ACC, 'sync.completed', {})).toBe(0);
        expect(await WebhookDelivery.countDocuments({ accountId: ACC })).toBe(0);
    });
});

describe('the signing secret', () => {
    it('is stored encrypted, bound to the account and endpoint, and returned only by createEndpoint', async () => {
        const { endpoint, secret } = await createEndpoint(ACC, URL_OK, ['sync.completed']);
        expect(secret).toMatch(/^whsec_[0-9a-f]{48}$/);
        const raw = (await WebhookEndpoint.findById(endpoint._id).lean())!;
        expect(JSON.stringify(raw)).not.toContain(secret);
        expect(decryptApiKey(raw.secret, secretContext(ACC, String(endpoint._id)))).toBe(secret);
        expect(() => decryptApiKey(raw.secret, secretContext(OTHER, String(endpoint._id)))).toThrow();     // copied to another account
        expect(() => decryptApiKey(raw.secret, secretContext(ACC, 'someotherendpoint'))).toThrow();        // copied to another endpoint
    });
});

describe('delivery', () => {
    it('sends the stored body with a signature the receiver can verify with the secret, and records status and duration', async () => {
        arm();
        const { secret } = await createEndpoint(ACC, URL_OK, ['sync.completed']);
        await emitEvent(ACC, 'sync.completed', { syncId: 's1', state: 'done' });
        expect(await run()).toBe('succeeded');
        expect(sent).toHaveLength(1);
        const d = (await WebhookDelivery.findOne({ accountId: ACC }).lean())!;
        expect(sent[0].url).toBe(URL_OK);
        expect(sent[0].body).toBe(d.body);
        expect(sent[0].timeoutMs).toBe(5000);
        expect(verifySignature(secret, sent[0].headers['FillScore-Signature'], sent[0].body)).toEqual({ ok: true });
        expect(sent[0].headers['FillScore-Event']).toBe('sync.completed');
        expect(sent[0].headers['FillScore-Delivery']).toBe(String(d._id));
        expect(d.state).toBe('delivered');
        expect(d.attempts).toHaveLength(1);
        expect(d.attempts[0]).toMatchObject({ status: 200, error: null });
        expect(d.attempts[0].ms).toBeGreaterThanOrEqual(0);
    });

    it('a 500 keeps the delivery pending and retries after 30 s; after 5 attempts the delivery is failed and the job dead; every attempt is logged', async () => {
        arm();
        reply = async () => ({ status: 500 });
        await createEndpoint(ACC, URL_OK, ['sync.completed']);
        await emitEvent(ACC, 'sync.completed', {});
        expect(WEBHOOK_MAX_ATTEMPTS).toBe(5);
        expect(await run()).toBe('retry');
        let job = (await Job.findOne({ accountId: ACC, type: 'webhook' }).lean())!;
        expect([job.state, job.attempts]).toEqual(['queued', 1]);
        expect(job.runAt.getTime() - Date.now()).toBeGreaterThan(25_000);          // backoff 30 s
        expect((await WebhookDelivery.findOne({ accountId: ACC }).lean())!.state).toBe('pending');
        for (let i = 2; i <= 5; i++) { await makeDue(); expect(await run()).toBe(i < 5 ? 'retry' : 'dead'); }
        job = (await Job.findOne({ accountId: ACC, type: 'webhook' }).lean())!;
        expect([job.state, job.attempts]).toEqual(['dead', 5]);
        const d = (await WebhookDelivery.findOne({ accountId: ACC }).lean())!;
        expect(d.state).toBe('failed');
        expect(d.attempts.map(a => a.status)).toEqual([500, 500, 500, 500, 500]);
        expect(sent).toHaveLength(5);
    });

    it('a delivery that fails twice and then succeeds ends delivered with 3 logged attempts', async () => {
        arm();
        let n = 0;
        reply = async () => ({ status: ++n < 3 ? 503 : 204 });
        await createEndpoint(ACC, URL_OK, ['sync.completed']);
        await emitEvent(ACC, 'sync.completed', {});
        for (let i = 0; i < 3; i++) { await makeDue(); await run(); }
        const d = (await WebhookDelivery.findOne({ accountId: ACC }).lean())!;
        expect([d.state, d.attempts.map(a => a.status)]).toEqual(['delivered', [503, 503, 204]]);
    });

    it('a redirect is a failed attempt and is not followed', async () => {
        arm();
        reply = async () => ({ status: 302 });
        await createEndpoint(ACC, URL_OK, ['sync.completed']);
        await emitEvent(ACC, 'sync.completed', {});
        expect(await run()).toBe('retry');
        expect(sent).toHaveLength(1);
        expect((await WebhookDelivery.findOne({ accountId: ACC }).lean())!.attempts[0].status).toBe(302);
    });

    it('a transport error is logged as a fixed code; neither the error text nor the URL is stored', async () => {
        arm();
        reply = async () => { throw Object.assign(new Error('connect ECONNREFUSED https://user-host.internal.example:9/secret-path'), { code: 'ECONNREFUSED' }); };
        await createEndpoint(ACC, URL_OK, ['sync.completed']);
        await emitEvent(ACC, 'sync.completed', {});
        await run();
        const d = (await WebhookDelivery.findOne({ accountId: ACC }).lean())!;
        expect(d.attempts[0]).toMatchObject({ status: null, error: 'connection_error' });
        const job = (await Job.findOne({ accountId: ACC, type: 'webhook' }).lean())!;
        expect(JSON.stringify([d.attempts, job.lastError, job.events])).not.toMatch(/user-host|secret-path|ECONNREFUSED/);
    });

    it('a repeated run for a delivery that was already delivered sends nothing (idempotent)', async () => {
        arm();
        await createEndpoint(ACC, URL_OK, ['sync.completed']);
        await emitEvent(ACC, 'sync.completed', {});
        await run();
        const d = (await WebhookDelivery.findOne({ accountId: ACC }).lean())!;
        const { enqueue } = await import('../../jobs/queue');
        await enqueue({ accountId: ACC, type: 'webhook', idempotencyKey: 'again-0001', payload: { deliveryId: String(d._id) } });
        expect(await run()).toBe('succeeded');
        expect(sent).toHaveLength(1);
    });

    it('an endpoint deleted before delivery ends the delivery as failed and the job dead, sending nothing', async () => {
        arm();
        const { endpoint } = await createEndpoint(ACC, URL_OK, ['sync.completed']);
        await emitEvent(ACC, 'sync.completed', {});
        await WebhookEndpoint.deleteOne({ _id: endpoint._id });
        expect(await run()).toBe('dead');
        expect(sent).toHaveLength(0);
        const d = (await WebhookDelivery.findOne({ accountId: ACC }).lean())!;
        expect([d.state, d.attempts[0].error]).toEqual(['failed', 'endpoint_deleted']);
    });
});

describe('SSRF at delivery', () => {
    it('an endpoint stored with a private address (written past the route) is refused: nothing is sent, the job is dead at once', async () => {
        arm();
        for (const url of ['https://127.0.0.1/x', 'https://169.254.169.254/latest', 'https://10.0.0.7/x', 'http://93.184.216.34/x']) {
            await clear();
            await createEndpoint(ACC, url, ['sync.completed']);
            await emitEvent(ACC, 'sync.completed', {});
            expect(await run()).toBe('dead');
            expect(sent).toHaveLength(0);
            expect((await WebhookDelivery.findOne({ accountId: ACC }).lean())!.state).toBe('failed');
        }
    });
    it('a hostname that was public when saved but resolves to a private address now is refused at delivery (rebinding)', async () => {
        arm();
        await createEndpoint(ACC, 'https://hooks.example.com/x', ['sync.completed']);
        await emitEvent(ACC, 'sync.completed', {});
        setWebhookResolver(async () => [{ address: '10.1.2.3', family: 4 }]);
        expect(await run()).toBe('dead');
        expect(sent).toHaveLength(0);
        expect((await WebhookDelivery.findOne({ accountId: ACC }).lean())!.attempts[0].error).toBe('url_address_not_allowed');
    });
    it('a name that does not resolve is retried, not killed', async () => {
        arm();
        await createEndpoint(ACC, 'https://hooks.example.com/x', ['sync.completed']);
        await emitEvent(ACC, 'sync.completed', {});
        setWebhookResolver(async () => { throw new Error('ENOTFOUND'); });
        expect(await run()).toBe('retry');
    });
    it('the real transport refuses to connect when the name resolves to a private address at connect time', async () => {
        const t = httpsTransport(async () => [{ address: '127.0.0.1', family: 4 }]);
        await expect(t({ url: 'https://rebind.example.com/x', headers: {}, body: '{}', timeoutMs: 2000 })).rejects.toThrow('blocked_address');
    });
});
