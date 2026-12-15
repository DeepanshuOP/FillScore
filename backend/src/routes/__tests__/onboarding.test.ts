import { SyncJob } from '../../models/SyncJob';
import { waitForSync } from '../../test-utils/waitForSync';
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';
import cookieParser from 'cookie-parser';
import passport from '../../config/passport';
import { setupSecurity } from '../../middleware/security';
import { onboardingRouter, connectLimiter } from '../onboarding';
import { ExchangeConnection } from '../../models/ExchangeConnection';
import { User } from '../../models/User';
import { Trade } from '../../models/Trade';
import { Audit } from '../../models/Audit';
import jwt from 'jsonwebtoken';
import { loadEnv } from '../../config/env';
import { encryptApiKey } from '../../utils/encryption';

loadEnv();

vi.mock('../../services/keyValidation', () => ({
    validateBinanceKey: vi.fn(),
    validateBybitKey: vi.fn(),
    validateOKXKey: vi.fn()
}));
import { validateBinanceKey, validateBybitKey, validateOKXKey } from '../../services/keyValidation';
const mockValidateBinanceKey = validateBinanceKey as any;
const mockValidateBybitKey = validateBybitKey as any;
const mockValidateOKXKey = validateOKXKey as any;

vi.mock('../../services/BinanceHistorySync', () => ({
    BinanceHistorySync: class {
        constructor(_k: string, _s: string, private userId: string) {}
        async run() {
            const { Trade } = await import('../../models/Trade');
            await Trade.updateOne(
                { accountId: this.userId, tradeId: 'mock_BTCUSDT' },
                { $setOnInsert: {
                    accountId: this.userId, userId: this.userId, exchange: 'binance', symbol: 'BTCUSDT',
                    tradeId: 'mock_BTCUSDT', orderId: 'order_BTCUSDT', side: 'BUY', orderType: 'LIMIT', isMaker: true,
                    executionPrice: 50000, quantity: 1, notional: 50000, fee: 5, feeAsset: 'USDT',
                    executedAt: new Date(), dataSource: 'real-user',
                }},
                { upsert: true }
            );
            return { inserted: 1, skipped: 0, symbolsScanned: 1, invalidSymbols: [], requests: 3, partial: false };
        }
    },
}));

vi.mock('../../services/TradeIngestionService', () => {
    return {
        TradeIngestionService: class {
            ingestForUser = vi.fn().mockImplementation(async (accountId, k, s, symbol) => {
                const { Trade } = await import('../../models/Trade');
                await Trade.updateOne(
                    { accountId, tradeId: `mock_${symbol}` },
                    { $setOnInsert: {
                        accountId,
                        userId: accountId,
                        exchange: 'binance',
                        symbol,
                        tradeId: `mock_${symbol}`,
                        orderId: `order_${symbol}`,
                        side: 'BUY',
                        orderType: 'LIMIT',
                        isMaker: true,
                        executionPrice: 50000,
                        quantity: 1,
                        notional: 50000,
                        fee: 5,
                        feeAsset: 'USDT',
                        executedAt: new Date(),
                        dataSource: 'real-user'
                    }},
                    { upsert: true }
                );
                return { inserted: 1, skipped: 0 };
            })
        }
    };
});

// Mock executeAuditPipeline so it doesn't fail on perfectly shaping EnrichedTrades in tests
vi.mock('../audit', async (importOriginal) => {
    const actual = await importOriginal() as any;
    return {
        ...actual,
        executeAuditPipeline: vi.fn().mockResolvedValue({
            savedAudit: { avgFillScore: 90, fillGrade: 'A' },
            tradesScored: 1,
            totalIngested: 1
        })
    };
});

// Mock MarketDataService to skip external price enrichment
vi.mock('../../services/MarketDataService', () => {
    return {
        MarketDataService: class {
            enrichAllPendingTrades = vi.fn().mockResolvedValue(true)
        }
    };
});

const app = express();
setupSecurity(app);
app.use(cookieParser());
app.use(passport.initialize());
app.use(express.json());
app.use('/api/onboarding', onboardingRouter);

