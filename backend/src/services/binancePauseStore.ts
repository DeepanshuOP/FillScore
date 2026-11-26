import { BinancePause } from '../models/BinancePause';
import type { PauseRecord, PauseStore } from './binanceGovernor';

/**
 * The governor's pause store on MongoDB (design v5 step 8, 2026-11-26): one document per host in `binance_pauses`.
 * `save` is one atomic update: it keeps the later end of the old and the new pause, counts a block that arrives while the earlier one is
 * still active as a renewal, and keeps status 418 while a 418 ban is active (a 429 answered meanwhile never turns a ban into a pause).
 */
export function mongoPauseStore(host: string): PauseStore {
    return {
        async save(rec: PauseRecord): Promise<void> {
            const at = new Date(rec.at);
            const prior = { $ifNull: ['$until', new Date(0)] };
            await BinancePause.collection.updateOne({ _id: host } as never, [
                { $set: { _active: { $gt: [prior, at] } } },
                { $set: {
                    status: { $cond: [{ $and: ['$_active', { $eq: ['$status', 418] }] }, 418, rec.status] },
                    retryAfterS: { $cond: [{ $and: ['$_active', { $eq: ['$status', 418] }, { $ne: [rec.status, 418] }] }, '$retryAfterS', rec.retryAfterS] },
                    until: { $max: [prior, new Date(rec.until)] },
                    renewals: { $cond: ['$_active', { $add: [{ $ifNull: ['$renewals', 0] }, 1] }, 0] },
                    firstAt: { $cond: ['$_active', '$firstAt', at] },
                    updatedAt: at,
                } },
                { $unset: '_active' },
            ], { upsert: true });
        },
        async load(): Promise<PauseRecord | null> {
            const d = await BinancePause.findById(host).lean();
            return d ? { status: d.status, retryAfterS: d.retryAfterS, until: new Date(d.until).getTime(), at: new Date(d.updatedAt).getTime(), renewals: d.renewals ?? 0 } : null;
        },
    };
}
