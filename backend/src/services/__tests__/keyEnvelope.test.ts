import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { ExchangeConnection } from '../../models/ExchangeConnection';
import { encryptApiKey, encryptWithKey, decryptApiKey, isLegacyPayload } from '../../utils/encryption';
import { readConnectionSecrets } from '../keyEnvelope';
import { migrateKeyEnvelopes } from '../../scripts/migrateKeyEnvelope';
import { loadEnv } from '../../config/env';

loadEnv();

// Hand-computed: a connection made before the change holds three legacy blobs (key, secret, passphrase).
// readConnectionSecrets returns the plaintext and re-encrypts all three as version 2 (v = 2), bound to
// (accountId, exchange, field). A second read finds nothing legacy and writes nothing (the stored blobs stay byte-equal).
describe('re-encryption on next use', () => {
    beforeAll(async () => { await mongoose.connect(process.env.MONGODB_URI!); });
    afterEach(async () => { await ExchangeConnection.deleteMany({}); });

    const legacy = (accountId = 'acct-1', exchange: 'binance' | 'okx' = 'okx') => ExchangeConnection.create({
        accountId, exchange,
        encryptedApiKey: encryptApiKey('the-key'), encryptedApiSecret: encryptApiKey('the-secret'),
        ...(exchange === 'okx' ? { encryptedPassphrase: encryptApiKey('the-pass') } : {}),
    });

    it('an old blob still reads, and is stored again as version 2', async () => {
        const conn = await legacy();
        expect(isLegacyPayload(conn.encryptedApiKey)).toBe(true);
        const s = await readConnectionSecrets(conn);
        expect(s).toMatchObject({ apiKey: 'the-key', apiSecret: 'the-secret', passphrase: 'the-pass', upgraded: true });
        const stored = (await ExchangeConnection.findById(conn._id).lean())!;
        expect(stored.encryptedApiKey.v).toBe(2);
        expect(stored.encryptedApiSecret.v).toBe(2);
        expect(stored.encryptedPassphrase!.v).toBe(2);
        expect(decryptApiKey(stored.encryptedApiKey, { userId: 'acct-1', exchange: 'okx', field: 'apiKey' })).toBe('the-key');
        expect(() => decryptApiKey(stored.encryptedApiKey, { userId: 'acct-2', exchange: 'okx', field: 'apiKey' })).toThrow();
    });

    it('a second read writes nothing', async () => {
        const conn = await legacy();
        await readConnectionSecrets(conn);
        const first = (await ExchangeConnection.findById(conn._id).lean())!;
        const again = await readConnectionSecrets((await ExchangeConnection.findById(conn._id))!);
        expect(again.upgraded).toBe(false);
        const second = (await ExchangeConnection.findById(conn._id).lean())!;
        expect(second.encryptedApiKey).toEqual(first.encryptedApiKey);
    });

    it('a version 2 blob moved to another account is not readable (the sync would fail closed)', async () => {
        const a = await legacy('acct-A', 'binance');
        await readConnectionSecrets(a);
        const stored = (await ExchangeConnection.findById(a._id).lean())!;
        const thief = await ExchangeConnection.create({ accountId: 'acct-B', exchange: 'binance', encryptedApiKey: stored.encryptedApiKey, encryptedApiSecret: stored.encryptedApiSecret });
        await expect(readConnectionSecrets(thief)).rejects.toThrow(/Failed to decrypt/);
    });
});

// Review of the Order 2026-12-16 commits, finding 2: a sync holds connection documents for minutes. If the user replaces a key meanwhile,
// re-encrypting the stale document must not write the old key back over the new one.
describe('re-encryption when the stored credentials changed after they were loaded', () => {
    beforeAll(async () => { await mongoose.connect(process.env.MONGODB_URI!); });
    afterEach(async () => { await ExchangeConnection.deleteMany({}); });

    const ctx = (field: 'apiKey' | 'apiSecret') => ({ userId: 'acct-race', exchange: 'binance' as const, field });
    const load = () => ExchangeConnection.create({ accountId: 'acct-race', exchange: 'binance', encryptedApiKey: encryptApiKey('old-key'), encryptedApiSecret: encryptApiKey('old-secret') });

    it('the new key stays stored, and it is the key that is returned', async () => {
        const stale = await load();
        await ExchangeConnection.updateOne({ _id: stale._id }, { $set: { encryptedApiKey: encryptApiKey('new-key', ctx('apiKey')), encryptedApiSecret: encryptApiKey('new-secret', ctx('apiSecret')) } });
        const s = await readConnectionSecrets(stale);
        expect(s).toMatchObject({ apiKey: 'new-key', apiSecret: 'new-secret', upgraded: false });
        const stored = (await ExchangeConnection.findById(stale._id).lean())!;
        expect(decryptApiKey(stored.encryptedApiKey, ctx('apiKey'))).toBe('new-key');
        expect(decryptApiKey(stored.encryptedApiSecret, ctx('apiSecret'))).toBe('new-secret');
    });

    it('a connection removed after it was loaded is not used and is not recreated', async () => {
        const stale = await load();
        await ExchangeConnection.deleteOne({ _id: stale._id });
        await expect(readConnectionSecrets(stale)).rejects.toThrow('connection_removed');
        expect(await ExchangeConnection.countDocuments({ accountId: 'acct-race' })).toBe(0);
    });
});

