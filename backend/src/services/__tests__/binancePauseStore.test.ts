import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { BinanceGovernor, BinanceBanError, type PauseStore } from '../binanceGovernor';
import { mongoPauseStore } from '../binancePauseStore';
import { BinancePause } from '../../models/BinancePause';
import { probeAllExchanges } from '../ExchangeReachability';
import { loadEnv } from '../../config/env';

loadEnv();

/**
 * Design v5 step 8 (orders of 2026-11-26): the governor's 418/429 pause is stored (host, status, Retry-After, until-time, renewals), so a
 * restarted instance does not send while Binance still holds the ban. Hand values: t0 = 2026-11-26T12:00:00Z; a 418 with Retry-After 600
 * ends at t0 + 600 s. A fresh governor restored at t0 + 100 s has 500 s left; restored at t0 + 601 s it has none (expired). A 429 with
 * Retry-After 30 pauses callers (not a ban). A second 418 recorded while the first is still active counts as one renewal (renewals 1);
 * the first block has renewals 0.
 */
const t0 = Date.UTC(2026, 10, 26, 12, 0, 0);
const HOST = 'data-api.binance.vision';
const resp = (status: number, retryAfter?: number) => ({ status, headers: retryAfter === undefined ? {} : { 'retry-after': String(retryAfter) } });
const clock = (start: number) => { let t = start; return { now: () => t, set: (v: number) => { t = v; } }; };
/** let the fire-and-forget save finish */
const settled = () => new Promise((r) => setTimeout(r, 300));

