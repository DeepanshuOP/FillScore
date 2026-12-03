import mongoose, { Schema } from 'mongoose';

export type UsageKind = 'sync' | 'signedReport' | 'apiKeyCall' | 'exportCheck';
export const USAGE_KINDS: UsageKind[] = ['sync', 'signedReport', 'apiKeyCall', 'exportCheck'];

/**
 * A count of one kind of use by one account on one UTC day (`day` is `YYYY-MM-DD`). Written by `services/usage.ts`
 * (and by ml-service for `exportCheck`), read for the onboarding checklist and the Usage page. Counts start on the day
 * the counter shipped; nothing is back-filled, so an earlier use is not in them.
 */
export interface UsageCounterDocument {
    accountId: string;
    kind: UsageKind;
    day: string;
    count: number;
}

const UsageCounterSchema = new Schema<UsageCounterDocument>({
    accountId: { type: String, required: true },
    kind: { type: String, enum: USAGE_KINDS, required: true },
    day: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
}, { collection: 'usage_counters' });

UsageCounterSchema.index({ accountId: 1, kind: 1, day: 1 }, { unique: true });

export const UsageCounter = mongoose.model<UsageCounterDocument>('UsageCounter', UsageCounterSchema);
