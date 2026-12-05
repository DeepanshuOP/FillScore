/**
 * Webhook delivery (order of 2026-12-05, C2): the transport, and the `webhook` job handler.
 * Delivery is at least once (the queue retries after 30 s, 60 s, 120 s, 240 s; 5 attempts), so a receiver can see one event twice: each
 * request carries `FillScore-Delivery` (the delivery id) and the body has an `id` (the event id) to deduplicate on.
 * The request: POST, JSON body, `FillScore-Signature` (signature.ts), 5 s timeout, no redirect followed (a 3xx is a failed attempt), the
 * response body is read to the end and thrown away (never stored). The connection goes through `guardedLookup` (urlGuard.ts).
 */
import https from 'https';
import { WebhookDelivery, WebhookEndpoint } from '../models/Webhook';
import { decryptApiKey } from '../utils/encryption';
import { signBody } from './signature';
import { checkWebhookUrl, guardedLookup, defaultResolver, type Resolver } from './urlGuard';
import { NonRetryable, type JobContext } from '../jobs/worker';
import { secretContext } from './secrets';

export const DELIVERY_TIMEOUT_MS = 5_000;
export const WEBHOOK_MAX_ATTEMPTS = 5;

export interface TransportRequest { url: string; headers: Record<string, string>; body: string; timeoutMs: number }
export type Transport = (req: TransportRequest) => Promise<{ status: number }>;

/** Short, fixed error codes only: an error message can carry a URL or a certificate detail. */
function errorCode(e: any): string {
    if (e?.message === 'blocked_address') return 'blocked_address';
    if (e?.message === 'timeout') return 'timeout';
    if (e?.message === 'response_too_large') return 'response_too_large';
    if (typeof e?.code === 'string' && /^(CERT_|DEPTH_|ERR_TLS|UNABLE_TO|SELF_SIGNED|HOSTNAME_MISMATCH|ERR_SSL)/.test(e.code)) return 'tls_error';
    if (e?.code === 'ENOTFOUND' || e?.code === 'EAI_AGAIN') return 'dns_error';
    return 'connection_error';
}

/** The receiver's answer is read only up to this many bytes; a longer one ends the attempt (nothing of it is kept). */
export const MAX_RESPONSE_BYTES = 64 * 1024;

/**
 * `timeoutMs` bounds the WHOLE exchange (connect, request and answer), not only idle time: a receiver that sends a byte every few seconds
 * cannot hold the worker (phase C reviewer, 2026-12-05). `tls.ca` is for tests (a local server with its own certificate).
 */
export function httpsTransport(resolver: Resolver = defaultResolver, tls: { ca?: string } = {}): Transport {
    return ({ url, headers, body, timeoutMs }) => new Promise((resolve, reject) => {
        let settled = false;
        const settle = (f: () => void) => { if (!settled) { settled = true; clearTimeout(deadline); f(); } };
        const req = https.request(url, {
            method: 'POST', headers: { ...headers, 'Content-Length': String(Buffer.byteLength(body)) },
            lookup: guardedLookup(resolver) as never, timeout: timeoutMs, agent: false, ...(tls.ca ? { ca: tls.ca } : {}),
        }, res => {
            let read = 0;
            res.on('data', (chunk: Buffer) => {                     // the receiver's answer is counted and dropped
                read += chunk.length;
                if (read > MAX_RESPONSE_BYTES) req.destroy(new Error('response_too_large'));
            });
            res.on('end', () => settle(() => resolve({ status: res.statusCode ?? 0 })));
            res.on('error', e => settle(() => reject(e)));
        });
        const deadline = setTimeout(() => req.destroy(new Error('timeout')), timeoutMs);
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', e => settle(() => reject(e)));
        req.end(body);
    });
}

let transportOverride: Transport | null = null;
/** Tests only: replace the transport (null restores the real one). */
export const setWebhookTransport = (t: Transport | null): void => { transportOverride = t; };
let resolverOverride: Resolver | null = null;
/** Tests only: replace the DNS resolver used by URL checks and by the real transport (null restores the real one). */
export const setWebhookResolver = (r: Resolver | null): void => { resolverOverride = r; };
export const currentResolver = (): Resolver => resolverOverride ?? defaultResolver;
const currentTransport = (): Transport => transportOverride ?? httpsTransport(currentResolver());

export async function webhookHandler(ctx: JobContext): Promise<unknown> {
    const { deliveryId } = ctx.job.payload as { deliveryId: string };
    const delivery = await WebhookDelivery.findOne({ _id: deliveryId, accountId: ctx.job.accountId });
    if (!delivery) throw new NonRetryable('delivery_not_found');
    if (delivery.state === 'delivered') return { skipped: 'already_delivered' };     // a repeated run after a crash that came after the answer
    const endpoint = await WebhookEndpoint.findOne({ _id: delivery.endpointId, accountId: ctx.job.accountId }).lean();
    const lastAttempt = ctx.job.attempts >= ctx.job.maxAttempts;
    const record = async (status: number | null, ms: number, error: string | null, state?: 'delivered' | 'failed') => {
        await WebhookDelivery.updateOne({ _id: delivery._id }, { $push: { attempts: { at: new Date(), status, ms, error } }, ...(state ? { $set: { state } } : {}) });
    };
    if (!endpoint) { await record(null, 0, 'endpoint_deleted', 'failed'); throw new NonRetryable('endpoint_deleted'); }

    // the URL is checked again at every attempt (its DNS may have changed); a refused address is never retried
    const check = await checkWebhookUrl(endpoint.url, currentResolver());
    if (!check.ok) {
        const permanent = check.reason !== 'unresolvable_host';
        await record(null, 0, `url_${check.reason}`, permanent || lastAttempt ? 'failed' : undefined);
        if (permanent) throw new NonRetryable(`url_${check.reason}`);
        throw new Error('url_unresolvable_host');
    }
    const secret = decryptApiKey(endpoint.secret, secretContext(endpoint.accountId, String(endpoint._id)));
    const started = Date.now();
    try {
        const { status } = await currentTransport()({
            url: check.url, timeoutMs: DELIVERY_TIMEOUT_MS, body: delivery.body,
            headers: {
                'Content-Type': 'application/json', 'User-Agent': 'FillScore-Webhooks/1', 'FillScore-Event': delivery.event,
                'FillScore-Delivery': String(delivery._id), 'FillScore-Signature': signBody(secret, delivery.body),
            },
        });
        const ms = Date.now() - started;
        if (status >= 200 && status < 300) { await record(status, ms, null, 'delivered'); return { status }; }
        await record(status, ms, null, lastAttempt ? 'failed' : undefined);
        throw new Error(`webhook_http_${status}`);
    } catch (e: any) {
        if (typeof e?.message === 'string' && e.message.startsWith('webhook_http_')) throw e;       // already recorded above
        await record(null, Date.now() - started, errorCode(e), lastAttempt ? 'failed' : undefined);
        throw new Error('webhook_transport_error');
    }
}
