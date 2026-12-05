import mongoose, { Schema } from 'mongoose';

/**
 * Precomputed order aggregates (order of 2026-12-05, phase A; design in services/orderAggregates/). Derived data: everything here can be
 * rebuilt from `orders`, `trades` and `order_measurements`, so it is not part of the account export and is removed with the account.
 * Writers: services/orderAggregates/store.ts only. Readers: services/orderAggregates/read.ts.
 */

/** One bucket (or one part of a day too large for one document) for one UTC day of one build. `day` is `YYYY-MM-DD`, or `null` for the
 *  whole-history bucket (measurements that follow no stored order). */
export interface OrderAggregateDocument {
    accountId: string;
    buildId: string;
    day: string;
    part: number;
    schemaVersion: number;
    bucket: Record<string, unknown>;
}
const OrderAggregateSchema = new Schema<OrderAggregateDocument>({
    accountId: { type: String, required: true },
    buildId: { type: String, required: true },
    day: { type: String, required: true },
    part: { type: Number, required: true },
    schemaVersion: { type: Number, required: true },
    bucket: { type: Schema.Types.Mixed, required: true },
}, { collection: 'order_aggregates', minimize: false });
OrderAggregateSchema.index({ accountId: 1, buildId: 1, day: 1, part: 1 }, { unique: true });
export const OrderAggregate = mongoose.model<OrderAggregateDocument>('OrderAggregate', OrderAggregateSchema);

/** Which build of an account's aggregates readers use. A build is complete when this document names it. */
export interface OrderAggregateMetaDocument { accountId: string; buildId: string; schemaVersion: number; builtAt: Date; days: number; rebuildingSince?: Date | null }
const OrderAggregateMetaSchema = new Schema<OrderAggregateMetaDocument>({
    accountId: { type: String, required: true },
    buildId: { type: String, required: true },
    schemaVersion: { type: Number, required: true },
    builtAt: { type: Date, required: true },
    days: { type: Number, required: true },
    /** Set when a full rebuild starts and cleared when it flips the meta. While it is recent, a refresh never deletes a mark (the rebuild may
     *  have read that day before the write the mark stands for). */
    rebuildingSince: { type: Date, default: null },
}, { collection: 'order_aggregate_meta' });
OrderAggregateMetaSchema.index({ accountId: 1 }, { unique: true });
export const OrderAggregateMeta = mongoose.model<OrderAggregateMetaDocument>('OrderAggregateMeta', OrderAggregateMetaSchema);

/** "This day changed after its bucket was written." `seq` counts the writes; a refresh deletes the mark only if `seq` is unchanged. */
export interface OrderAggregateDirtyDocument { accountId: string; day: string; seq: number; markedAt: Date }
const OrderAggregateDirtySchema = new Schema<OrderAggregateDirtyDocument>({
    accountId: { type: String, required: true },
    day: { type: String, required: true },
    seq: { type: Number, required: true },
    markedAt: { type: Date, required: true },
}, { collection: 'order_aggregate_dirty' });
OrderAggregateDirtySchema.index({ accountId: 1, day: 1 }, { unique: true });
export const OrderAggregateDirty = mongoose.model<OrderAggregateDirtyDocument>('OrderAggregateDirty', OrderAggregateDirtySchema);
