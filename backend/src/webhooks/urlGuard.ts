/**
 * SSRF guard for webhook URLs (order of 2026-12-05, C2). The server will call whatever URL an account saves, so:
 *  - https only, no user:password, at most 2048 characters;
 *  - the host is an IP literal (checked as is) or a name (resolved; EVERY address must be public);
 *  - an address is public only if it is outside loopback, private (RFC 1918), CGNAT (100.64/10), link-local (169.254/16, fe80::/10, which
 *    includes the cloud metadata address 169.254.169.254), unique-local (fc00::/7), multicast, reserved, documentation and "this network"
 *    ranges; an IPv4-mapped IPv6 address (::ffff:a.b.c.d) is judged by the IPv4 address inside it; NAT64, 6to4, Teredo and ::/96 are refused;
 *  - the check is made again when the connection is opened (`guardedLookup`), so a name that was public when saved and later resolves to a
 *    private address (DNS rebinding) is refused at delivery. Delivery never follows a redirect (deliver.ts).
 * Other spellings of 127.0.0.1 (2130706433, 0x7f.1, 0177.0.0.1, 127.1) are normalised by the URL parser to the dotted form first.
 * The resolver is a parameter, so tests run without a network.
 */
import net from 'net';
import dns from 'dns';

export interface ResolvedAddress { address: string; family: number }
export type Resolver = (hostname: string) => Promise<ResolvedAddress[]>;
export const defaultResolver: Resolver = async hostname => (await dns.promises.lookup(hostname, { all: true, verbatim: true })).map(a => ({ address: a.address, family: a.family }));

export const MAX_URL_LENGTH = 2048;

const v4 = new net.BlockList();
for (const [net4, bits] of [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
    ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) v4.addSubnet(net4, bits, 'ipv4');

const v6 = new net.BlockList();
for (const [net6, bits] of [
    ['::', 96],            // unspecified, loopback and the deprecated IPv4-compatible range
    ['64:ff9b::', 96],     // NAT64
    ['100::', 64],         // discard-only
    ['2001::', 32],        // Teredo
    ['2001:db8::', 32],    // documentation
    ['2002::', 16],        // 6to4 (embeds an IPv4 address)
    ['fc00::', 7],         // unique local
    ['fe80::', 10],        // link-local
    ['ff00::', 8],         // multicast
] as const) v6.addSubnet(net6, bits, 'ipv6');

/** The IPv4 address inside an IPv4-mapped IPv6 address (::ffff:a.b.c.d or ::ffff:7f00:1), or null. */
function mappedV4(ip: string): string | null {
    const dotted = /^(?:0{0,4}:){0,5}:?ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip.replace(/^::/, ':'));
    if (dotted) return dotted[1];
    const m = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
    if (!m) return null;
    const hi = parseInt(m[1], 16), lo = parseInt(m[2], 16);
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

/** True when the address must not be called. Anything that is not an IP address is blocked. */
export function isBlockedAddress(address: string): boolean {
    const ip = String(address ?? '').trim();
    if (ip.includes('%')) return true;                         // a zone id means a local interface
    const kind = net.isIP(ip);
    if (kind === 4) return v4.check(ip, 'ipv4');
    if (kind === 6) {
        const inner = mappedV4(ip);
        if (inner) return isBlockedAddress(inner);
        return v6.check(ip, 'ipv6');
    }
    return true;
}

export type UrlCheck =
    | { ok: true; url: string }
    | { ok: false; reason: 'invalid_url' | 'url_too_long' | 'not_https' | 'credentials_in_url' | 'address_not_allowed' | 'unresolvable_host' };

export async function checkWebhookUrl(raw: string, resolver: Resolver = defaultResolver): Promise<UrlCheck> {
    if (typeof raw !== 'string' || raw.length === 0) return { ok: false, reason: 'invalid_url' };
    if (raw.length > MAX_URL_LENGTH) return { ok: false, reason: 'url_too_long' };
    let u: URL;
    try { u = new URL(raw); } catch { return { ok: false, reason: 'invalid_url' }; }
    if (u.protocol !== 'https:') return { ok: false, reason: 'not_https' };
    if (u.username || u.password) return { ok: false, reason: 'credentials_in_url' };
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!host) return { ok: false, reason: 'invalid_url' };
    if (net.isIP(host)) return isBlockedAddress(host) ? { ok: false, reason: 'address_not_allowed' } : { ok: true, url: u.toString() };
    let addrs: ResolvedAddress[];
    try { addrs = await resolver(host); } catch { return { ok: false, reason: 'unresolvable_host' }; }
    if (!addrs.length) return { ok: false, reason: 'unresolvable_host' };
    if (addrs.some(a => isBlockedAddress(a.address))) return { ok: false, reason: 'address_not_allowed' };
    return { ok: true, url: u.toString() };
}

type LookupCb = (err: Error | null, address?: string | ResolvedAddress[], family?: number) => void;

/** A `lookup` for https.request: resolves, refuses when ANY address is blocked, otherwise connects to an address it just checked. */
export function guardedLookup(resolver: Resolver = defaultResolver) {
    return (hostname: string, options: { all?: boolean } | undefined, cb: LookupCb): void => {
        resolver(hostname).then(addrs => {
            if (!addrs.length) return cb(new Error('unresolvable_host'));
            if (addrs.some(a => isBlockedAddress(a.address))) return cb(new Error('blocked_address'));
            if (options?.all) return cb(null, addrs);
            cb(null, addrs[0].address, addrs[0].family);
        }, err => cb(err instanceof Error ? err : new Error('lookup_failed')));
    };
}
