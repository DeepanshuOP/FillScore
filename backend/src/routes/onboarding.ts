import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { ExchangeConnection } from '../models/ExchangeConnection';
import { encryptApiKey } from '../utils/encryption';
import { requireAuth } from '../middleware/requireAuth';
import { validateBinanceKey, validateBybitKey, validateOKXKey } from '../services/keyValidation';
import { getSyncStatus } from '../services/SyncJobService';
import { startBackgroundSync } from '../services/syncPipeline';
import { parseOrReject, connectBodySchema, syncBodySchema } from '../validation/schemas';
import { User } from '../models/User';
import mongoose from 'mongoose';

export const onboardingRouter = Router();

/**
 * Writes for an account need the account to still exist: an access token issued before the
 * account was deleted stays valid for up to 15 minutes and must not recreate keys or trades (F-13).
 */
export async function accountExists(req: Request, res: Response, next: () => void) {
    // Express 4 does not catch a rejection from an async middleware, and Node ends the process on one: answer 500 here (audit 2026-12, F-02)
    try {
        const id = req.userId;
        if (!id || !mongoose.isValidObjectId(id) || !(await User.exists({ _id: id }))) {
            res.status(401).json({ error: 'account_not_found' });
            return;
        }
    } catch (err) {
        console.error('[onboarding] account check failed', (err as Error)?.name);
        res.status(500).json({ error: 'internal_error' });
        return;
    }
    next();
}

export const connectLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: { error: 'Too many connection attempts from this IP, please try again after 15 minutes.' },
});

onboardingRouter.post('/connect', requireAuth, accountExists, connectLimiter, async (req: Request, res: Response) => {
    try {
        const body = parseOrReject(connectBodySchema, req.body, res);
        if (!body) return;
        const { apiKey, apiSecret, exchange, apiPassphrase } = body;
        const accountId = req.userId!;

        if (exchange === 'okx' && !apiPassphrase) {
            return res.status(400).json({ error: 'passphrase_required' });
        }

        // Every exchange is checked against the exchange itself: a key is stored only if it is read-only.
        try {
            if (exchange === 'binance') {
                await validateBinanceKey(apiKey, apiSecret);
            } else if (exchange === 'bybit') {
                await validateBybitKey(apiKey, apiSecret);
            } else {
                await validateOKXKey(apiKey, apiSecret, apiPassphrase!);
            }
        } catch (err: any) {
            if (err.message === 'key_not_read_only') {
                return res.status(400).json({ error: 'key_not_read_only', disable: err.disable ?? [], enable: err.enable ?? [] });
            }
            if (err.message === 'invalid_key') {
                return res.status(401).json({ error: 'invalid_key' });
            }
            if (err?.message === 'network_error') return res.status(502).json({ error: 'network_error' });
            // Anything else is a fault in our code, not the exchange being unreachable (audit F-17): say so, and log the name only.
            console.error('[onboarding] key validation failed', (err as Error)?.name);
            return res.status(500).json({ error: 'internal_error' });
        }

        const update: Record<string, unknown> = {
            accountId,
            exchange,
            status: 'ok',
            encryptedApiKey: encryptApiKey(apiKey, { userId: accountId, exchange, field: 'apiKey' }),
            encryptedApiSecret: encryptApiKey(apiSecret, { userId: accountId, exchange, field: 'apiSecret' }),
        };
        const unset: Record<string, ''> = { statusReason: '' };
        if (exchange === 'okx') {
            update.encryptedPassphrase = encryptApiKey(apiPassphrase!, { userId: accountId, exchange, field: 'passphrase' });
        } else {
            unset.encryptedPassphrase = '';
        }

        await ExchangeConnection.findOneAndUpdate(
            { accountId, exchange },
            { $set: update, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        return res.status(200).json({
            success: true,
            exchange,
        });
    } catch (error) {
        console.error('Error connecting API keys in onboarding:', (error as Error)?.name);   // never the error object: the request holds the key and secret
        return res.status(500).json({ error: 'Internal server error while processing API keys' });
    }
});

// F-13: disconnect an exchange. Deletes the stored (encrypted) key; already-ingested trades stay
// until the user deletes their account.
onboardingRouter.delete('/connections/:exchange', requireAuth, async (req: Request, res: Response) => {
    try {
        const exchange = req.params.exchange;
        if (!['binance', 'bybit', 'okx'].includes(exchange)) {
            return res.status(400).json({ error: 'invalid_request' });
        }
        const result = await ExchangeConnection.deleteOne({ accountId: req.userId!, exchange: exchange as 'binance' | 'bybit' | 'okx' });   // checked against the three names above
        if (result.deletedCount === 0) {
            return res.status(404).json({ error: 'not_connected' });
        }
        return res.status(200).json({ success: true, exchange });
    } catch (error) {
        console.error('Error disconnecting exchange:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

onboardingRouter.post('/sync', requireAuth, accountExists, async (req: Request, res: Response) => {
    try {
        const accountId = req.userId!;
        const body = parseOrReject(syncBodySchema, req.body ?? {}, res);
        if (!body) return;

        if ((await ExchangeConnection.countDocuments({ accountId })) === 0) {
            return res.status(400).json({ error: 'No exchange connections found' });
        }

        // The user's choice is kept on their connections; a later sync without a body reuses it.
        const set: Record<string, unknown> = {};
        if (body.lookbackDays !== undefined) set.lookbackDays = body.lookbackDays;
        if (Object.keys(set).length) await ExchangeConnection.updateMany({ accountId }, { $set: set });
        if (body.extraSymbols !== undefined) await ExchangeConnection.updateMany({ accountId, exchange: 'binance' }, { $set: { extraSymbols: body.extraSymbols } });

        const lookbackDays = (await getSyncStatus(accountId)).lookbackDays;
        // The same lock and steps as the scheduled re-sync (services/syncPipeline.ts).
        // Queued as a job (jobs/queue.ts). An Idempotency-Key header makes a repeated POST return the first job instead of a second sync.
        const key = req.header('Idempotency-Key');
        if (key !== undefined && !/^[A-Za-z0-9_.:-]{8,128}$/.test(key)) return res.status(400).json({ error: 'invalid_idempotency_key' });
        const started = await startBackgroundSync(accountId, lookbackDays, key ? { idempotencyKey: key } : {});
        if (!started) return res.status(409).json({ error: 'sync_in_progress', status: await getSyncStatus(accountId) });
        return res.status(202).json({ syncId: started.syncId, jobId: started.jobId, ...(started.replay ? { replay: true } : {}) });
    } catch (error: any) {
        console.error('Error starting sync in onboarding:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error while syncing' });
    }
});

onboardingRouter.get('/sync/status', requireAuth, async (req: Request, res: Response) => {
    try {
        return res.status(200).json(await getSyncStatus(req.userId!));
    } catch (error) {
        console.error('Error reading sync status:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});
