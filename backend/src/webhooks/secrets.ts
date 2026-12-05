import crypto from 'crypto';
import { encryptApiKey, type EncryptedPayload, type KeyContext } from '../utils/encryption';

/** The AES-GCM context of an endpoint's signing secret: a stored blob copied to another account or endpoint cannot be decrypted. */
export const secretContext = (accountId: string, endpointId: string): KeyContext => ({ userId: accountId, exchange: `webhook:${endpointId}`, field: 'apiSecret' });

/** A new signing secret: 24 random bytes. Shown once. */
export const newSecret = (): string => `whsec_${crypto.randomBytes(24).toString('hex')}`;

export const encryptSecret = (secret: string, accountId: string, endpointId: string): EncryptedPayload => {
    const ctx = secretContext(accountId, endpointId);      // always bound to the owner: encryptionEnvelope.test.ts refuses a production call without one
    return encryptApiKey(secret, ctx);
};
