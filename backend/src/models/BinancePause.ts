import mongoose, { Schema } from 'mongoose';

/**
 * The last 418 or 429 Binance answered for one host (design v5 step 8, 2026-11-26): `_id` is the host (api.binance.com for signed account
 * calls, data-api.binance.vision for public market data), so there is at most one small document per host. A restarted instance reads it and,
 * while `until` is in the future, sends nothing to that host. `renewals` counts the 418s/429s recorded while the earlier pause was still
 * active (how often the ban was renewed). Nothing here is a secret or a user's data.
 */
export interface BinancePauseDocument {
    _id: string;
    status: 418 | 429;
    retryAfterS: number | null;
    until: Date;
    renewals: number;
    firstAt: Date;
    updatedAt: Date;
}

const BinancePauseSchema = new Schema<BinancePauseDocument>(
    {
        _id: { type: String, required: true },
        status: { type: Number, enum: [418, 429], required: true },
        retryAfterS: { type: Number, default: null },
        until: { type: Date, required: true },
        renewals: { type: Number, default: 0 },
        firstAt: { type: Date, required: true },
        updatedAt: { type: Date, required: true },
    },
    { collection: 'binance_pauses', versionKey: false, _id: false },
);

export const BinancePause = mongoose.models.BinancePause as mongoose.Model<BinancePauseDocument> ?? mongoose.model<BinancePauseDocument>('BinancePause', BinancePauseSchema);
