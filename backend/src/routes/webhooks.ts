/**
 * Webhook endpoints of the signed-in account (order of 2026-12-05, C2): list, add (the signing secret is returned once), remove, send a test
 * event, read the delivery log. Login token only (an API key has no webhook scope). Another account's endpoint reads as 404.
 */
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/requireAuth';
import { accountExists } from './onboarding';
import { parseOrReject } from '../validation/schemas';
import { WebhookDelivery, WebhookEndpoint, WEBHOOK_EVENTS } from '../models/Webhook';
import { checkWebhookUrl, MAX_URL_LENGTH } from '../webhooks/urlGuard';
import { currentResolver } from '../webhooks/deliver';
import { createEndpoint, sendTestEvent, MAX_ENDPOINTS_PER_ACCOUNT } from '../webhooks/service';

export const webhooksRouter = Router();
export const MAX_PENDING_TESTS = 5;
export const MAX_TESTS_PER_WINDOW = 20;      // per endpoint in ten minutes, any state
export const DELIVERY_LOG_LIMIT = 100;

const createSchema = z.object({
    url: z.string().min(1).max(MAX_URL_LENGTH),
    events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).max(WEBHOOK_EVENTS.length),
}).strict();

const viewEndpoint = (e: { _id: unknown; url: string; events: string[]; createdAt: Date }) => ({ id: String(e._id), url: e.url, events: e.events, createdAt: e.createdAt });

webhooksRouter.get('/', requireAuth, accountExists, async (req: Request, res: Response) => {
    try {
        const rows = await WebhookEndpoint.find({ accountId: req.userId! }).sort({ createdAt: 1 }).lean();
        return res.status(200).json({ endpoints: rows.map(viewEndpoint), events: WEBHOOK_EVENTS, limit: MAX_ENDPOINTS_PER_ACCOUNT });
    } catch (error) {
        console.error('Error listing webhooks:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

webhooksRouter.post('/', requireAuth, accountExists, async (req: Request, res: Response) => {
    try {
        const accountId = req.userId!;
        const body = parseOrReject(createSchema, req.body ?? {}, res);
        if (!body) return;
        if ((await WebhookEndpoint.countDocuments({ accountId })) >= MAX_ENDPOINTS_PER_ACCOUNT) return res.status(409).json({ error: 'too_many_endpoints', limit: MAX_ENDPOINTS_PER_ACCOUNT });
        const check = await checkWebhookUrl(body.url, currentResolver());
        if (!check.ok) return res.status(400).json({ error: 'url_not_allowed', reason: check.reason });
        const { endpoint, secret } = await createEndpoint(accountId, check.url, body.events);
        return res.status(201).json({ ...viewEndpoint(endpoint), secret });       // the only time the secret is returned
    } catch (error) {
        console.error('Error creating webhook:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

// before '/:id' so "deliveries" is not read as an id
webhooksRouter.get('/deliveries', requireAuth, accountExists, async (req: Request, res: Response) => {
    try {
        const rows = await WebhookDelivery.find({ accountId: req.userId! }, { body: 0 }).sort({ createdAt: -1 }).limit(DELIVERY_LOG_LIMIT).lean();
        return res.status(200).json({
            deliveries: rows.map(d => ({
                id: String(d._id), endpointId: String(d.endpointId), event: d.event, state: d.state, createdAt: d.createdAt,
                attempts: d.attempts.map(a => ({ at: a.at, status: a.status, ms: a.ms, error: a.error })),
            })),
        });
    } catch (error) {
        console.error('Error reading webhook deliveries:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

webhooksRouter.delete('/:id', requireAuth, accountExists, async (req: Request, res: Response) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'webhook_not_found' });
        const r = await WebhookEndpoint.deleteOne({ _id: req.params.id, accountId: req.userId! });
        if (r.deletedCount === 0) return res.status(404).json({ error: 'webhook_not_found' });
        // queued deliveries for it end as `endpoint_deleted`; the log of what was sent stays until the account is erased
        return res.status(200).json({ success: true });
    } catch (error) {
        console.error('Error deleting webhook:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

webhooksRouter.post('/:id/test', requireAuth, accountExists, async (req: Request, res: Response) => {
    try {
        const accountId = req.userId!;
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'webhook_not_found' });
        // pending only counts for an hour: the whole retry schedule is about eight minutes, so an older pending one is stuck, not in flight
        const pending = await WebhookDelivery.countDocuments({ accountId, endpointId: req.params.id, event: 'webhook.test', state: 'pending', createdAt: { $gte: new Date(Date.now() - 3_600_000) } });
        if (pending >= MAX_PENDING_TESTS) return res.status(429).json({ error: 'too_many_pending_tests' });
        const recent = await WebhookDelivery.countDocuments({ accountId, endpointId: req.params.id, event: 'webhook.test', createdAt: { $gte: new Date(Date.now() - 10 * 60_000) } });
        if (recent >= MAX_TESTS_PER_WINDOW) return res.status(429).json({ error: 'too_many_tests' });
        const deliveryId = await sendTestEvent(accountId, req.params.id);
        if (!deliveryId) return res.status(404).json({ error: 'webhook_not_found' });
        return res.status(202).json({ deliveryId });
    } catch (error) {
        console.error('Error sending webhook test:', (error as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});
