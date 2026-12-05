import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/requireAuth';
import { User } from '../models/User';
import { Trade } from '../models/Trade';
import { Audit } from '../models/Audit';
import { AuditHistory } from '../models/AuditHistory';
import { ExchangeConnection } from '../models/ExchangeConnection';
import { SyncJob } from '../models/SyncJob';
import { Job } from '../models/Job';
import { WebhookDelivery, WebhookEndpoint } from '../models/Webhook';
import { RefreshToken } from '../models/RefreshToken';
import { PasswordResetToken } from '../models/PasswordResetToken';
import { EmailVerificationToken } from '../models/EmailVerificationToken';
import { OAuthCode } from '../models/OAuthCode';
import { ApiKey } from '../models/ApiKey';
import { Order } from '../models/Order';
import { OrderMeasurement } from '../models/OrderMeasurement';
import { deleteAccountAggregates } from '../services/orderAggregates/store';
import { FeeSnapshot } from '../models/FeeSnapshot';
import { ScoreV2 } from '../models/ScoreV2';
import { ExceptionReview } from '../models/ExceptionReview';
import { SavedView } from '../models/SavedView';
import { UsageCounter } from '../models/UsageCounter';
import { mlServiceSecret, requestMlDataDeletion } from '../services/measureTrigger';
import { isReauthenticated, RECENT_LOGIN_S as RECENT_LOGIN_SECONDS } from '../services/reauth';
import { clearRefreshCookie } from './auth';
import { onboardingState } from '../services/onboardingState';
import { usageSummary } from '../services/usage';

/**
 * F-13 account rights: a copy of the user's data, and account deletion.
 *
 * What deletion does NOT reach: the ml-service stores Agent Council runs in its own
 * `council_runs` (and agent traces in `council_traces`) keyed by `account_id`. The backend never
 * writes there and this route does not delete them; they hold council verdicts, packet hashes and
 * agent outputs, not keys or trades.
 * Removing them needs an ml-service endpoint (open item, see the phase 1a report).
 */
export const accountRouter = Router();

/** A login this recent counts as re-authentication for password-less (OAuth) accounts. */
export const RECENT_LOGIN_S = RECENT_LOGIN_SECONDS;

const accountLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: { error: 'Too many requests, please try again later.' },
});

const stateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    message: { error: 'Too many requests, please try again later.' },
});

