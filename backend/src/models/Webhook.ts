import mongoose, { Schema, Types } from 'mongoose';
import type { EncryptedPayload } from '../utils/encryption';

/**
 * Webhooks (order of 2026-12-05, C2). Writers: backend/src/webhooks/* and routes/webhooks.ts.
 *  - WebhookEndpoint: one URL of one account. The signing secret is stored AES-256-GCM encrypted (bound to the account and endpoint) because the
 *    server needs it to sign every delivery; it is shown once at creation and never returned again.
 *  - WebhookDelivery: one event for one endpoint, with the exact body that is sent (ids and counts only; no keys, no trade rows) and a log of
 *    attempts: time, HTTP status, duration, error code. The response body of the receiver is never stored.
 */
export const WEBHOOK_EVENTS = ['sync.completed', 'audit.ready'] as const;
export type WebhookEventName = (typeof WEBHOOK_EVENTS)[number];
export type DeliveryEventName = WebhookEventName | 'webhook.test';

export interface WebhookEndpointDoc {
    _id: Types.ObjectId;
    accountId: string;
    url: string;
    events: WebhookEventName[];
    secret: EncryptedPayload;
    createdAt: Date;
}
export interface DeliveryAttempt { at: Date; status: number | null; ms: number; error: string | null }
export interface WebhookDeliveryDoc {
    _id: Types.ObjectId;
    accountId: string;
    endpointId: Types.ObjectId;
    eventId: string;
    event: DeliveryEventName;
    body: string;
    state: 'pending' | 'delivered' | 'failed';
    attempts: DeliveryAttempt[];
    createdAt: Date;
}

const EndpointSchema = new Schema<WebhookEndpointDoc>({
    accountId: { type: String, required: true, index: true },
    url: { type: String, required: true },
    events: { type: [String], enum: WEBHOOK_EVENTS, required: true },
    secret: { type: new Schema({ iv: String, encrypted: String, authTag: String, v: Number }, { _id: false }), required: true },
    createdAt: { type: Date, required: true },
}, { collection: 'webhook_endpoints' });

const DeliverySchema = new Schema<WebhookDeliveryDoc>({
    accountId: { type: String, required: true },
    endpointId: { type: Schema.Types.ObjectId, required: true },
    eventId: { type: String, required: true },
    event: { type: String, enum: [...WEBHOOK_EVENTS, 'webhook.test'], required: true },
    body: { type: String, required: true },
    state: { type: String, enum: ['pending', 'delivered', 'failed'], required: true, default: 'pending' },
    attempts: { type: [new Schema({ at: Date, status: Number, ms: Number, error: String }, { _id: false })], default: [] },
    createdAt: { type: Date, required: true },
}, { collection: 'webhook_deliveries' });
DeliverySchema.index({ accountId: 1, createdAt: -1 });
DeliverySchema.index({ endpointId: 1, createdAt: -1 });
DeliverySchema.index({ endpointId: 1, eventId: 1 }, { unique: true });      // one delivery per event and endpoint (an event raised twice is one event)
/** F2 (order of 2026-12-07): a delivery record is kept 30 days after it was created, then MongoDB's TTL monitor deletes it. */
export const DELIVERY_RETENTION_S = 30 * 86_400;
DeliverySchema.index({ createdAt: 1 }, { expireAfterSeconds: DELIVERY_RETENTION_S });

export const WebhookEndpoint = mongoose.model<WebhookEndpointDoc>('WebhookEndpoint', EndpointSchema);
export const WebhookDelivery = mongoose.model<WebhookDeliveryDoc>('WebhookDelivery', DeliverySchema);
