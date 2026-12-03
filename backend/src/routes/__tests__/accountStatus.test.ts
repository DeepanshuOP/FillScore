import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { loadEnv } from '../../config/env';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { ExchangeConnection } from '../../models/ExchangeConnection';
import { OrderMeasurement } from '../../models/OrderMeasurement';
import { encryptApiKey } from '../../utils/encryption';

loadEnv();
const app = createApp();

/**
 * GET /api/account/status: what the Status page prints about the signed-in account (the venues' own state is the preflight route's).
 * Hand values:
 *   Binance connection synced 2026-12-03T09:05:00Z (all of it), OKX connection never synced, Bybit not connected
 *     -> connections: binance { lastSyncAt 09:05, lastSyncPartial false, status ok }, okx { lastSyncAt null, status needs_attention }
 *   measurements: a measured one at 09:06, a measured one at 09:30, one with an unmeasured reason at 09:45 (not a measurement of cost),
 *     and another account's at 10:00 -> lastMeasurementAt = 09:30 (the latest of this account's measured orders)
 */
describe('GET /api/account/status', () => {
    let token: string; let userId: string; let other: string;
    const get = (t = token) => request(app).get('/api/account/status').set('Authorization', `Bearer ${t}`);
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        userId = (await User.create({ email: `test_status_${Date.now()}@example.com`, passwordHash: 'x' }))._id.toString();
        other = (await User.create({ email: `test_status_o_${Date.now()}@example.com`, passwordHash: 'x' }))._id.toString();
        token = jwt.sign({ userId, typ: 'access' }, process.env.JWT_ACCESS_SECRET || 'test1', { expiresIn: '15m' });
    });
    const clean = async () => { for (const id of [userId, other]) { await ExchangeConnection.deleteMany({ accountId: id }); await OrderMeasurement.deleteMany({ accountId: id }); } };
    beforeEach(clean);
    afterAll(async () => { await clean(); await User.deleteMany({ email: /^test_status_/ }); await mongoose.disconnect(); });

    const conn = (accountId: string, exchange: 'binance' | 'okx' | 'bybit', extra: Record<string, unknown> = {}) =>
        ExchangeConnection.create({ accountId, exchange, encryptedApiKey: encryptApiKey('k'), encryptedApiSecret: encryptApiKey('s'), ...extra });
    const meas = (accountId: string, orderId: string, at: string, measured: boolean) => OrderMeasurement.create({
        accountId, exchange: 'binance', symbol: 'BTCUSDT', orderId, version: 'v2', side: 1, arrivalMs: 1, measuredAt: new Date(at),
        shortfall: measured ? { total_bps: 3 } : null, unmeasuredReason: measured ? null : 'no_public_trades',
    });

    it('needs a signed-in account', async () => {
        expect((await request(app).get('/api/account/status')).status).toBe(401);
    });

    it('an account with nothing: no connection and no measurement time', async () => {
        const r = await get();
        expect(r.status).toBe(200);
        expect(r.body).toEqual({ connections: [], lastMeasurementAt: null });
    });

    it("serves each connection's last successful sync and the time of the last measured order", async () => {
        await conn(userId, 'binance', { lastSyncAt: new Date('2026-12-03T09:05:00Z'), lastSyncPartial: false });
        await conn(userId, 'okx', { status: 'needs_attention' });
        await meas(userId, '1', '2026-12-03T09:06:00Z', true); await meas(userId, '2', '2026-12-03T09:30:00Z', true); await meas(userId, '3', '2026-12-03T09:45:00Z', false);
        await meas(other, '9', '2026-12-03T10:00:00Z', true);
        const r = await get();
        expect(r.body).toEqual({
            connections: [
                { exchange: 'binance', status: 'ok', lastSyncAt: '2026-12-03T09:05:00.000Z', lastSyncPartial: false },
                { exchange: 'okx', status: 'needs_attention', lastSyncAt: null, lastSyncPartial: false },
            ],
            lastMeasurementAt: '2026-12-03T09:30:00.000Z',
        });
    });

    it("never carries another account's connection or measurement, nor any key material", async () => {
        await conn(other, 'binance', { lastSyncAt: new Date('2026-12-03T09:05:00Z') });
        await meas(other, '9', '2026-12-03T10:00:00Z', true);
        const r = await get();
        expect(r.body).toEqual({ connections: [], lastMeasurementAt: null });
        await conn(userId, 'binance');
        expect(JSON.stringify((await get()).body)).not.toMatch(/encrypted|apiKey|secret|iv|authTag/i);
    });
});