/** The account's real state for each onboarding step (connect a key, first sync, first measured order, first signed report, an optional export check). */
accountRouter.get('/onboarding', stateLimiter, requireAuth, async (req: Request, res: Response) => {
    try {
        return res.status(200).json(await onboardingState(req.userId!));
    } catch (error) {
        console.error('GET /account/onboarding error:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

/**
 * What the Status page says about the signed-in account: each connection's last successful sync and the time of the last measured order.
 * Times only: no key material, no reason text. The venues' own state is read from `GET /api/preflight/exchanges`.
 */
accountRouter.get('/status', stateLimiter, requireAuth, async (req: Request, res: Response) => {
    try {
        const accountId = req.userId!;
        const [conns, last] = await Promise.all([
            ExchangeConnection.find({ accountId }, { exchange: 1, status: 1, lastSyncAt: 1, lastSyncPartial: 1 }).sort({ exchange: 1 }).lean(),
            OrderMeasurement.findOne({ accountId, shortfall: { $ne: null }, unmeasuredReason: null }, { measuredAt: 1 }).sort({ measuredAt: -1 }).lean(),
        ]);
        return res.status(200).json({
            connections: conns.map(c => ({ exchange: c.exchange, status: c.status ?? 'ok', lastSyncAt: c.lastSyncAt ? c.lastSyncAt.toISOString() : null, lastSyncPartial: !!c.lastSyncPartial })),
            lastMeasurementAt: last?.measuredAt ? last.measuredAt.toISOString() : null,
        });
    } catch (error) {
        console.error('GET /account/status error:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

/** The server's counts of the account's own use: syncs, signed reports, API key calls and checked exports, today and this month (UTC). */
accountRouter.get('/usage', stateLimiter, requireAuth, async (req: Request, res: Response) => {
    try {
        const now = new Date();
        const u = await usageSummary(req.userId!, now);
        const pick = (c: { today: number; month: number }) => ({ today: c.today, month: c.month });
        return res.status(200).json({
            asOf: now.toISOString(), month: now.toISOString().slice(0, 7),
            syncs: pick(u.sync), signedReports: pick(u.signedReport), apiKeyCalls: pick(u.apiKeyCall), exportChecks: pick(u.exportCheck),
        });
    } catch (error) {
        console.error('GET /account/usage error:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

accountRouter.get('/export', accountLimiter, requireAuth, async (req: Request, res: Response) => {
    try {
        const id = req.userId!;
        if (!mongoose.isValidObjectId(id)) return res.status(404).json({ error: 'not_found' });
        const user = await User.findById(id, { email: 1, emailVerified: 1, createdAt: 1, authProviders: 1 }).lean();
        if (!user) return res.status(404).json({ error: 'not_found' });

        const [trades, audits, history, connections, apiKeys, orders, orderMeasurements, feeSnapshots, scoresV2, exceptionReviews] = await Promise.all([
            Trade.find({ accountId: id }, { __v: 0 }).sort({ executedAt: 1 }).lean(),
            Audit.find({ accountId: id }, { __v: 0 }).lean(),
            AuditHistory.find({ accountId: id }, { __v: 0 }).sort({ snapshotAt: 1 }).lean(),
            // Only which exchanges are connected — the encrypted key material never leaves the server.
            ExchangeConnection.find({ accountId: id }, { exchange: 1, createdAt: 1 }).lean(),
            // Personal API keys: name, prefix and dates only. The key is not stored and its hash does not leave the server.
            ApiKey.find({ userId: id }, { name: 1, prefix: 1, scope: 1, scopes: 1, requestLog: 1, createdAt: 1, expiresAt: 1, revokedAt: 1, lastUsedAt: 1 }).lean(),
            // The measured data (security review, M9: these were missing from the export and from the deletion)
            Order.find({ accountId: id }, { __v: 0 }).sort({ createdAt: 1 }).lean(),
            OrderMeasurement.find({ accountId: id }, { __v: 0 }).sort({ symbol: 1, orderId: 1 }).lean(),
            FeeSnapshot.find({ accountId: id }, { __v: 0 }).lean(),
            ScoreV2.find({ accountId: id }, { __v: 0 }).sort({ computedAt: 1 }).lean(),
            ExceptionReview.find({ accountId: id }, { __v: 0 }).lean(),
        ]);
        const savedViews = (await SavedView.find({ accountId: id }, { page: 1, name: 1, params: 1, createdAt: 1 }).sort({ createdAt: 1, _id: 1 }).lean());   // ties on the time keep the order they were stored in
        const usageCounts = (await UsageCounter.find({ accountId: id }, { kind: 1, day: 1, count: 1, _id: 0 }).sort({ day: 1, kind: 1 }).lean());
        // C2 (2026-12-05): webhook endpoints (the URL and events; never the signing secret) and the delivery log (no body, no receiver answer)
        const webhooks = (await WebhookEndpoint.find({ accountId: id }, { url: 1, events: 1, createdAt: 1, _id: 0 }).sort({ createdAt: 1 }).lean());
        const webhookDeliveries = (await WebhookDelivery.find({ accountId: id }, { event: 1, state: 1, attempts: 1, createdAt: 1, _id: 0 }).sort({ createdAt: 1 }).lean());

        const body = {
            exportedAt: new Date().toISOString(),
            account: {
                email: user.email,
                emailVerified: user.emailVerified,
                createdAt: user.createdAt,
                signInProviders: (user.authProviders || []).map(p => p.provider),
            },
            connections: connections.map((c: any) => ({ exchange: c.exchange, connectedAt: c.createdAt })),
            apiKeys: apiKeys.map((k: any) => ({ name: k.name, prefix: k.prefix, scope: k.scope, scopes: k.scopes ?? [], requestLog: (k.requestLog ?? []).map((r: any) => ({ at: r.at, route: r.route, status: r.status, latencyMs: r.latencyMs })), createdAt: k.createdAt, expiresAt: k.expiresAt, revokedAt: k.revokedAt ?? null, lastUsedAt: k.lastUsedAt ?? null })),
            trades,
            audits,
            history,
            orders,
            orderMeasurements,
            feeSnapshots,
            scoresV2,
            exceptionReviews,
            savedViews,
            usageCounts,
            webhooks,
            webhookDeliveries,
            notes: trades.filter(t => t.note).map(t => ({ tradeId: t.tradeId, note: t.note })),
        };

        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="fillscore-account-export-${new Date().toISOString().split('T')[0]}.json"`);
        return res.status(200).send(JSON.stringify(body, null, 2));
    } catch (error) {
        console.error('Error exporting account:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

accountRouter.delete('/', accountLimiter, requireAuth, async (req: Request, res: Response) => {
    try {
        const id = req.userId!;
        if (!mongoose.isValidObjectId(id)) return res.status(404).json({ error: 'not_found' });
        const user = await User.findById(id);
        if (!user) return res.status(404).json({ error: 'not_found' });

        // Re-authentication: the password for password accounts; a recent login for OAuth-only ones.
        if (!(await isReauthenticated(user, req.body?.password, req.authTime))) {
            return res.status(401).json({ error: 'reauth_required' });
        }

        const oid = new mongoose.Types.ObjectId(id);
        const results = await Promise.all([
            Trade.deleteMany({ $or: [{ accountId: id }, { userId: id }] }),
            Audit.deleteMany({ $or: [{ accountId: id }, { userId: id }] }),
            AuditHistory.deleteMany({ accountId: id }),
            ExchangeConnection.deleteMany({ $or: [{ accountId: id }, { userId: id }] }),
            RefreshToken.deleteMany({ userId: oid }),
            PasswordResetToken.deleteMany({ userId: oid }),
            EmailVerificationToken.deleteMany({ userId: oid }),
            OAuthCode.deleteMany({ userId: id }),
            ApiKey.deleteMany({ userId: id }),
            Order.deleteMany({ accountId: id }),
            OrderMeasurement.deleteMany({ accountId: id }),
            FeeSnapshot.deleteMany({ accountId: id }),
            ScoreV2.deleteMany({ accountId: id }),
            ExceptionReview.deleteMany({ accountId: id }),
        ]);
        await SyncJob.deleteMany({ accountId: id });
        await SavedView.deleteMany({ accountId: id });      // server features 2: the account's saved views and usage counts go with it
        await UsageCounter.deleteMany({ accountId: id });
        await deleteAccountAggregates(id);                   // phase A (2026-12-05): derived order aggregates, their meta and marks
        await Job.deleteMany({ accountId: id });             // phase C (2026-12-05): queued and finished jobs (review results hold a run id only)
        await WebhookEndpoint.deleteMany({ accountId: id });  // C2: endpoints (with their encrypted secrets) and the delivery log
        await WebhookDelivery.deleteMany({ accountId: id });
        await User.deleteOne({ _id: oid });

        const [trades, audits, history, connections, refreshTokens, resetTokens, verifyTokens, oauthCodes, apiKeys, orders, orderMeasurements, feeSnapshots, scoresV2, exceptionReviews] = results.map(r => r.deletedCount);
        clearRefreshCookie(res);
        // The ml-service keeps Council runs and traces keyed by the account id: ask it to delete them too (best effort; the answer says whether it did).
        const mlService = await requestMlDataDeletion(id, { baseUrl: process.env.ML_SERVICE_URL, secret: mlServiceSecret() });
        return res.status(200).json({
            deleted: true,
            removed: { trades, audits, history, connections, refreshTokens, resetTokens, verifyTokens, oauthCodes, apiKeys, orders, orderMeasurements, feeSnapshots, scoresV2, exceptionReviews, user: 1 },
            mlService,
        });
    } catch (error) {
        console.error('Error deleting account:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});