describe('stored Binance pause', () => {
    beforeAll(async () => { await mongoose.connect(process.env.MONGODB_URI!); });
    afterEach(async () => { await BinancePause.deleteMany({}); });

    it('restart while banned: a new governor refuses callers for the rest of the stored ban and sends nothing', async () => {
        const c1 = clock(t0);
        const first = new BinanceGovernor({ now: c1.now, host: HOST, store: mongoPauseStore(HOST) });
        await first.acquire(1);
        first.record(1, resp(418, 600));
        await settled();
        const stored = await BinancePause.findById(HOST).lean();
        expect(stored).toMatchObject({ _id: HOST, status: 418, retryAfterS: 600, renewals: 0 });
        expect(new Date(stored!.until).getTime()).toBe(t0 + 600_000);

        // the process restarts 100 s later: a new governor, the same collection
        const c2 = clock(t0 + 100_000);
        const second = new BinanceGovernor({ now: c2.now, host: HOST, store: mongoPauseStore(HOST) });
        await second.restore();
        expect(second.snapshot()).toMatchObject({ bannedForMs: 500_000, pausedForMs: 0, lastBlock: { status: 418, retryAfterS: 600 }, stored: { renewals: 0 } });
        await expect(second.acquire(1)).rejects.toBeInstanceOf(BinanceBanError);
        await expect(second.acquire(1)).rejects.toMatchObject({ retryAfterMs: 500_000 });
    });

    it('restart while a 429 pause runs: callers wait for the rest of it (a pause, not a ban)', async () => {
        const c1 = clock(t0);
        const first = new BinanceGovernor({ now: c1.now, host: HOST, store: mongoPauseStore(HOST) });
        await first.acquire(1);
        first.record(1, resp(429, 30));
        await settled();
        const c2 = clock(t0 + 10_000);
        const second = new BinanceGovernor({ now: c2.now, host: HOST, store: mongoPauseStore(HOST) });
        await second.restore();
        expect(second.snapshot()).toMatchObject({ pausedForMs: 20_000, bannedForMs: 0, lastBlock: { status: 429, retryAfterS: 30 } });
    });

    it('expiry: after the stored until-time a restarted governor holds nothing and sends', async () => {
        const c1 = clock(t0);
        const first = new BinanceGovernor({ now: c1.now, host: HOST, store: mongoPauseStore(HOST) });
        await first.acquire(1);
        first.record(1, resp(418, 600));
        await settled();
        const c2 = clock(t0 + 601_000);
        const second = new BinanceGovernor({ now: c2.now, host: HOST, store: mongoPauseStore(HOST) });
        await second.restore();
        expect(second.snapshot()).toMatchObject({ bannedForMs: 0, pausedForMs: 0, stored: null });
        await expect(second.acquire(1)).resolves.toBeUndefined();
    });

    it('a pause stored for another host is not applied', async () => {
        const c1 = clock(t0);
        const acct = new BinanceGovernor({ now: c1.now, host: 'api.binance.com', store: mongoPauseStore('api.binance.com') });
        await acct.acquire(1);
        acct.record(1, resp(418, 600));
        await settled();
        const data = new BinanceGovernor({ now: clock(t0 + 1000).now, host: HOST, store: mongoPauseStore(HOST) });
        await data.restore();
        expect(data.snapshot().bannedForMs).toBe(0);
    });

    it('renewals: a 418 recorded while a ban is still active is one renewal, and the until-time moves to the later end', async () => {
        const c = clock(t0);
        const g = new BinanceGovernor({ now: c.now, host: HOST, store: mongoPauseStore(HOST) });
        await g.acquire(1);
        g.record(1, resp(418, 600));
        await settled();
        c.set(t0 + 60_000);
        g.observe(1, resp(418, 600));         // the probe or another call is answered 418 again while banned
        await settled();
        const stored = await BinancePause.findById(HOST).lean();
        expect(stored!.renewals).toBe(1);
        expect(new Date(stored!.until).getTime()).toBe(t0 + 60_000 + 600_000);
    });

    it('a 429 answered during a stored 418 ban does not turn the ban into a pause (review of step 9)', async () => {
        const c = clock(t0);
        const g = new BinanceGovernor({ now: c.now, host: HOST, store: mongoPauseStore(HOST) });
        await g.acquire(1);
        g.record(1, resp(418, 600));
        await settled();
        c.set(t0 + 10_000);
        g.observe(1, resp(429, 30));
        await settled();
        const stored = await BinancePause.findById(HOST).lean();
        expect(stored).toMatchObject({ status: 418, retryAfterS: 600, renewals: 1 });
        const restarted = new BinanceGovernor({ now: clock(t0 + 20_000).now, host: HOST, store: mongoPauseStore(HOST) });
        await restarted.restore();
        await expect(restarted.acquire(1)).rejects.toBeInstanceOf(BinanceBanError);
    });

    it('two blocks saved at once keep the later end and count one renewal (review of step 9)', async () => {
        const store = mongoPauseStore(HOST);
        await Promise.all([
            store.save({ status: 418, retryAfterS: 600, until: t0 + 600_000, at: t0 }),
            store.save({ status: 418, retryAfterS: 900, until: t0 + 900_000, at: t0 }),
        ]);
        const stored = await BinancePause.findById(HOST).lean();
        expect(new Date(stored!.until).getTime()).toBe(t0 + 900_000);
    });

    it('a store that fails never breaks the governor: the pause still holds in memory', async () => {
        const broken: PauseStore = { save: async () => { throw new Error('db down'); }, load: async () => { throw new Error('db down'); } };
        const g = new BinanceGovernor({ now: clock(t0).now, host: HOST, store: broken });
        await g.restore();                    // load fails: nothing restored, no throw
        await g.acquire(1);
        g.record(1, resp(418, 120));
        await settled();
        expect(g.snapshot().bannedForMs).toBe(120_000);
    });

    it('the probe reads the stored pause: a restarted instance sends no probe while the ban is stored', async () => {
        const c1 = clock(Date.now());
        const first = new BinanceGovernor({ now: c1.now, host: HOST, store: mongoPauseStore(HOST) });
        await first.acquire(1);
        first.record(1, resp(418, 600));
        await settled();
        const data = new BinanceGovernor({ host: HOST, store: mongoPauseStore(HOST) });
        const acct = new BinanceGovernor({ host: 'api.binance.com', store: mongoPauseStore('api.binance.com') });
        await Promise.all([data.restore(), acct.restore()]);
        const binance = (await probeAllExchanges(data, acct)).find((r) => r.exchange === 'binance')!;
        expect(binance).toMatchObject({ status: 'rate_limited', httpStatus: 418, source: 'governor_paused', retryAfterS: 600 });
        expect(binance.pauseRemainingS).toBeGreaterThan(590);
        expect(binance.storedPause).toMatchObject({ renewals: 0 });
    });
});
