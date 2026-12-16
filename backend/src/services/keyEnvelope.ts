import { ExchangeConnection, ExchangeConnectionDocument } from '../models/ExchangeConnection';
import { decryptApiKeyReporting, encryptApiKey, isLegacyPayload, type EncryptedPayload, type KeyField } from '../utils/encryption';

type Fields = Pick<ExchangeConnectionDocument, 'accountId' | 'exchange' | 'encryptedApiKey' | 'encryptedApiSecret' | 'encryptedPassphrase'>;

export interface ConnectionSecrets {
    apiKey: string;
    apiSecret: string;
    passphrase?: string;
    /** True when at least one blob was legacy and the three were stored again as version 2. */
    upgraded: boolean;
}

const FIELDS: Array<[KeyField, 'encryptedApiKey' | 'encryptedApiSecret' | 'encryptedPassphrase']> = [
    ['apiKey', 'encryptedApiKey'], ['apiSecret', 'encryptedApiSecret'], ['passphrase', 'encryptedPassphrase'],
];

const plain = (p: EncryptedPayload): EncryptedPayload => ({ iv: p.iv, encrypted: p.encrypted, authTag: p.authTag, ...(p.v !== undefined ? { v: p.v } : {}) });

/**
 * Decrypts every stored credential of a connection, each bound to (accountId, exchange, field).
 * Returns the plaintext and, when any blob is legacy, the version 2 replacements for all present fields (never a partial set).
 * Throws "Failed to decrypt ..." if any blob fails: a moved or tampered blob is never used.
 */
export function openConnection(conn: Fields): { secrets: Omit<ConnectionSecrets, 'upgraded'>; replacement: Record<string, EncryptedPayload> | null } {
    const out: Record<string, string> = {};
    let anyLegacy = false;
    for (const [field, prop] of FIELDS) {
        const blob = conn[prop];
        if (!blob) continue;
        const r = decryptApiKeyReporting(plain(blob), { userId: conn.accountId, exchange: conn.exchange, field });
        out[field] = r.value;
        // A blob read with ENCRYPTION_KEY_PREVIOUS is stored again under the current key, like a legacy blob (key rotation).
        if (isLegacyPayload(blob) || r.usedPreviousKey) anyLegacy = true;
    }
    let replacement: Record<string, EncryptedPayload> | null = null;
    if (anyLegacy) {
        replacement = {};
        for (const [field, prop] of FIELDS) {
            if (out[field] !== undefined) replacement[prop] = encryptApiKey(out[field], { userId: conn.accountId, exchange: conn.exchange, field });
        }
    }
    return { secrets: { apiKey: out.apiKey, apiSecret: out.apiSecret, ...(out.passphrase !== undefined ? { passphrase: out.passphrase } : {}) }, replacement };
}

/** Matches the connection only while it still holds the blobs that were read (each encryption draws a new IV). */
export function unchangedFilter(conn: ExchangeConnectionDocument): Record<string, unknown> {
    const filter: Record<string, unknown> = { _id: conn._id };
    for (const [, prop] of FIELDS) filter[`${prop}.iv`] = conn[prop] ? conn[prop]!.iv : { $exists: false };
    return filter;
}

/**
 * Decrypts a connection's credentials for use, and stores legacy blobs again as version 2 (a failed write is logged by class and does not
 * stop the sync). The write is compare-and-set: a sync holds its documents for minutes, and a key the user replaced meanwhile must not be
 * overwritten with the old one. If the stored credentials changed, they are read again; if the connection is gone, this throws.
 */
export async function readConnectionSecrets(conn: ExchangeConnectionDocument, attempts = 3): Promise<ConnectionSecrets> {
    const { secrets, replacement } = openConnection(conn);
    if (!replacement) return { ...secrets, upgraded: false };
    let matched: number;
    try {
        matched = (await ExchangeConnection.updateOne(unchangedFilter(conn), { $set: replacement })).matchedCount;
    } catch (e) {
        console.error('Key envelope upgrade not stored:', (e as Error)?.name);
        return { ...secrets, upgraded: false };
    }
    if (matched > 0) return { ...secrets, upgraded: true };
    const current = await ExchangeConnection.findById(conn._id);
    if (!current || attempts <= 1) throw new Error('connection_removed');
    return readConnectionSecrets(current, attempts - 1);
}
