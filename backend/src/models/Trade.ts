import mongoose, { Schema, Document } from 'mongoose';
import { EnrichedTrade } from '../types';

export interface EnrichedTradeDocument extends Omit<EnrichedTrade, 'tradeId' | 'orderId'>, Document {
    tradeId: string;
    orderId: string;
    note?: string;
    /** M1 measurement v2, written by ml-service/measure/service.py. */
    measurement?: Record<string, unknown> | null;
    accountId: string;
    dataSource: 'synthetic-demo' | 'real-user';
}

const TradeSchema = new Schema<EnrichedTradeDocument>(
    {
        userId: { type: String, required: true, index: true },
        accountId: { type: String, required: true, index: true },
        dataSource: { type: String, enum: ['synthetic-demo', 'real-user'], required: true, immutable: true, index: true },
        exchange: { type: String, enum: ['binance', 'bybit', 'okx'], required: true },
        symbol: { type: String, required: true },
        tradeId: { type: String, required: true },
        orderId: { type: String, required: true },
        side: { type: String, enum: ['BUY', 'SELL'], required: true },
        orderType: { type: String, enum: ['MARKET', 'LIMIT', 'UNKNOWN'], required: true },
        isMaker: { type: Boolean, required: true },
        executionPrice: { type: Number, required: true },
        quantity: { type: Number, required: true },
        notional: { type: Number, required: true },
        fee: { type: Number, required: true },
        feeAsset: { type: String, required: true },
        // F-10: fee converted to USD at ingest (see scoring/fees.ts)
        feeUsd: { type: Number },
        executedAt: { type: Date, required: true },

        // Market Snapshot (optional)
        arrivalPriceProxy: { type: Number },
        vwap5min: { type: Number },
        bidAtExecution: { type: Number },
        askAtExecution: { type: Number },
        spreadBps: { type: Number },

        // 4a markout/spread enrichment (owner: ml-service/scripts/backfill_markouts.py). Never overwrites spreadBps.
        spreadEstimates: { type: Schema.Types.Mixed },
        halfSpreadBps: { type: Number },
        postPrices: { type: Schema.Types.Mixed },
        markoutVersion: { type: Number },

        // Trade Metrics (optional)
        arrivalSlippageBps: { type: Number },
        vwapSlippageBps: { type: Number },
        spreadCostUSD: { type: Number },
        feeDragBps: { type: Number },
        liquidityWindow: { type: String, enum: ['HIGH', 'MEDIUM', 'LOW'] },

        // Trade Scores (optional)
        slippageScore: { type: Number },
        feeScore: { type: Number },
        timingScore: { type: Number },
        exchangeScore: { type: Number },
        fillScore: { type: Number },
        fillGrade: { type: String, enum: ['A', 'B', 'C', 'D', 'F'] },
        
        // Whale Correlation (optional)
        whaleNetPressure: { type: Number },
        whalePressure: { type: Number },
        whaleAdverseScore: { type: Number },
        whaleAdverse: { type: Boolean },
        whaleEventCount: { type: Number },
        whaleNearestS: { type: Number },
        whaleLargestNotional: { type: Number },
        whaleTopEvent: {
            side: { type: String, enum: ['BUY', 'SELL'] },
            notional: { type: Number },
            secondsFromTrade: { type: Number }
        },
        whaleEnrichedAt: { type: Date },
        // M1 measurement v2 (owner: ml-service/measure/service.py; shape: measure/enrich_fill.py). Read-only here.
        measurement: { type: Schema.Types.Mixed },
        // User Annotations
        note: { type: String, default: '', maxlength: 500 },
    },
    {
        timestamps: true,
    }
);

// Unique on { userId, exchange, symbol, tradeId }. Binance spot trade ids are per symbol, so the symbol is part
// of the key (Bybit/OKX ids are globally unique but use the same key for consistency).
// Existing deployments: run scripts/migrateTradeIndex.ts to swap the old 3-field index.
TradeSchema.index({ userId: 1, exchange: 1, symbol: 1, tradeId: 1 }, { unique: true });

// Basic index on (userId, symbol, executedAt) mentioned in step 14
TradeSchema.index({ userId: 1, symbol: 1, executedAt: 1 });

// Performance lab (B3, docs/PERFORMANCE.md). The fills page sorts an account's fills newest first: this index serves the filter, the sort and the
// cursor (executedAt, then _id as the tie-break) without an in-memory SORT. Before: IXSCAN(accountId_1) examined every fill of the account.
TradeSchema.index({ accountId: 1, executedAt: -1, _id: -1 });
// The fills of a set of orders (a windowed summary reads the fills of the orders placed in the window).
TradeSchema.index({ accountId: 1, orderId: 1 });

export const Trade = mongoose.model<EnrichedTradeDocument>('Trade', TradeSchema);
