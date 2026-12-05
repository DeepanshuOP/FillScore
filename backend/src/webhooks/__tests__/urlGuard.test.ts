import { describe, it, expect } from 'vitest';
import { checkWebhookUrl, isBlockedAddress, guardedLookup, type Resolver } from '../urlGuard';

// Order of 2026-12-05, C2: SSRF. A webhook URL must be https, carry no credentials, and every address its host resolves to must be public.
// The resolver is injected, so no test touches the network.
const never: Resolver = async () => { throw new Error('no DNS lookup expected for an IP literal'); };
const resolveTo = (...addrs: string[]): Resolver => async () => addrs.map(address => ({ address, family: address.includes(':') ? 6 : 4 }));

describe('isBlockedAddress', () => {
    const blocked = [
        '127.0.0.1', '127.255.255.254', '0.0.0.0', '0.1.2.3', '10.0.0.5', '10.255.255.255', '172.16.0.1', '172.31.255.255', '192.168.1.1',
        '169.254.169.254', '169.254.0.1', '100.64.0.1', '100.127.255.255', '192.0.0.1', '192.0.2.1', '198.18.0.1', '198.51.100.1', '203.0.113.1',
        '224.0.0.1', '239.255.255.255', '240.0.0.1', '255.255.255.255',
        '::1', '::', 'fe80::1', 'febf::1', 'fc00::1', 'fd12:3456::1', 'ff02::1', '2001:db8::1',
        '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:169.254.169.254', '::ffff:7f00:1', '64:ff9b::7f00:1',
    ];
    it.each(blocked)('blocks %s', a => expect(isBlockedAddress(a)).toBe(true));
    const allowed = ['8.8.8.8', '1.1.1.1', '93.184.216.34', '172.15.255.255', '172.32.0.1', '100.63.255.255', '100.128.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'];
    it.each(allowed)('allows %s', a => expect(isBlockedAddress(a)).toBe(false));
    // Phase C reviewer, 2026-12-05: ranges the first list missed (site-local, local-use NAT64, 6to4 relay anycast, IETF protocol block, documentation 3fff::/20)
    // and the uncompressed spelling of an IPv4-mapped address. Hand check of the last: 0:0:0:0:0:ffff:7f00:1 = ::ffff:127.0.0.1 (7f = 127, 00 = 0, 00 = 0, 01 = 1).
    const reviewerBlocked = ['fec0::1', 'febf:ffff::1', '64:ff9b:1::7f00:1', '192.88.99.1', '2001:10::1', '2001:1::1', '3fff::1', '3fff:fff:ffff::1',
        '0:0:0:0:0:ffff:7f00:1', '0:0:0:0:0:ffff:127.0.0.1', '0000:0000:0000:0000:0000:ffff:a00:1', '::ffff:0:7f00:1'];
    it.each(reviewerBlocked)('blocks %s', a => expect(isBlockedAddress(a)).toBe(true));
    it('still allows a public address written in the long mapped form', () => {
        expect(isBlockedAddress('0:0:0:0:0:ffff:808:808')).toBe(false);      // 08.08.08.08 = 8.8.8.8
    });
    it('blocks what it cannot parse', () => {
        expect(isBlockedAddress('not-an-ip')).toBe(true);
        expect(isBlockedAddress('')).toBe(true);
    });
});