describe('Onboarding Routes', () => {
    let accessToken: string;
    let userId: string;

    beforeAll(async () => {
        const uri = process.env.MONGODB_URI;
        if (!uri) throw new Error("MONGODB_URI not set");
        await mongoose.connect(uri);

        const user = new User({
            email: `test_onboarding_${Date.now()}@example.com`,
            passwordHash: 'dummy'
        });
        await user.save();
        userId = user._id.toString();

        // typ:'access' is required since access/refresh token types are checked on use (F-27, item 1.6)
        accessToken = jwt.sign(
            { userId, typ: 'access' },
            process.env.JWT_ACCESS_SECRET || 'test1',
            { expiresIn: '15m' }
        );
    });

    afterAll(async () => {
        await User.deleteMany({ email: { $regex: /^test_onboarding_/ } });
        await mongoose.disconnect();
    });

    afterEach(async () => {
        await ExchangeConnection.deleteMany({ accountId: userId });
        await Trade.deleteMany({ accountId: userId });
        await Audit.deleteMany({ accountId: userId });
        await SyncJob.deleteMany({ accountId: userId });
        vi.clearAllMocks();
        for (const key of ['::ffff:127.0.0.1', '127.0.0.1', '::1']) {
            await connectLimiter.resetKey(key);
        }
    });

    describe('POST /api/onboarding/connect', () => {
        it('returns 401 if unauthenticated /connect', async () => {
            const res = await request(app).post('/api/onboarding/connect').send({
                exchange: 'binance',
                apiKey: 'test',
                apiSecret: 'test'
            });
            expect(res.status).toBe(401);
        });

        it('rejects an exchange name we do not know', async () => {
            const res = await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({ exchange: 'kraken', apiKey: 'test_key', apiSecret: 'test_secret' });

            expect(res.status).toBe(400);
            expect(res.body.error).toBe('invalid_request');
            expect(await ExchangeConnection.countDocuments({ accountId: userId })).toBe(0);
        });

        it('rejects oversized credentials before they reach an exchange', async () => {
            const res = await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({ exchange: 'binance', apiKey: 'k'.repeat(300), apiSecret: 's' });

            expect(res.status).toBe(400);
            expect(mockValidateBinanceKey).not.toHaveBeenCalled();
        });

        it('connects a read-only Bybit key and stores it encrypted', async () => {
            mockValidateBybitKey.mockResolvedValueOnce(undefined);
            const res = await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({ exchange: 'bybit', apiKey: 'bybit_plain_key', apiSecret: 'bybit_plain_secret' });

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ success: true, exchange: 'bybit' });
            expect(mockValidateBybitKey).toHaveBeenCalledWith('bybit_plain_key', 'bybit_plain_secret');

            const raw = await ExchangeConnection.collection.findOne({ accountId: userId, exchange: 'bybit' });
            expect(JSON.stringify(raw)).not.toContain('bybit_plain_key');
            expect(JSON.stringify(raw)).not.toContain('bybit_plain_secret');
        });

        it('rejects a Bybit key with trading rights and stores nothing', async () => {
            mockValidateBybitKey.mockRejectedValueOnce(new Error('key_not_read_only'));
            const res = await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({ exchange: 'bybit', apiKey: 'k', apiSecret: 's' });

            expect(res.status).toBe(400);
            expect(res.body.error).toBe('key_not_read_only');
            expect(await ExchangeConnection.countDocuments({ accountId: userId })).toBe(0);
        });

        it('requires a passphrase for OKX', async () => {
            const res = await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({ exchange: 'okx', apiKey: 'k', apiSecret: 's' });

            expect(res.status).toBe(400);
            expect(res.body.error).toBe('passphrase_required');
            expect(mockValidateOKXKey).not.toHaveBeenCalled();
        });

        it('connects a read-only OKX key and stores the passphrase encrypted', async () => {
            mockValidateOKXKey.mockResolvedValueOnce(undefined);
            const res = await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({ exchange: 'okx', apiKey: 'okx_plain_key', apiSecret: 'okx_plain_secret', apiPassphrase: 'okx_plain_pass' });

            expect(res.status).toBe(200);
            expect(mockValidateOKXKey).toHaveBeenCalledWith('okx_plain_key', 'okx_plain_secret', 'okx_plain_pass');

            const raw = await ExchangeConnection.collection.findOne({ accountId: userId, exchange: 'okx' });
            expect(raw?.encryptedPassphrase).toBeDefined();
            const stored = JSON.stringify(raw);
            expect(stored).not.toContain('okx_plain_key');
            expect(stored).not.toContain('okx_plain_pass');
        });

        it('does not store a passphrase for exchanges that do not use one', async () => {
            mockValidateBinanceKey.mockResolvedValueOnce(undefined);
            await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({ exchange: 'binance', apiKey: 'k', apiSecret: 's', apiPassphrase: 'ignored' });

            const raw = await ExchangeConnection.collection.findOne({ accountId: userId, exchange: 'binance' });
            expect(raw?.encryptedPassphrase).toBeUndefined();
        });

        it('returns 400 key_not_read_only if validation throws key_not_read_only and stores nothing', async () => {
            mockValidateBinanceKey.mockRejectedValueOnce(new Error('key_not_read_only'));

            const res = await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({
                    exchange: 'binance',
                    apiKey: 'test_key',
                    apiSecret: 'test_secret'
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toBe('key_not_read_only');
            const count = await ExchangeConnection.countDocuments({ accountId: userId });
            expect(count).toBe(0);
        });

        it('returns 401 invalid_key if validation throws invalid_key and stores nothing', async () => {
            mockValidateBinanceKey.mockRejectedValueOnce(new Error('invalid_key'));

            const res = await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({
                    exchange: 'binance',
                    apiKey: 'test_key',
                    apiSecret: 'test_secret'
                });

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('invalid_key');
            const count = await ExchangeConnection.countDocuments({ accountId: userId });
            expect(count).toBe(0);
        });
        
        it('returns 502 network_error on generic validation failure and stores nothing', async () => {
            mockValidateBinanceKey.mockRejectedValueOnce(new Error('network_error'));

            const res = await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({
                    exchange: 'binance',
                    apiKey: 'test_key',
                    apiSecret: 'test_secret'
                });

            expect(res.status).toBe(502);
            expect(res.body.error).toBe('network_error');
            const count = await ExchangeConnection.countDocuments({ accountId: userId });
            expect(count).toBe(0);
        });

        it('returns 500 internal_error, not a network error, when the validator fails for another reason (audit F-17), logs only the name, stores nothing', async () => {
            // A code fault (a TypeError) is not the exchange being unreachable: it must not read as "network_error", and its message must not be logged.
            const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
            mockValidateBinanceKey.mockRejectedValueOnce(new TypeError('Cannot read properties of undefined (reading secret-detail)'));

            const res = await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({ exchange: 'binance', apiKey: 'test_key', apiSecret: 'test_secret' });

            expect(res.status).toBe(500);
            expect(res.body.error).toBe('internal_error');
            expect(JSON.stringify(log.mock.calls)).toContain('TypeError');
            expect(JSON.stringify(log.mock.calls)).not.toContain('secret-detail');
            log.mockRestore();
            expect(await ExchangeConnection.countDocuments({ accountId: userId })).toBe(0);
        });

        it('returns 200, stores connection with accountId, asserts plaintext key is NOT in DB', async () => {
            mockValidateBinanceKey.mockResolvedValueOnce(undefined);

            const res = await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({
                    exchange: 'binance',
                    apiKey: 'super_secret_plain_key',
                    apiSecret: 'super_secret_plain_secret'
                });

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);

            const docs = await ExchangeConnection.find({ accountId: userId });
            expect(docs.length).toBe(1);
            
            const rawDoc = JSON.stringify(docs[0].toObject());
            expect(rawDoc).not.toContain('super_secret_plain_key');
            expect(rawDoc).not.toContain('super_secret_plain_secret');
        });
    });

    describe('POST /api/onboarding/sync', () => {
        it('returns 401 if unauthenticated /sync', async () => {
            const res = await request(app).post('/api/onboarding/sync');
            expect(res.status).toBe(401);
        });

        it('returns 400 (not 500) if no trades exist / no connection exists', async () => {
            const res = await request(app)
                .post('/api/onboarding/sync')
                .set('Authorization', `Bearer ${accessToken}`);
            expect(res.status).toBe(400);
            expect(res.body.error).toBe('No exchange connections found');
        });

        it('successfully triggers sync and returns ingestion stats (route wiring verified)', async () => {
            await ExchangeConnection.create({
                accountId: userId,
                exchange: 'binance',
                encryptedApiKey: encryptApiKey('test_key'),
                encryptedApiSecret: encryptApiKey('test_secret')
            });

            const res = await request(app)
                .post('/api/onboarding/sync')
                .set('Authorization', `Bearer ${accessToken}`);

            expect(res.status).toBe(202);
            expect(res.body.syncId).toBeTruthy();
            const status = await waitForSync(app, accessToken);
            expect(status.state).toBe('done');
            expect(status.result.tradesIngested).toBeGreaterThan(0);

            const trades = await Trade.find({ accountId: userId });
            expect(trades.length).toBeGreaterThan(0);
            trades.forEach(t => {
                expect(t.accountId).toBe(userId);
                expect(t.dataSource).toBe('real-user');
            });
        });

        it('does NOT touch demo account data', async () => {
            // Seed a demo trade
            await Trade.create({
                accountId: 'demo-test',
                userId: 'demo-test',
                exchange: 'binance',
                symbol: 'BTCUSDT',
                tradeId: 'demo_t1',
                orderId: 'demo_o1',
                side: 'SELL',
                orderType: 'MARKET',
                isMaker: false,
                executionPrice: 60000,
                quantity: 1,
                notional: 60000,
                fee: 10,
                feeAsset: 'USDT',
                executedAt: new Date(),
                dataSource: 'synthetic-demo'
            });

            mockValidateBinanceKey.mockResolvedValueOnce(undefined);
            await request(app)
                .post('/api/onboarding/connect')
                .set('Authorization', `Bearer ${accessToken}`)
                .send({ exchange: 'binance', apiKey: 'test', apiSecret: 'test' });

            await request(app)
                .post('/api/onboarding/sync')
                .set('Authorization', `Bearer ${accessToken}`);
            await waitForSync(app, accessToken);

            // Ensure demo trade remains untouched
            const demoTrade = await Trade.findOne({ accountId: 'demo-test' });
            expect(demoTrade).not.toBeNull();
            expect(demoTrade?.dataSource).toBe('synthetic-demo');

            // Cleanup the manually seeded demo trade
            await Trade.deleteMany({ accountId: 'demo-test' });
        });
    });
});
