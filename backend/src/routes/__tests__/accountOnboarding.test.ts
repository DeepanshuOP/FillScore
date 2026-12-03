import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { loadEnv } from '../../config/env';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { ExchangeConnection } from '../../models/ExchangeConnection';
import { SyncJob } from '../../models/SyncJob';
import { OrderMeasurement } from '../../models/OrderMeasurement';
import { UsageCounter } from '../../models/UsageCounter';
import { encryptApiKey } from '../../utils/encryption';

loadEnv();
const app = createApp();

/**
 * GET /api/account/onboarding: the account's real states, one per checklist step. Hand values, state by state:
 *   nothing stored                         -> no step done, next = connectKey
 *   + a Binance connection                 -> connectKey done, next = firstSync
 *   + a sync job in state running          -> firstSync NOT done (state running), next = firstSync
 *   + the sync job done                    -> firstSync done, next = firstMeasuredOrder
 *   + 2 measurements: one measured, one with an unmeasuredReason -> measuredOrders = 1 (the reason one is not counted), firstMeasuredOrder done
 *   + one signedReport counter             -> firstSignedReport done, next = null (the three required steps are done)
 *   + one exportCheck counter              -> optional step done
 */
describe('GET /api/account/onboarding', () => {
    let token: string; let userId: string; let other: string;
    const get = (t = token) => request(app).get('/api/account/onboarding').set('Authorization', `Bearer ${t}`);
    const step = (body: any, key: string) => body.steps.find((s: any) => s.key === key);

    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        const u = await User.create({ email: `test_onb_${Date.now()}@example.com`, passwordHash: 'x' });
        userId = u._id.toString();
        const o = await User.create({ email: `test_onb_other_${Date.now()}@example.com`, passwordHash: 'x' });
        other = o._id.toString();
        token = jwt.sign({ userId, typ: 'access' }, process.env.JWT_ACCESS_SECRET || 'test1', { expiresIn: '15m' });
    });
    const clean = async () => {
        for (const id of [userId, other]) {
            await ExchangeConnection.deleteMany({ accountId: id }); await SyncJob.deleteMany({ accountId: id });
            await OrderMeasurement.deleteMany({ accountId: id }); await UsageCounter.deleteMany({ accountId: id });
        }
    };
    beforeEach(clean);
    afterAll(async () => { await clean(); await User.deleteMany({ email: /^test_onb_/ }); await mongoose.disconnect(); });

    const connect = (accountId = userId) => ExchangeConnection.create({ accountId, exchange: 'binance', encryptedApiKey: encryptApiKey('k'), encryptedApiSecret: encryptApiKey('s') });
    const job = (state: string, accountId = userId) => SyncJob.create({ accountId, syncId: 's1', state, startedAt: new Date('2026-12-03T09:00:00Z'), finishedAt: state === 'running' ? undefined : new Date('2026-12-03T09:05:00Z'), syncLockExpiresAt: new Date('2026-12-03T09:15:00Z') });
    const measurement = (orderId: string, measured: boolean, accountId = userId) => OrderMeasurement.create({
        accountId, exchange: 'binance', symbol: 'BTCUSDT', orderId, version: 'v2', side: 1, arrivalMs: 1, measuredAt: new Date('2026-12-03T09:06:00Z'),
        shortfall: measured ? { total_bps: 3 } : null, unmeasuredReason: measured ? null : 'no_public_trades',
    });

    it('needs a signed-in account', async () => {
        expect((await request(app).get('/api/account/onboarding')).status).toBe(401);
    });

    it('nothing stored: no step done, the next step is the key', async () => {
        const r = await get();
        expect(r.status).toBe(200);
        expect(r.body.steps.map((s: any) => [s.key, s.done, s.optional])).toEqual([
            ['connectKey', false, false], ['firstSync', false, false], ['firstMeasuredOrder', false, false], ['firstSignedReport', false, false], ['exportCheck', false, true],
        ]);
        expect(r.body.next).toBe('connectKey');
    });

    it('a connection ticks the first step; the next is the first sync', async () => {
        await connect();
        const r = await get();
        expect(step(r.body, 'connectKey')).toMatchObject({ done: true, exchanges: ['binance'] });
        expect(r.body.next).toBe('firstSync');
    });

    it('a sync that is still running is not a finished first sync', async () => {
        await connect(); await job('running');
        const r = await get();
        expect(step(r.body, 'firstSync')).toMatchObject({ done: false, state: 'running' });
        expect(r.body.next).toBe('firstSync');
    });

    it('a finished sync ticks the second step and carries its time', async () => {
        await connect(); await job('done');
        const r = await get();
        expect(step(r.body, 'firstSync')).toMatchObject({ done: true, state: 'done', finishedAt: '2026-12-03T09:05:00.000Z' });
        expect(r.body.next).toBe('firstMeasuredOrder');
    });

    it('a good sync followed by a failed one serves the time of the good one, never the failed job\'s finish', async () => {
        await ExchangeConnection.create({ accountId: userId, exchange: 'binance', encryptedApiKey: encryptApiKey('k'), encryptedApiSecret: encryptApiKey('s'), lastSyncAt: new Date('2026-12-02T08:00:00Z') });
        await job('failed');                                                   // finished 2026-12-03T09:05 with a failure
        const r = await get();
        expect(step(r.body, 'firstSync')).toMatchObject({ done: true, state: 'failed', finishedAt: '2026-12-02T08:00:00.000Z' });
    });

    it('counts only measured orders: an order with an unmeasured reason is not one', async () => {
        await connect(); await job('done');
        await measurement('1', true); await measurement('2', false);
        const r = await get();
        expect(step(r.body, 'firstMeasuredOrder')).toMatchObject({ done: true, measuredOrders: 1 });
        expect(r.body.next).toBe('firstSignedReport');
    });

    it('only unmeasured orders: the step stays open with a count of 0', async () => {
        await connect(); await job('done'); await measurement('2', false);
        const r = await get();
        expect(step(r.body, 'firstMeasuredOrder')).toMatchObject({ done: false, measuredOrders: 0 });
    });

    it('a signed report ticks the fourth step; with the three required steps done there is no next step', async () => {
        await connect(); await job('done'); await measurement('1', true);
        await UsageCounter.create({ accountId: userId, kind: 'signedReport', day: '2026-12-03', count: 1 });
        const r = await get();
        expect(step(r.body, 'firstSignedReport').done).toBe(true);
        expect(step(r.body, 'exportCheck').done).toBe(false);
        expect(r.body.next).toBeNull();
    });

    it('a checked export ticks the optional step and never decides the next step', async () => {
        await UsageCounter.create({ accountId: userId, kind: 'exportCheck', day: '2026-12-03', count: 2 });
        const r = await get();
        expect(step(r.body, 'exportCheck').done).toBe(true);
        expect(r.body.next).toBe('connectKey');
    });

    it("another account's key, sync, orders and reports tick nothing", async () => {
        await connect(other); await job('done', other); await measurement('1', true, other);
        await UsageCounter.create({ accountId: other, kind: 'signedReport', day: '2026-12-03', count: 5 });
        const r = await get();
        expect(r.body.steps.every((s: any) => s.done === false)).toBe(true);
    });
});
