import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { DEMO_FILL_VS_PUBLIC_JSON } from '../../data/demoFillVsPublic';
import { fillVsPublicCoverage, fillVsPublicOf, isDemoArtifact } from '../fillVsPublic';

// Each fill against the public trades (orders of 2026-12-03, step 4): what the server serves for a fill.
// Demo accounts: the value of the committed artifact (ml-service/demo_v2/out/<demo>/fill_vs_public.json, computed offline by
// ml-service/scripts/fill_vs_public_demo.py from the stored prints). Real accounts: the value the measurement job stored on the fill
// (`measurement.fillVsPublic`), or a reason in words when the fill has none. Nothing is computed here.
//
// Hand values from the stored prints of demo-moderate (price, ms; is_buyer_maker 0 = buyer-initiated, 1 = seller-initiated):
//  A  BUY 302.6 at 1705173304614 (v2:syn-moderate-BNBUSDT-516784:0): last buyer-initiated before it 302.6 at ...300598 (4 016 ms old),
//     last seller-initiated 302.5 at ...304131 (483 ms); a 302.6 print AT ...304614 is excluded. mid = (302.6 + 302.5) / 2 = 302.55,
//     bps = (302.6 - 302.55) / 302.55 x 10,000 = 0.05 / 302.55 x 10,000 = 1.6526 (buy above the mid: positive).
//  B  SELL 303.8 at 1706321484516 (v2:syn-moderate-BNBUSDT-483655:0): last buyer-initiated 303.9 at ...481383 (3 133 ms); the seller-
//     initiated prints are 303.8 AT the fill's millisecond (excluded) and 303.8 at ...476528, 7 988 ms old (over 5 000): no value.
const OUT = path.resolve(__dirname, '../../../../ml-service/demo_v2/out');
const read = (...p: string[]) => fs.readFileSync(path.join(OUT, ...p), 'utf8');
const DEMOS = ['demo-aggressive', 'demo-disciplined', 'demo-moderate'];
const A = 'v2:syn-moderate-BNBUSDT-516784:0';
const B = 'v2:syn-moderate-BNBUSDT-483655:0';

describe('fill against the public trades, as served', () => {
    it('the backend copy equals the committed artifact, byte for byte', () => {
        for (const d of DEMOS) expect(DEMO_FILL_VS_PUBLIC_JSON[d]).toBe(read(d, 'fill_vs_public.json'));
        expect(Object.keys(DEMO_FILL_VS_PUBLIC_JSON).sort()).toEqual(DEMOS);
    });

    it('a demo fill serves the artifact\'s value with the method version: A is +1.6526 bps on a buy', () => {
        const v = fillVsPublicOf('demo-moderate', { tradeId: A, side: 'BUY' });
        expect(v).toMatchObject({ side: 'buy', reason: null, methodVersion: 'fill-vs-public/1' });
        expect(v.bps).toBeCloseTo(1.6526, 4);
        expect(v.bps).toBeCloseTo((0.05 / 302.55) * 1e4, 9);
    });

    // The demo keeps only the 60 prints nearest each order (a cut), so "none on one side" may mean "none kept": the reason of a demo fill
    // says "in the stored trades" (review of server features 1, finding 3). A real account's reason (measured on the full tape) is unchanged.
    it('a demo fill with no trade on one side within 5 s has no value and says why, in the stored trades (never 0): B', () => {
        expect(fillVsPublicOf('demo-moderate', { tradeId: B, side: 'SELL' })).toEqual({
            bps: null, side: 'sell', reason: 'no public trade on one side within 5 s in the stored trades', methodVersion: 'fill-vs-public/1' });
    });
    it('only a demo account has a lower bound on its coverage', () => {
        expect(isDemoArtifact('demo-moderate')).toBe(true);
        expect(isDemoArtifact('acct-123')).toBe(false);
        expect(isDemoArtifact('toString')).toBe(false);
    });

    it('a demo fill the artifact does not hold says so', () => {
        const v = fillVsPublicOf('demo-moderate', { tradeId: 'not-a-demo-fill', side: 'BUY' });
        expect(v.bps).toBeNull();
        expect(v.reason).toBe('no stored public trades for this fill');
    });

    it('a real account serves what the measurement job stored, with its own side', () => {
        const stored = { bps: 2.5, mid: 100, side: 'buy', reason: null, methodVersion: 'fill-vs-public/1' };
        expect(fillVsPublicOf('acct-1', { tradeId: 't', side: 'BUY', measurement: { fillVsPublic: stored } }))
            .toEqual({ bps: 2.5, side: 'buy', reason: null, methodVersion: 'fill-vs-public/1' });
        const none = { bps: null, mid: null, side: 'sell', reason: 'no public trade on one side within 5 s', methodVersion: 'fill-vs-public/1' };
        expect(fillVsPublicOf('acct-1', { tradeId: 't', side: 'SELL', measurement: { fillVsPublic: none } }))
            .toEqual({ bps: null, side: 'sell', reason: 'no public trade on one side within 5 s', methodVersion: 'fill-vs-public/1' });
    });

    it('a real fill not measured yet, measured by an earlier version, or on another venue, reads in words, never as 0', () => {
        expect(fillVsPublicOf('acct-1', { tradeId: 't', side: 'BUY' })).toEqual({ bps: null, side: 'buy', reason: 'this fill has not been measured yet', methodVersion: null });
        expect(fillVsPublicOf('acct-1', { tradeId: 't', side: 'BUY', measurement: { version: '0.9.0', unmeasuredReason: null } }).reason)
            .toBe('measured before this value existed');
        expect(fillVsPublicOf('acct-1', { tradeId: 't', side: 'BUY', measurement: { unmeasuredReason: 'no public prints for this venue in this measurement version' } }).reason)
            .toBe('no public prints for this venue in this measurement version');
    });

    it('a stored value that is not a finite number is not served as one', () => {
        for (const bps of [NaN, Infinity, '3', {}]) {
            const v = fillVsPublicOf('acct-1', { tradeId: 't', side: 'BUY', measurement: { fillVsPublic: { bps, side: 'buy', reason: null, methodVersion: 'fill-vs-public/1' } } });
            expect(v.bps).toBeNull();
            expect(v.reason).toBeTruthy();
        }
    });

    it('coverage counts the fills with a value: 2 of 3', () => {
        const some = [{ bps: 1, side: 'buy', reason: null, methodVersion: 'm' }, { bps: -0.0, side: 'sell', reason: null, methodVersion: 'm' }, { bps: null, side: 'buy', reason: 'r', methodVersion: 'm' }] as const;
        expect(fillVsPublicCoverage([...some])).toEqual({ fills: 3, covered: 2 });   // a value of exactly 0 is a value
        expect(fillVsPublicCoverage([])).toEqual({ fills: 0, covered: 0 });
    });

    it('whole-demo coverage in the artifacts: 503 of 607, 606 of 721, 300 of 385 (LOG §AN)', () => {
        const cov = (d: string) => JSON.parse(DEMO_FILL_VS_PUBLIC_JSON[d]).coverage;
        expect([cov('demo-moderate').fills, cov('demo-moderate').covered]).toEqual([607, 503]);
        expect([cov('demo-aggressive').fills, cov('demo-aggressive').covered]).toEqual([721, 606]);
        expect([cov('demo-disciplined').fills, cov('demo-disciplined').covered]).toEqual([385, 300]);
    });
});