describe('checkWebhookUrl', () => {
    const bad = async (url: string, resolver: Resolver = never) => (await checkWebhookUrl(url, resolver)).ok === false ? (await checkWebhookUrl(url, resolver) as { reason: string }).reason : 'ok';

    it('refuses http, other schemes, credentials and unparsable input', async () => {
        expect(await bad('http://93.184.216.34/hook')).toBe('not_https');
        expect(await bad('ftp://93.184.216.34/hook')).toBe('not_https');
        expect(await bad('https://user:pw@93.184.216.34/hook')).toBe('credentials_in_url');
        expect(await bad('https://user@93.184.216.34/hook')).toBe('credentials_in_url');
        expect(await bad('nonsense')).toBe('invalid_url');
        expect(await bad('')).toBe('invalid_url');
        expect(await bad(`https://93.184.216.34/${'a'.repeat(2100)}`)).toBe('url_too_long');
    });
    it.each([
        'https://127.0.0.1/hook', 'https://127.0.0.1:8443/hook', 'https://[::1]/hook', 'https://169.254.169.254/latest/meta-data/', 'https://10.0.0.5/hook',
        'https://172.16.0.1/hook', 'https://192.168.0.10/hook', 'https://100.64.0.1/hook', 'https://[fe80::1]/hook', 'https://[fc00::1]/hook',
        'https://[::ffff:127.0.0.1]/hook', 'https://[::ffff:10.0.0.1]/hook', 'https://0.0.0.0/hook', 'https://224.0.0.1/hook',
        // other spellings of 127.0.0.1: the URL parser normalises them to the dotted form, so the same rule catches them
        'https://2130706433/hook', 'https://0x7f.1/hook', 'https://0177.0.0.1/hook', 'https://127.1/hook',
    ])('refuses the literal address in %s without a DNS lookup', async url => {
        expect(await bad(url)).toBe('address_not_allowed');
    });
    it('refuses a hostname that resolves to a private address, and one that resolves to a public AND a private address', async () => {
        expect(await bad('https://internal.example.com/hook', resolveTo('10.1.2.3'))).toBe('address_not_allowed');
        expect(await bad('https://localhost/hook', resolveTo('127.0.0.1', '::1'))).toBe('address_not_allowed');
        expect(await bad('https://mixed.example.com/hook', resolveTo('93.184.216.34', '169.254.169.254'))).toBe('address_not_allowed');
        expect(await bad('https://v6.example.com/hook', resolveTo('::ffff:10.0.0.1'))).toBe('address_not_allowed');
    });
    it('refuses a hostname that does not resolve', async () => {
        expect(await bad('https://nowhere.example.com/hook', async () => { throw new Error('ENOTFOUND'); })).toBe('unresolvable_host');
        expect(await bad('https://empty.example.com/hook', async () => [])).toBe('unresolvable_host');
    });
    it('accepts an https URL whose every address is public, with or without a port, and returns the normalised URL', async () => {
        expect(await checkWebhookUrl('https://hooks.example.com/fillscore', resolveTo('93.184.216.34', '2606:4700:4700::1111'))).toEqual({ ok: true, url: 'https://hooks.example.com/fillscore' });
        expect(await checkWebhookUrl('https://93.184.216.34:8443/h?x=1', never)).toEqual({ ok: true, url: 'https://93.184.216.34:8443/h?x=1' });
    });
});

describe('guardedLookup (the check at connect time: DNS rebinding)', () => {
    const lookupWith = (r: Resolver) => (host: string) => new Promise<{ err: Error | null; addr?: string }>(resolve => {
        guardedLookup(r)(host, {}, (err, address) => resolve({ err, addr: typeof address === 'string' ? address : undefined }));
    });

    it('a host that was public when the URL was saved but resolves to a private address at connect time is refused', async () => {
        const first = await checkWebhookUrl('https://rebind.example.com/h', resolveTo('93.184.216.34'));
        expect(first.ok).toBe(true);
        const r = await lookupWith(resolveTo('127.0.0.1'))('rebind.example.com');
        expect(r.err?.message).toBe('blocked_address');
        expect(r.addr).toBeUndefined();
    });
    it('refuses when any returned address is private, returns the first public one otherwise', async () => {
        expect((await lookupWith(resolveTo('93.184.216.34', '10.0.0.1'))('h.example.com')).err?.message).toBe('blocked_address');
        expect(await lookupWith(resolveTo('93.184.216.34', '8.8.8.8'))('h.example.com')).toEqual({ err: null, addr: '93.184.216.34' });
    });
    it('passes a lookup failure on as an error', async () => {
        const r = await lookupWith(async () => { throw new Error('ENOTFOUND'); })('h.example.com');
        expect(r.err).toBeTruthy();
    });
});
