import { describe, it, expect, afterEach } from 'vitest';
import crypto from 'crypto';
import { encryptApiKey, decryptApiKey, decryptApiKeyReporting, encryptWithKey, type KeyContext } from '../encryption';
import { openConnection } from '../../services/keyEnvelope';
import { loadEnv } from '../../config/env';

loadEnv();

// ASVS V6.4 / SECURITY.md: the master key can be rotated. The new key is ENCRYPTION_KEY; the old one is kept as
// ENCRYPTION_KEY_PREVIOUS while stored blobs are read and written again under the new key (the same way a legacy blob is upgraded).
// Keys are made at run time (never a literal in the source).
// Hand-computed expectations:
//   - a blob made under the previous key reads back while ENCRYPTION_KEY_PREVIOUS is set, and reports rotated = true;
//   - a blob made under the current key reports rotated = false, with or without a previous key;
//   - a blob under a third key never reads (the tag check fails);
//   - openConnection returns replacements for all three fields when any one was under the previous key, and those replacements read
//     with no previous key set at all.
const hex = () => crypto.randomBytes(32).toString('hex');
const ctx = (field: KeyContext['field'] = 'apiKey'): KeyContext => ({ userId: 'user-R', exchange: 'binance', field });

afterEach(() => { delete process.env.ENCRYPTION_KEY_PREVIOUS; });

describe('master key rotation', () => {
    it('reads a blob made under the previous key and says it was rotated', () => {
        const old = hex();
        const blob = encryptWithKey('plain-1', ctx(), old);
        process.env.ENCRYPTION_KEY_PREVIOUS = old;
        const r = decryptApiKeyReporting(blob, ctx());
        expect(r).toEqual({ value: 'plain-1', usedPreviousKey: true });
        expect(decryptApiKey(blob, ctx())).toBe('plain-1');
    });

    it('a blob under the current key is not marked, with or without a previous key', () => {
        const blob = encryptApiKey('plain-2', ctx());
        expect(decryptApiKeyReporting(blob, ctx())).toEqual({ value: 'plain-2', usedPreviousKey: false });
        process.env.ENCRYPTION_KEY_PREVIOUS = hex();
        expect(decryptApiKeyReporting(blob, ctx())).toEqual({ value: 'plain-2', usedPreviousKey: false });
    });

    it('without a previous key an old blob fails, and so does a blob under a third key', () => {
        const old = hex();
        const blob = encryptWithKey('plain-3', ctx(), old);
        expect(() => decryptApiKey(blob, ctx())).toThrow(/Failed to decrypt/);
        process.env.ENCRYPTION_KEY_PREVIOUS = hex();          // a different key
        expect(() => decryptApiKey(blob, ctx())).toThrow(/Failed to decrypt/);
    });

    it('the context still binds: a previous-key blob moved to another account fails', () => {
        const old = hex();
        const blob = encryptWithKey('plain-4', ctx(), old);
        process.env.ENCRYPTION_KEY_PREVIOUS = old;
        expect(() => decryptApiKey(blob, { ...ctx(), userId: 'user-X' })).toThrow(/Failed to decrypt/);
    });

    it('openConnection returns version-2 replacements under the current key when a blob used the previous key', () => {
        const old = hex();
        const conn: any = {
            accountId: 'user-R', exchange: 'binance',
            encryptedApiKey: encryptWithKey('K', ctx('apiKey'), old),
            encryptedApiSecret: encryptWithKey('S', ctx('apiSecret'), old),
        };
        process.env.ENCRYPTION_KEY_PREVIOUS = old;
        const { secrets, replacement } = openConnection(conn);
        expect(secrets).toEqual({ apiKey: 'K', apiSecret: 'S' });
        expect(replacement).not.toBeNull();
        expect(Object.keys(replacement!).sort()).toEqual(['encryptedApiKey', 'encryptedApiSecret']);

        delete process.env.ENCRYPTION_KEY_PREVIOUS;           // rotation finished: the old key is gone
        const again = openConnection({ ...conn, ...replacement });
        expect(again.secrets).toEqual({ apiKey: 'K', apiSecret: 'S' });
        expect(again.replacement).toBeNull();
    });

    it('a connection fully under the current key needs no replacement', () => {
        const conn: any = {
            accountId: 'user-R', exchange: 'binance',
            encryptedApiKey: encryptApiKey('K', ctx('apiKey')),
            encryptedApiSecret: encryptApiKey('S', ctx('apiSecret')),
        };
        expect(openConnection(conn).replacement).toBeNull();
    });
});

describe('ENCRYPTION_KEY_PREVIOUS is validated at boot', () => {
    const base = () => process.env.ENCRYPTION_KEY as string;
    it('refuses a value that is not 64 hex characters, and one equal to the current key, without echoing it', () => {
        process.env.ENCRYPTION_KEY_PREVIOUS = 'not-hex';
        expect(() => loadEnv()).toThrow(/ENCRYPTION_KEY_PREVIOUS must be 64 hex/);
        process.env.ENCRYPTION_KEY_PREVIOUS = base();
        expect(() => loadEnv()).toThrow(/must differ from ENCRYPTION_KEY/);
        try { loadEnv(); } catch (e) { expect(String((e as Error).message)).not.toContain(base()); }
    });
    it('accepts a valid different key and an unset or empty one', () => {
        process.env.ENCRYPTION_KEY_PREVIOUS = hex();
        expect(() => loadEnv()).not.toThrow();
        process.env.ENCRYPTION_KEY_PREVIOUS = '';
        expect(() => loadEnv()).not.toThrow();
    });
});
