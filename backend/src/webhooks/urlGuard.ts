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
    ['192.88.99.0', 24],   // 6to4 relay anycast (deprecated)
] as const) v4.addSubnet(net4, bits, 'ipv4');

const v6 = new net.BlockList();
for (const [net6, bits] of [
    ['::', 96],            // unspecified, loopback and the deprecated IPv4-compatible range
    ['::ffff:0:0:0', 96],  // IPv4-translated (SIIT, RFC 6145)
    ['64:ff9b::', 96],     // NAT64
    ['64:ff9b:1::', 48],   // local-use NAT64
    ['100::', 64],         // discard-only
    ['2001::', 23],        // IETF protocol assignments: Teredo, ORCHID, anycast services
    ['2001:db8::', 32],    // documentation
    ['2002::', 16],        // 6to4 (embeds an IPv4 address)
    ['3fff::', 20],        // documentation
    ['fc00::', 7],         // unique local
    ['fe80::', 10],        // link-local
    ['fec0::', 10],        // site-local (deprecated)
    ['ff00::', 8],         // multicast
] as const) v6.addSubnet(net6, bits, 'ipv6');

/** The 16 bytes of an IPv6 address in any valid spelling (compressed, long, with a dotted IPv4 tail), or null. */
function v6Bytes(ip: string): number[] | null {
    let tail: number[] = [];
    let text = ip;
    const dotted = /^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);
    if (dotted) {
        const q = dotted[2].split('.').map(Number);
        if (q.some(n => n > 255)) return null;
        tail = q;
        text = `${dotted[1]}0:0`;      // the tail takes the last two groups
    }
    const halves = text.split('::');
    if (halves.length > 2) return null;
    const groups = (s: string) => (s === '' ? [] : s.split(':'));
    const head = groups(halves[0]), rest = halves.length === 2 ? groups(halves[1]) : [];
    const fill = 8 - head.length - rest.length;
    if (halves.length === 2 ? fill < 1 : fill !== 0) return null;
    const all = [...head, ...Array(halves.length === 2 ? fill : 0).fill('0'), ...rest];
    if (all.length !== 8 || all.some(g => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
    const bytes = all.flatMap(g => { const n = parseInt(g, 16); return [n >> 8, n & 255]; });
    if (tail.length) bytes.splice(12, 4, ...tail);
    return bytes;
}

/** The IPv4 address inside an IPv4-mapped IPv6 address (::ffff:a.b.c.d, ::ffff:7f00:1 or the long form 0:0:0:0:0:ffff:7f00:1), or null. */
function mappedV4(ip: string): string | null {
    const b = v6Bytes(ip);
    if (!b || b.slice(0, 10).some(x => x !== 0) || b[10] !== 0xff || b[11] !== 0xff) return null;
    return b.slice(12).join('.');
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
