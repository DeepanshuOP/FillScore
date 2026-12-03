import mongoose, { Schema } from 'mongoose';

export type ViewPage = 'orders' | 'fills';

/** A saved view of the Orders or Fills page: a name for a set of filters and a period, owned by one account (server features 2, step 6). */
export interface SavedViewDocument {
    accountId: string;
    page: ViewPage;
    name: string;
    /** Only the page's filter and period parameters (services/savedViews.ts), as strings. Never an account, a token or a demo id. */
    params: Record<string, string>;
    createdAt: Date;
}

const SavedViewSchema = new Schema<SavedViewDocument>({
    accountId: { type: String, required: true },
    page: { type: String, enum: ['orders', 'fills'], required: true },
    name: { type: String, required: true },
    params: { type: Schema.Types.Mixed, required: true },
    createdAt: { type: Date, default: Date.now, required: true },
}, { collection: 'saved_views' });

SavedViewSchema.index({ accountId: 1, page: 1, name: 1 }, { unique: true });

export const SavedView = mongoose.model<SavedViewDocument>('SavedView', SavedViewSchema);
