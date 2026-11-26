import { BinancePause } from '../models/BinancePause';
import type { PauseRecord, PauseStore } from './binanceGovernor';

/**
 * The governor's pause store on MongoDB (design v5 step 8, 2026-11-26): one document per host in `binance_pauses`. `save` keeps the
 * later end of the old and the new pause and counts a block that arrives while the earlier one is still active as a renewal.
 */
export function mongoPauseStore(host: string): PauseStore {
    return {
        async save(rec: PauseRecord): Promise<void> {
            const prior = await BinancePause.findById(host).lean();
            const active = prior && new Date(prior.until).getTime() > rec.at;
            const until = Math.max(rec.until, active ? new Date(prior.until).getTime() : 0);
            await BinancePause.replaceOne({ _id: host }, {
                _id: host, status: rec.status, retryAfterS: rec.retryAfterS, until: new Date(until),
                renewals: active ? (prior.renewals ?? 0) + 1 : 0, firstAt: active ? prior.firstAt : new Date(rec.at), updatedAt: new Date(rec.at),
            }, { upsert: true });
        },
        async load(): Promise<PauseRecord | null> {
            const d = await BinancePause.findById(host).lean();
            return d ? { status: d.status, retryAfterS: d.retryAfterS, until: new Date(d.until).getTime(), at: new Date(d.updatedAt).getTime(), renewals: d.renewals ?? 0 } : null;
        },
    };
}
