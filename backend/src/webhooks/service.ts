/**
 * Webhook events (order of 2026-12-05, C2): create an endpoint, emit an event, send a test event.
 * An event becomes one delivery per subscribed endpoint plus one `webhook` job each (idempotency key `<eventId>:<endpointId>`), so
 * delivery, retries and crash recovery are the job queue's. Event bodies hold ids, states and counts that deterministic code produced:
 *   sync.completed  { syncId, jobId, state, tradesIngested?, tradesScored?, grade?, fillScore? }   from the sync job's own result
 *   audit.ready     { jobId, runId, symbol, mode }                                                   a full AI review finished (its run id)
 *   webhook.test    { message }                                                                      the Settings button
 */
import crypto from 'crypto';
import mongoose from 'mongoose';
import { WebhookDelivery, WebhookEndpoint, WEBHOOK_EVENTS, type DeliveryEventName, type WebhookEventName } from '../models/Webhook';
import { enqueue } from '../jobs/queue';
import { kickWorker } from '../jobs/kick';
import { encryptSecret, newSecret } from './secrets';
import { WEBHOOK_MAX_ATTEMPTS } from './deliver';

export const MAX_ENDPOINTS_PER_ACCOUNT = 5;

export async function createEndpoint(accountId: string, url: string, events: WebhookEventName[]) {
    const id = new mongoose.Types.ObjectId();
    const secret = newSecret();
    const doc = await WebhookEndpoint.create({
        _id: id, accountId, url, events: [...new Set(events)].filter(e => (WEBHOOK_EVENTS as readonly string[]).includes(e)),
        secret: encryptSecret(secret, accountId, String(id)), createdAt: new Date(),
    });
    return { endpoint: doc.toObject(), secret };
}

async function queueDelivery(accountId: string, endpointId: mongoose.Types.ObjectId, eventId: string, event: DeliveryEventName, data: Record<string, unknown>): Promise<string> {
    const createdAt = new Date();
    const body = JSON.stringify({ id: eventId, event, createdAt: createdAt.toISOString(), data });
    const key = { accountId, endpointId, eventId };
    let d = await WebhookDelivery.findOne(key).lean();
    if (!d) {
        try { d = (await WebhookDelivery.create({ ...key, event, body, state: 'pending', attempts: [], createdAt })).toObject(); }
        catch (e: any) {
            if (e?.code !== 11000) throw e;                 // a concurrent emit of the same event won: use its delivery
            d = await WebhookDelivery.findOne(key).lean();
            if (!d) throw e;
        }
    }
    await enqueue({ accountId, type: 'webhook', idempotencyKey: `${eventId}:${endpointId}`, payload: { deliveryId: String(d._id) }, maxAttempts: WEBHOOK_MAX_ATTEMPTS });
    return String(d._id);
}

/** Queue `event` for every endpoint of the account that subscribed to it. Never throws (an event must not fail the job that raised it). */
export async function emitEvent(accountId: string, event: WebhookEventName, data: Record<string, unknown>, eventId?: string): Promise<number> {
    try {
        const endpoints = await WebhookEndpoint.find({ accountId, events: event }, { _id: 1 }).lean();
        if (!endpoints.length) return 0;
        eventId = eventId ?? `evt_${crypto.randomUUID()}`;     // a caller that can run twice passes a stable id (the job's), so a repeat is the same event
        for (const e of endpoints) await queueDelivery(accountId, e._id, eventId, event, data);
        kickWorker();
        return endpoints.length;
    } catch (e) {
        console.error('[webhooks] could not queue an event:', (e as Error)?.name);
        return 0;
    }
}

/** The Settings button: one `webhook.test` delivery to one endpoint of the account. Null when the endpoint is not the account's. */
export async function sendTestEvent(accountId: string, endpointId: string): Promise<string | null> {
    if (!mongoose.isValidObjectId(endpointId)) return null;
    const e = await WebhookEndpoint.findOne({ _id: endpointId, accountId }, { _id: 1 }).lean();
    if (!e) return null;
    const id = await queueDelivery(accountId, e._id, `evt_${crypto.randomUUID()}`, 'webhook.test', { message: 'This is a test event from FillScore.' });
    kickWorker();
    return id;
}
