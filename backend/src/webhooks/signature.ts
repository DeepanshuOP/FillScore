/**
 * Webhook signatures (order of 2026-12-05, C2). Header `FillScore-Signature: t=<unix seconds>,v1=<hex>` where
 * v1 = HMAC-SHA256(secret, "<t>.<raw body>"). The timestamp is inside the signed text, so a captured request cannot be replayed with a new
 * timestamp, and a receiver rejects one older (or newer) than 5 minutes. Several `v1` values are allowed (a secret that was just rotated).
 * The receiver recipe is in frontend/app/docs/webhooks/examples (Node and Python), checked against the same constants as the tests.
 */
import crypto from 'crypto';

export const SIGNATURE_TOLERANCE_S = 300;

export const hmacHex = (secret: string, message: string): string => crypto.createHmac('sha256', secret).update(message, 'utf8').digest('hex');

export const signBody = (secret: string, body: string, t: number = Math.floor(Date.now() / 1000)): string => `t=${t},v1=${hmacHex(secret, `${t}.${body}`)}`;

export type Verification = { ok: true } | { ok: false; reason: 'malformed_header' | 'timestamp_outside_tolerance' | 'signature_mismatch' };

export function verifySignature(secret: string, header: string, body: string, nowS: number = Math.floor(Date.now() / 1000)): Verification {
    let t: number | null = null;
    const sigs: string[] = [];
    for (const part of String(header ?? '').split(',')) {
        const i = part.indexOf('=');
        if (i < 1) continue;
        const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
        if (k === 't' && /^\d{1,12}$/.test(v) && t === null) t = Number(v);
        else if (k === 'v1' && /^[0-9a-f]{64}$/.test(v)) sigs.push(v);
    }
    if (t === null || sigs.length === 0) return { ok: false, reason: 'malformed_header' };
    if (Math.abs(nowS - t) > SIGNATURE_TOLERANCE_S) return { ok: false, reason: 'timestamp_outside_tolerance' };
    const expected = Buffer.from(hmacHex(secret, `${t}.${body}`), 'hex');
    // compare every candidate (no early exit), in constant time
    let match = false;
    for (const s of sigs) if (crypto.timingSafeEqual(expected, Buffer.from(s, 'hex'))) match = true;
    return match ? { ok: true } : { ok: false, reason: 'signature_mismatch' };
}
