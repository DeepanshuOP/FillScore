import { describe, it, expect } from 'vitest';
import { hmacHex, signBody, verifySignature, SIGNATURE_TOLERANCE_S } from '../signature';

// Order of 2026-12-05, C2. Expected values come from Python's hmac module (an implementation independent of this code):
//   hmac.new(b'Jefe', b'what do ya want for nothing?', sha256)  = RFC 4231 section 4.3 test case 2
//   hmac.new(b'whsec_test_secret', b'1700000000.' + BODY, sha256) = the second constant below
const BODY = '{"event":"sync.completed","data":{"n":1}}';
const SECRET = 'whsec_test_secret';
const T = 1_700_000_000;
const EXPECTED = '1073af5d1958ef6a56e107bbb90e258b79dc8830083d1fd162c1623af602ee0a';

describe('hmacHex', () => {
    it('matches RFC 4231 test case 2', () => {
        expect(hmacHex('Jefe', 'what do ya want for nothing?')).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
    });
});

describe('signBody / verifySignature', () => {
    it('signs "<t>.<body>" and formats the header as t=<unix>,v1=<hex>', () => {
        expect(signBody(SECRET, BODY, T)).toBe(`t=${T},v1=${EXPECTED}`);
    });
    it('verifies its own signature', () => {
        expect(verifySignature(SECRET, signBody(SECRET, BODY, T), BODY, T)).toEqual({ ok: true });
    });
    it('tolerance is 300 s: 299 s old is accepted, 301 s old is not; 301 s in the future is not either', () => {
        expect(SIGNATURE_TOLERANCE_S).toBe(300);
        const h = signBody(SECRET, BODY, T);
        expect(verifySignature(SECRET, h, BODY, T + 299).ok).toBe(true);
        expect(verifySignature(SECRET, h, BODY, T + 301)).toEqual({ ok: false, reason: 'timestamp_outside_tolerance' });
        expect(verifySignature(SECRET, h, BODY, T - 301)).toEqual({ ok: false, reason: 'timestamp_outside_tolerance' });
    });
    it('rejects a wrong secret, a changed body and a replayed timestamp on another body', () => {
        const h = signBody(SECRET, BODY, T);
        expect(verifySignature('whsec_other', h, BODY, T)).toEqual({ ok: false, reason: 'signature_mismatch' });
        expect(verifySignature(SECRET, h, BODY.replace('1', '2'), T)).toEqual({ ok: false, reason: 'signature_mismatch' });
    });
    it('rejects malformed headers without throwing', () => {
        for (const h of ['', 'garbage', 't=abc,v1=00', `t=${T}`, `v1=${EXPECTED}`, `t=${T},v1=zz`, `t=${T},v1=${EXPECTED.slice(2)}`]) {
            expect(verifySignature(SECRET, h, BODY, T).ok).toBe(false);
        }
    });
    it('accepts any one of several v1 values (a secret that was just rotated)', () => {
        const good = signBody(SECRET, BODY, T);
        const header = `t=${T},v1=${'0'.repeat(64)},${good.split(',')[1]}`;
        expect(verifySignature(SECRET, header, BODY, T).ok).toBe(true);
    });
});