describe('migrateKeyEnvelopes', () => {
    beforeAll(async () => { await mongoose.connect(process.env.MONGODB_URI!); });
    afterEach(async () => { await ExchangeConnection.deleteMany({}); });

    const mk = (accountId: string, exchange: 'binance' | 'bybit', ctxed: boolean) => ExchangeConnection.create({
        accountId, exchange,
        encryptedApiKey: ctxed ? encryptApiKey('k', { userId: accountId, exchange, field: 'apiKey' }) : encryptApiKey('k'),
        encryptedApiSecret: ctxed ? encryptApiKey('s', { userId: accountId, exchange, field: 'apiSecret' }) : encryptApiKey('s'),
    });

    it('is a dry run by default: it counts and writes nothing', async () => {
        await mk('a1', 'binance', false); await mk('a2', 'bybit', false); await mk('a3', 'binance', true);
        const before = JSON.stringify(await ExchangeConnection.find().sort({ accountId: 1 }).lean());
        const r = await migrateKeyEnvelopes({}, () => {});
        expect(r).toEqual({ total: 3, alreadyV2: 1, legacy: 2, upgraded: 0, failed: 0, applied: false });
        expect(JSON.stringify(await ExchangeConnection.find().sort({ accountId: 1 }).lean())).toBe(before);
    });

    it('with apply it upgrades the legacy ones only and a rerun finds none', async () => {
        await mk('a1', 'binance', false); await mk('a2', 'bybit', false); await mk('a3', 'binance', true);
        const r = await migrateKeyEnvelopes({ apply: true }, () => {});
        expect(r).toEqual({ total: 3, alreadyV2: 1, legacy: 2, upgraded: 2, failed: 0, applied: true });
        const again = await migrateKeyEnvelopes({}, () => {});
        expect(again).toMatchObject({ legacy: 0, alreadyV2: 3 });
    });

    it('a blob that cannot be decrypted is counted as failed and left untouched', async () => {
        const c = await mk('a1', 'binance', false);
        await ExchangeConnection.updateOne({ _id: c._id }, { $set: { 'encryptedApiKey.authTag': '00'.repeat(16) } });
        const r = await migrateKeyEnvelopes({ apply: true }, () => {});
        expect(r).toMatchObject({ legacy: 1, upgraded: 0, failed: 1 });
        expect((await ExchangeConnection.findById(c._id).lean())!.encryptedApiSecret.v).toBeUndefined();
    });

    // Review finding 11: mid-rotation, "0 legacy, 0 failed" must not read as "safe to remove ENCRYPTION_KEY_PREVIOUS".
    // Hand count: a1 and a2 are version 2 under the old key, a3 is version 2 under the new key -> "under the previous key: 2".
    it('a dry run counts the connections that still need ENCRYPTION_KEY_PREVIOUS', async () => {
        const saved = process.env.ENCRYPTION_KEY_PREVIOUS;
        const old = crypto.randomBytes(32).toString('hex');
        const underOld = (accountId: string, exchange: 'binance' | 'bybit') => ExchangeConnection.create({
            accountId, exchange,
            encryptedApiKey: encryptWithKey('k', { userId: accountId, exchange, field: 'apiKey' }, old),
            encryptedApiSecret: encryptWithKey('s', { userId: accountId, exchange, field: 'apiSecret' }, old),
        });
        try {
            await underOld('a1', 'binance'); await underOld('a2', 'bybit');
            await mk('a3', 'binance', true);
            process.env.ENCRYPTION_KEY_PREVIOUS = old;
            const before = JSON.stringify(await ExchangeConnection.find().sort({ accountId: 1 }).lean());
            const lines: string[] = [];
            const r = await migrateKeyEnvelopes({}, m => lines.push(m));
            expect(r).toMatchObject({ total: 3, alreadyV2: 3, legacy: 0 });
            expect(lines).toContain('under the previous key: 2 (keep ENCRYPTION_KEY_PREVIOUS set until this is 0); unreadable with either key: 0');
            expect(JSON.stringify(await ExchangeConnection.find().sort({ accountId: 1 }).lean())).toBe(before);
        } finally {
            if (saved === undefined) delete process.env.ENCRYPTION_KEY_PREVIOUS; else process.env.ENCRYPTION_KEY_PREVIOUS = saved;
        }
    });

    it('prints counts only, never a value', async () => {
        await mk('secret-looking-account-id', 'binance', false);
        const lines: string[] = [];
        await migrateKeyEnvelopes({ apply: true }, m => lines.push(m));
        expect(lines.join('\n')).not.toMatch(/secret-looking-account-id|"k"|"s"/);
    });
});
