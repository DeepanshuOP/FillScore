import { Router, Request, Response } from 'express';
import { syncAccountTrades } from '../services/SyncService';
import { MarketDataService } from '../services/MarketDataService';
import { Trade } from '../models/Trade';
import { Audit } from '../models/Audit';
import { computeAuditSummary, addSkip, skipReason, type SkippedTrades } from '../scoring/audit';
import { recordAuditSnapshot, getAuditHistory } from '../scoring/history';
import { hourSummary, describePeriod, describeWindow, buildCoach } from '../scoring/coach';
import { scoreTrade, scoreTiming, computeArrivalSlippageBps, computeFeeDragBps } from '../scoring/engine';
import { aggregateCostAttribution } from '../scoring/attribution';
import { tradeFeeUsd, FEE_USD_EXPR, computeFeeUsd } from '../scoring/fees';
import { ReportService } from '../services/ReportService';
import { summariseMarkouts, MarkoutTrade } from '../analytics/markouts';
import { descriptiveAudit, withComponentMeans } from '../services/auditText';
import { EnrichedTrade } from '../types';
import rateLimit from 'express-rate-limit';
import { resolveAccount, resolveDownloadAccount, VALID_DEMO_USERS } from '../middleware/resolveAccount';
import { ExchangeConnection } from '../models/ExchangeConnection';
import { requireAuth } from '../middleware/requireAuth';
import { signDownloadToken, DOWNLOAD_TOKEN_TTL_SECONDS } from '../utils/downloadToken';
import { INGEST_DAYS_BACK } from '../config/ingestion';
import { auditRunLimiter } from '../middleware/security';
import { ScoreV2 } from '../models/ScoreV2';
import { Order } from '../models/Order';
import { OrderMeasurement } from '../models/OrderMeasurement';
import { summaryFigures, summariseOrders } from '../services/orderSummary';
import { costByDay } from '../services/costByDay';
import { fillVsPublicCoverage, fillVsPublicOf, isDemoArtifact } from '../services/fillVsPublic';
import { parseWindow, selectWindow, windowEcho, previousOf, previousStatus, isClosed, monthsWithOrders } from '../services/window';
import { buildOrderLedger, orderCounts } from '../services/orderLedger';
import { buildMeasuredReport } from '../services/reportMeasured';
import { summariseTrades } from '../services/tradeSummary';
import { DEMO_V2_GRADES } from '../data/demoV2Grades';
import { buildShareCard } from '../services/shareCard';
import { afterCursor, decodeTradeCursor, encodeTradeCursor } from '../services/tradeCursor';
import { coveringRange, fillQuery, measurementQuery, orderIdsIn } from '../services/windowedReads';
import { callMlInternal, mlServiceSecret } from '../services/measureTrigger';
import {
    parseOrReject,
    runAuditQuerySchema,
    tradesQuerySchema,
    windowQuerySchema,
    ledgerPageSchema,
    exportQuerySchema,
    historyQuerySchema,
    downloadTokenBodySchema,
    noteBodySchema,
} from '../validation/schemas';

/** Per-trade score and metric fields written back to `trades` after scoring (F-01). */
export function perTradeFields(t: EnrichedTrade) {
    return {
        slippageScore: t.slippageScore,
        feeScore: t.feeScore,
        timingScore: t.timingScore,
        exchangeScore: t.exchangeScore,
        fillScore: t.fillScore,
        fillGrade: t.fillGrade,
        arrivalSlippageBps: computeArrivalSlippageBps(t.executionPrice, t.arrivalPriceProxy!, t.side),
        feeDragBps: t.notional > 0 ? computeFeeDragBps(tradeFeeUsd(t), t.notional) : undefined,
        liquidityWindow: scoreTiming(t.executedAt).window,
        ...(t.feeUsd != null ? { feeUsd: t.feeUsd } : {}),
    };
}

/** Every ingested trade was refused by the scorer; carries the disclosure so the route can show why. */
export class NoScorableTradesError extends Error {
    constructor(public skippedTrades: SkippedTrades) { super('no_scorable_trades'); }
}

export async function executeAuditPipeline(accountId: string) {
    const tradeDocs = await Trade.find({ accountId }).lean();

    const trades = tradeDocs.map(doc => {
        return {
            ...doc,
            executedAt: new Date(doc.executedAt),
        } as unknown as EnrichedTrade;
    });

    const validTrades: EnrichedTrade[] = [];
    let tradesScored = 0;
    const pipelineSkips: SkippedTrades = { count: 0, reasons: {} };
    for (const tData of trades) {
        try {
            const scores = scoreTrade(tData);
            tData.slippageScore = scores.slippageScore;
            tData.feeScore = scores.feeScore;
            tData.timingScore = scores.timingScore;
            tData.exchangeScore = scores.exchangeScore;
            tData.fillScore = scores.fillScore;
            tData.fillGrade = scores.fillGrade;
            validTrades.push(tData);
            tradesScored++;
        } catch (e) {
            addSkip(pipelineSkips, skipReason(e));   // disclosed in the audit; scoring unchanged
        }
    }

    if (validTrades.length === 0) {
        if (pipelineSkips.count > 0) throw new NoScorableTradesError(pipelineSkips);
        throw new Error('no_trades_found');
    }

    // F-10: a trade stored without feeUsd (price lookup failed at ingest) gets another try here.
    if (!VALID_DEMO_USERS.has(accountId)) {
        const marketData = new MarketDataService();
        for (const t of validTrades) {
            if (t.feeUsd != null) continue;
            try {
                t.feeUsd = await computeFeeUsd(t, (pair, ts) => marketData.fetchClosePrice(pair, ts));
            } catch (e: any) {
                console.error(`[Audit] feeUsd still unavailable for trade ${t.tradeId} (${t.feeAsset})`);
            }
        }
    }

    // F-01: persist the per-trade fields the readers query (analytics, coach, attribution, PDF,
    // trades list/export, exchange comparison, ml-service loader). Demo trades are locked seed data.
    if (!VALID_DEMO_USERS.has(accountId)) {
        await Trade.bulkWrite(validTrades.map(t => ({
            updateOne: {
                filter: { _id: (t as any)._id, accountId },
                update: { $set: perTradeFields(t) },
            },
        })), { ordered: false });
    }

    const summary = await computeAuditSummary(accountId, validTrades, pipelineSkips);

    const savedAudit = await Audit.findOneAndUpdate(
        { accountId },
        { 
            $set: { ...summary, accountId, updatedAt: new Date() },
            $setOnInsert: { dataSource: VALID_DEMO_USERS.has(accountId) ? 'synthetic-demo' : 'real-user' }
        },
        { new: true, upsert: true }
    );

    await recordAuditSnapshot(accountId, savedAudit.dataSource, savedAudit);

    return { savedAudit, tradesScored, totalIngested: trades.length };
}

export const auditRouter = Router();

/** The per-trade v1 fields (fillScore, arrival slippage, ...) exist for this account. The rebuilt demos (M2) have
 *  none: v1 enrichment needed invented arrival prices. Their v1-only views say so (decision 11, option A). */
const hasV1Trades = async (accountId: string): Promise<boolean> =>
    !!(await Trade.exists({ accountId, fillScore: { $exists: true, $ne: null } }));
/** The "not computed for this data" answers apply to demo accounts only. A real account whose trades are not yet
 *  enriched keeps its earlier behaviour (404 / empty), and is never described as a rebuilt demo (review 2026-11-13). */
const v1Flag = async (req: Request, accountId: string): Promise<boolean> => (req.isDemo ? hasV1Trades(accountId) : true);
const NOT_COMPUTED = 'not_computed_for_this_data';

const shareLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 100,
    message: { error: 'Too many requests for share cards. Try again later.' }
});

auditRouter.get('/', resolveAccount, async (req: Request, res: Response) => {
    try {
        const accountId = req.accountId!;
        const latestAudit = await Audit.findOne({ accountId }).sort({ createdAt: -1 });

        if (!latestAudit) {
            return res.status(404).json({ error: 'No audit found — run an audit first' });
        }

        return res.status(200).json(await withComponentMeans(await descriptiveAudit(latestAudit, accountId), accountId));
    } catch (error: any) {
        console.error('Error fetching audit:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

auditRouter.post('/run', auditRunLimiter, resolveAccount, async (req: Request, res: Response) => {
    try {
        const accountId = req.accountId!;
        const query = parseOrReject(runAuditQuerySchema, req.query, res);
        if (!query) return;
        const daysBack = query.daysBack ?? INGEST_DAYS_BACK;

        const isDemoUser = req.isDemo;
        const marketDataService = new MarketDataService();

        if (isDemoUser) {
            // DEMO USER FLOW: Skip user lookup, API key decryption and raw trade ingestion completely.
            // Move right to data enrichment formatting of seeded local trade docs.
            await marketDataService.enrichAllPendingTrades(accountId);
        } else {
            // STANDARD USER FLOW
            try {
                const report = await syncAccountTrades(accountId, daysBack);
                // Fail closed: if every connection was refused, do not grade stale data as if it were fresh.
                const total = await ExchangeConnection.countDocuments({ accountId });
                if (report.refused?.length && report.refused.length >= total) {
                    const r = report.refused[0];
                    const permission = r.reason !== 'network_error';
                    return res.status(permission ? 409 : 502).json({
                        error: r.reason, exchange: r.exchange, disable: r.disable ?? [], enable: r.enable ?? [], refused: report.refused,
                    });
                }
            } catch (e: any) {
                if (e.message === 'no_exchange_connections') {
                    return res.status(404).json({ error: 'No exchange connection found' });
                }
                throw e;
            }

            // 2. Enrich pending trades
            await marketDataService.enrichAllPendingTrades(accountId);
        }

        try {
            const { savedAudit } = await executeAuditPipeline(accountId);
            return res.status(200).json(savedAudit);
        } catch (e: any) {
            if (e instanceof NoScorableTradesError) {
                return res.status(422).json({ error: 'no_scorable_trades', skippedTrades: e.skippedTrades });
            }
            if (e.message === 'no_trades_found') {
                return res.status(400).json({ error: 'No scoreable trades found to audit.' });
            }
            throw e;
        }

    } catch (error: any) {
        console.error('Error generating audit:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

auditRouter.get('/score', resolveAccount, async (req: Request, res: Response) => {
    try {
        const accountId = req.accountId!;

        const latestAudit = await Audit.findOne({ accountId }).sort({ createdAt: -1 });

        if (!latestAudit) {
            return res.status(404).json({ error: 'No audit found for this user.' });
        }

        const body = await withComponentMeans(await descriptiveAudit(latestAudit, accountId), accountId);
        const v1Computed = await v1Flag(req, accountId);
        // A rebuilt demo: the stored audit describes the earlier trades, so the header figures come from the current ones.
        const current = v1Computed ? undefined : summariseTrades(
            await Trade.find({ accountId }, { notional: 1, isMaker: 1 }).lean(), await Order.countDocuments({ accountId }));
        return res.status(200).json({ ...body, v1Computed, ...(current ? { current } : {}) });

    } catch (error: any) {
        console.error('Error fetching score:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

/**
 * Scoring v2 ("measured"), beside v1 ("rule-based", /score). Read from `scores_v2`, written by the ml-service.
 * Demo accounts have no v2 score until M2 rebuilds them from real prints.
 */
const DEMO_V2 = { error: 'v2_not_available_for_demo', message: 'The measured score (v2) is not available for demo accounts yet. They are being rebuilt from real market prints.' };

auditRouter.get('/v2', resolveAccount, async (req: Request, res: Response) => {
    try {
        const accountId = req.accountId!;
        // A window (2026-12-03) is accepted and echoed, but the grade is NOT recomputed for it: a windowed grade would be a new
        // versioned score (I4). The answer says which scope the grade has and how many orders the window holds (a server count).
        const q = parseOrReject(windowQuerySchema, req.query, res);
        if (!q) return;
        const w = parseWindow(q);
        const windowed = async () => ({
            gradeScope: 'whole-history' as const, window: windowEcho(w),
            ...((w.from || w.to) ? { ordersInWindow: await Order.countDocuments({ accountId, createdAt: { ...(w.from ? { $gte: w.from } : {}), ...(w.to ? { $lt: w.to } : {}) } }) } : {}),
        });
        if (VALID_DEMO_USERS.has(accountId)) {
            // A rebuilt demo (M2) has orders; the old demo data had none. Until the rebuilt data is seeded, the grade
            // of data the dashboard does not show is never served.
            const g = (DEMO_V2_GRADES as Record<string, any>)[accountId];
            if (!g || !(await Order.exists({ accountId }))) return res.status(404).json(DEMO_V2);
            return res.status(200).json({
                ...(await windowed()),
                label: 'v2 (measured)', scoringVersion: g.scoringVersion, versionFileSha256: g.versionFileSha256,
                measureVersion: g.measureVersion, integrityHash: g.integrityHash, computedAt: null, result: g.result,
                costVsExpected: g.costVsExpected,     // beside the grade (M3 §2); not part of it and not in its hash
                demo: { dataSource: 'synthetic-demo', basis: 'offline build (ml-service/scripts/build_demo_v2.py): real January 2024 prints, synthetic trading behaviour' },
            });
        }
        const s = await ScoreV2.findOne({ accountId }).sort({ computedAt: -1 }).lean();
        if (!s) return res.status(404).json({ error: 'no_v2_score', message: 'No measured score yet. It is computed after your trades are synced and measured.' });
        return res.status(200).json({
            ...(await windowed()),
            label: 'v2 (measured)', scoringVersion: s.scoringVersion, versionFileSha256: s.versionFileSha256,
            measureVersion: s.measureVersion, integrityHash: s.integrityHash, computedAt: s.computedAt, result: s.result,
            ...(s.costVsExpected ? { costVsExpected: s.costVsExpected } : {}),   // beside the grade; not in its hash
        });
    } catch (error: any) {
        console.error('Error fetching v2 score:', error?.name);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

/**
 * Measured order views (decision 11): how orders ended, resting time of limit orders, implementation shortfall
 * and the cost of unfilled orders. Statistics only, over `orders` and `order_measurements` (summariseOrders).
 */
auditRouter.get('/orders-summary', resolveAccount, async (req: Request, res: Response) => {
    try {
        const accountId = req.accountId!;
        const q = parseOrReject(windowQuerySchema, req.query, res);
        if (!q) return;
        const w = parseWindow(q);
        const orders = await Order.find({ accountId }).lean();
        if (orders.length === 0) return res.status(200).json({ available: false, reason: 'no_orders' });
        // Only what the window (and, when compared, the window before it) can select, and only the measurement fields the figures read
        // (not marketDataRefs or expectedCost, the large parts); selectWindow below still makes the exact cut (services/windowedReads.ts, B3).
        const range = coveringRange(w, q.compare === 'previous');
        const ids = orderIdsIn(orders as any[], range);
        const [measurements, fills] = await Promise.all([
            OrderMeasurement.find(measurementQuery(accountId, range, ids), SUMMARY_MEASUREMENT_FIELDS).lean(),
            Trade.find(fillQuery(accountId, range, ids), LEDGER_FILL_FIELDS).lean(),
        ]);
        // The figures (summaryFigures, orderSummary.ts): counts (the function the orders ledger also returns, so the overview and
        // the ledger agree), byType (design v3 fixes B2), unfilledCost (v3.1 fixes A1: cost, not paid) and the cost strip (v3.1 F1).
        // A window (2026-12-03) selects orders by placement time; the previous window is computed the same way by the server.
        const cur = selectWindow(orders as any[], fills as any[], measurements as any[], w);
        const echo = windowEcho(w);
        if (cur.orders.length === 0) return res.status(200).json({ available: false, reason: 'no_orders_in_window', window: echo });
        const body: Record<string, unknown> = { available: true, ...summaryFigures(cur.orders as any, cur.fills, cur.measurements as any), window: echo };
        if (q.compare === 'previous' && isClosed(w)) {
            const prevW = previousOf(w);
            const status = previousStatus(orders as any[], w);
            body.previous = status.available
                ? { window: windowEcho(prevW), ...status,
                    figures: (() => { const p = selectWindow(orders as any[], fills as any[], measurements as any[], prevW);
                        return summaryFigures(p.orders as any, p.fills, p.measurements as any); })() }
                : { window: windowEcho(prevW), ...status };
        }
        return res.status(200).json(body);
    } catch (error: any) {
        console.error('Error fetching orders summary:', error?.name);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

/**
 * Cost per UTC day (orders of 2026-12-03, step 3): per day the orders, total cost, fees, unfilled (modelled) and execution, summed on
 * the server (costByDay.ts). Same from/to/compare as the orders summary: a closed window lists every day in it with its index, and
 * `previous` lists the window before it day by day (or says why it cannot).
 */
auditRouter.get('/cost-by-day', resolveAccount, async (req: Request, res: Response) => {
    try {
        const accountId = req.accountId!;
        const q = parseOrReject(windowQuerySchema, req.query, res);
        if (!q) return;
        const w = parseWindow(q);
        const range = coveringRange(w, q.compare === 'previous');
        const orders = await Order.find({ accountId }, { exchange: 1, symbol: 1, orderId: 1, type: 1, status: 1, origQty: 1, executedQty: 1, createdAt: 1 }).lean();
        const ids = orderIdsIn(orders as any[], range);
        const [measurements] = await Promise.all([
            OrderMeasurement.find(measurementQuery(accountId, range, ids), { exchange: 1, symbol: 1, orderId: 1, 'shortfall.totalBps': 1, 'shortfall.feesBps': 1, 'shortfall.intendedNotional': 1, unmeasuredReason: 1 }).lean(),
        ]);
        if (orders.length === 0) return res.status(200).json({ available: false, reason: 'no_orders' });
        const echo = windowEcho(w);
        const cur = selectWindow(orders as any[], [], measurements as any[], w);
        if (echo && cur.orders.length === 0) return res.status(200).json({ available: false, reason: 'no_orders_in_window', window: echo });
        const body: Record<string, unknown> = { available: true, window: echo, days: costByDay(cur.orders as any, cur.measurements as any, isClosed(w) ? w : null) };
        if (q.compare === 'previous' && isClosed(w)) {
            const prevW = previousOf(w);
            const status = previousStatus(orders as any[], w);
            const p = selectWindow(orders as any[], [], measurements as any[], prevW);
            body.previous = { window: windowEcho(prevW), ...status, ...(status.available ? { days: costByDay(p.orders as any, p.measurements as any, prevW) } : {}) };
        }
        return res.status(200).json(body);
    } catch (error: any) {
        console.error('Error fetching cost by day:', error?.name);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

/** The UTC months in which the account placed orders, with the count in each (the period picker's list; windowing step 2). */
auditRouter.get('/order-months', resolveAccount, async (req: Request, res: Response) => {
    try {
        const orders = await Order.find({ accountId: req.accountId! }, { createdAt: 1 }).lean();
        return res.status(200).json({ months: monthsWithOrders(orders as any[]) });
    } catch (error: any) {
        console.error('Error fetching order months:', error?.name);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

/** What the order summary reads of a measurement: the key, the shortfall and the reason it has none (B3: the rest, such as marketDataRefs, is large). */
const SUMMARY_MEASUREMENT_FIELDS = { exchange: 1, symbol: 1, orderId: 1, shortfall: 1, unmeasuredReason: 1 };
const LEDGER_FILL_FIELDS = { exchange: 1, tradeId: 1, symbol: 1, orderId: 1, side: 1, orderType: 1, quantity: 1, executionPrice: 1, notional: 1, feeUsd: 1, isMaker: 1, executedAt: 1 };

/**
 * The orders ledger (design v3 fixes A1): every stored order, filled or not, with its fills summed on the server, and
 * the counts the overview also reads. Computed on read from `orders` and `trades` (orderLedger.ts).
 */
auditRouter.get('/orders-ledger', resolveAccount, async (req: Request, res: Response) => {
    try {
        const accountId = req.accountId!;
        const q = parseOrReject(windowQuerySchema, req.query, res);
        if (!q) return;
        const w = parseWindow(q);
        // Optional paging (B3): `limit` (1 to 500) returns one page of rows and a `nextCursor`; without it every row, as before.
        const pg = parseOrReject(ledgerPageSchema, req.query, res);
        if (!pg) return;
        const range = coveringRange(w, q.compare === 'previous');
        const allOrders = await Order.find({ accountId }, { exchange: 1, symbol: 1, orderId: 1, type: 1, side: 1, status: 1, createdAt: 1, origQty: 1, executedQty: 1 }).lean();
        const ids = orderIdsIn(allOrders as any[], range);
        const [allFills, allMeasurements] = await Promise.all([
            Trade.find(fillQuery(accountId, range, ids), LEDGER_FILL_FIELDS).lean(),
            // B1: each order's total cost, from the stored measurement (the receipt's formula)
            OrderMeasurement.find(measurementQuery(accountId, range, ids), { exchange: 1, symbol: 1, orderId: 1, 'shortfall.totalBps': 1, 'shortfall.intendedNotional': 1, unmeasuredReason: 1 }).lean(),
        ]);
        // (the fills read above are only those the window can select, so "no fills at all" asks the account, not that subset)
        if (allOrders.length === 0 && !(await Trade.exists({ accountId }))) return res.status(200).json({ available: false, reason: 'no_orders' });
        const { orders, fills, measurements } = selectWindow(allOrders as any[], allFills as any[], allMeasurements as any[], w);
        const echo = windowEcho(w);
        if (echo && orders.length === 0 && fills.length === 0) return res.status(200).json({ available: false, reason: 'no_orders_in_window', window: echo });
        const ledger = buildOrderLedger(orders as any, fills as any, measurements as any);
        let pageFields: Record<string, unknown> = {};
        if (pg.limit !== undefined) {
            const start = pg.cursor === undefined ? 0 : ledger.orders.findIndex((r) => r.key === pg.cursor) + 1;
            if (pg.cursor !== undefined && start === 0) return res.status(400).json({ error: 'invalid_cursor' });
            const rows = ledger.orders.slice(start, start + pg.limit);
            pageFields = { orders: rows, nextCursor: start + pg.limit < ledger.orders.length ? rows[rows.length - 1].key : null };
        }
        const body: Record<string, unknown> = { available: true, ...ledger, ...pageFields, window: echo };
        if (q.compare === 'previous' && isClosed(w)) {
            // the previous window's figures are its counts (the rows are not served: nothing reads them)
            const prevW = previousOf(w);
            const status = previousStatus(allOrders as any[], w);
            const p = selectWindow(allOrders as any[], allFills as any[], allMeasurements as any[], prevW);
            body.previous = { window: windowEcho(prevW), ...status, ...(status.available ? { counts: orderCounts(p.orders as any, p.fills as any) } : {}) };
        }
        return res.status(200).json(body);
    } catch (error: any) {
        console.error('Error fetching orders ledger:', error?.name);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

const verifyLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 30, message: { error: 'Too many verification requests. Try again later.' } });

auditRouter.get('/verify', verifyLimiter, resolveAccount, async (req: Request, res: Response) => {
    const accountId = req.accountId!;
    if (VALID_DEMO_USERS.has(accountId)) return res.status(404).json(DEMO_V2);
    try {
        const r = await callMlInternal('/internal/verify-v2', accountId, { baseUrl: process.env.ML_SERVICE_URL, secret: mlServiceSecret() });
        if (r.status === 404) return res.status(404).json({ error: 'no_v2_score' });
        if (!r.ok) return res.status(503).json({ error: 'verification_unavailable' });
        const b = await r.json() as { match: boolean; storedHash: string; recomputedHash: string; scoringVersion: string };
        return res.status(200).json({ match: !!b.match, storedHash: b.storedHash, recomputedHash: b.recomputedHash, scoringVersion: b.scoringVersion });
    } catch (e: any) {
        console.error('[verify] ml-service unavailable:', e?.message === 'ml_not_configured' ? 'not configured' : e?.name);
        return res.status(503).json({ error: 'verification_unavailable' });
    }
});

auditRouter.get('/history', resolveAccount, async (req: Request, res: Response) => {
    try {
        const query = parseOrReject(historyQuerySchema, req.query, res);
        if (!query) return;
        const points = await getAuditHistory(req.accountId!, query.limit);
        return res.status(200).json({ points });
    } catch (error) {
        console.error('Error fetching audit history:', error);
        return res.status(500).json({ error: 'Failed to fetch history' });
    }
});

auditRouter.post('/download-token', requireAuth, (req: Request, res: Response) => {
    const body = parseOrReject(downloadTokenBodySchema, req.body, res);
    if (!body) return;
    return res.status(200).json({
        token: signDownloadToken(req.userId!, body.kind),
        expiresInSeconds: DOWNLOAD_TOKEN_TTL_SECONDS,
    });
});

auditRouter.get('/report', resolveDownloadAccount('report'), async (req: Request, res: Response) => {
    try {
        const accountId = req.accountId!;

        const latestAudit = await Audit.findOne({ accountId }).sort({ createdAt: -1 });
        if (!latestAudit) {
            return res.status(404).json({ error: 'No audit found for this user.' });
        }

        const tradeDocs = await Trade.find({ accountId, fillScore: { $exists: true, $ne: null } }).lean();
        const trades = tradeDocs.map(doc => ({ ...doc, executedAt: new Date(doc.executedAt) } as unknown as EnrichedTrade));
        
        const attribution = trades.length > 0 ? aggregateCostAttribution(trades) : null;
        
        const worstTrades = await Trade.find({ accountId, fillScore: { $exists: true, $ne: null } })
            .sort({ fillScore: 1 })
            .limit(10)
            .lean();

        // Fetch exchange comparison data (same pipeline as /analytics/exchange-comparison)
        const exchPipeline: any[] = [
            { $match: { accountId } },
            {
                $group: {
                    _id: '$exchange',
                    avgFillScore: { $avg: '$fillScore' },
                    totalNotional: { $sum: '$notional' },
                    tradeCount: { $sum: 1 },
                    makerCount: { $sum: { $cond: [{ $eq: ['$isMaker', true] }, 1, 0] } },
                    avgSlippageBps: { $avg: '$arrivalSlippageBps' },
                    avgFeeDragBps: { $avg: { $multiply: [{ $divide: [FEE_USD_EXPR, '$notional'] }, 10000] } }
                }
            },
            {
                $project: {
                    exchange: '$_id', _id: 0,
                    avgFillScore: 1, totalNotional: 1, tradeCount: 1,
                    makerRatio: { $divide: ['$makerCount', '$tradeCount'] },
                    avgSlippageBps: 1, avgFeeDragBps: 1
                }
            },
            { $sort: { avgFillScore: -1 } }
        ];
        const exchanges = await Trade.aggregate(exchPipeline);

        let comparisonData = null;
        if (exchanges.length > 1) {
            const bestExchange = exchanges[0].exchange;
            const worstExchange = exchanges[exchanges.length - 1].exchange;
            const venueAlphaBps = Math.abs(exchanges[0].avgSlippageBps - exchanges[exchanges.length - 1].avgSlippageBps);

            const symPipeline: any[] = [
                { $match: { accountId } },
                { $group: { _id: { symbol: '$symbol', exchange: '$exchange' }, avgScore: { $avg: '$fillScore' } } },
                { $group: { _id: '$_id.symbol', scores: { $push: { exchange: '$_id.exchange', score: '$avgScore' } } } }
            ];
            const symbolData = await Trade.aggregate(symPipeline);
            const perSymbolRanking = symbolData.map((s: any) => {
                const scoresByExchange: Record<string, number> = {};
                let bestEx = ''; let highestScore = -Infinity;
                s.scores.forEach((item: any) => {
                    scoresByExchange[item.exchange] = Math.round(item.score);
                    if (item.score > highestScore) { highestScore = item.score; bestEx = item.exchange; }
                });
                return { symbol: s._id, bestExchange: bestEx, scoresByExchange };
            });

            comparisonData = { exchanges, bestExchange, worstExchange, venueAlphaBps, perSymbolRanking };
        }

        const reportAudit = await descriptiveAudit(latestAudit, accountId);
        if (!(await v1Flag(req, accountId))) {
            reportAudit.current = summariseTrades(await Trade.find({ accountId }, { notional: 1, isMaker: 1 }).lean(), await Order.countDocuments({ accountId }));
            // The rows and totals of the report come from the current data (v2 components, order shortfall); the v1 audit
            // is only the published grade of the earlier data and is labelled so (reportMeasured.ts).
            const orders = await Order.find({ accountId }).lean();
            const demoGrade = (DEMO_V2_GRADES as Record<string, any>)[accountId];
            reportAudit.measured = buildMeasuredReport({
                v2: orders.length > 0 && demoGrade ? { scoringVersion: demoGrade.scoringVersion, result: demoGrade.result } : null,
                orders: orders.length > 0 ? summariseOrders(orders as any, (await OrderMeasurement.find({ accountId }).lean()) as any) : null,
                demo: !!req.isDemo,
                v1: { grade: latestAudit.fillGrade, score: latestAudit.avgFillScore },
            });
        }
        const doc = ReportService.generateReport(reportAudit, attribution, worstTrades, comparisonData);
        
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="fillscore-audit-${accountId}-${new Date().toISOString().split('T')[0]}.pdf"`);
        
        doc.pipe(res);
    } catch (error: any) {
        console.error('Error generating report:', error);
        return res.status(500).json({ error: 'Failed to generate report' });
    }
});

auditRouter.get('/share/:userId', shareLimiter, async (req: Request, res: Response) => {
    try {
        const userId = req.params.userId;
        if (!userId) {
            return res.status(400).json({ error: 'Missing userId parameter' });
        }

        if (!VALID_DEMO_USERS.has(userId)) {
            return res.status(404).json({ error: 'This score card is no longer available.' });
        }

        const latestAudit = await Audit.findOne({ accountId: userId }).sort({ createdAt: -1 });
        if (!latestAudit) {
            return res.status(404).json({ error: 'This score card is no longer available.' });
        }

        const startStr = latestAudit.period?.start ? new Date(latestAudit.period.start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
        const endStr = latestAudit.period?.end ? new Date(latestAudit.period.end).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
        const periodStr = startStr && endStr ? `${startStr} - ${endStr}` : 'All Time';

        let exStr = (latestAudit.exchange || 'ALL').toUpperCase();
        if (exStr === 'MULTI') exStr = 'MULTI';

        // One served source for the card, its title, its image and its share text (live-site fixes, step 2): the measured (v2) grade as the
        // /v2 route serves it for a demo (only once its rebuilt orders exist), the locked v1 value as stored, and the counts from the
        // order and trade collections (the stored audit's own trade count described earlier trades). Unrounded: the browser formats.
        const [orders, fillDocs] = await Promise.all([
            Order.countDocuments({ accountId: userId }),
            Trade.find({ accountId: userId }, { isMaker: 1 }).lean(),
        ]);
        const g = (DEMO_V2_GRADES as Record<string, any>)[userId];
        const v2 = g && orders > 0 ? { grade: g.result.grade ?? null, composite: g.result.composite ?? null, scoringVersion: g.scoringVersion } : null;
        const card = buildShareCard({
            audit: latestAudit, v2, orders, fills: fillDocs.length,
            makerRatio: fillDocs.length > 0 ? fillDocs.filter(t => t.isMaker).length / fillDocs.length : null,
        });
        return res.status(200).json({ ...card, period: periodStr, exchange: exStr, dataSource: 'synthetic-demo' });

    } catch (error: any) {
        console.error('Error fetching share card:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

auditRouter.get('/trades/export', resolveDownloadAccount('export'), async (req, res) => {
  try {
    const filters = parseOrReject(exportQuerySchema, req.query, res);
    if (!filters) return;
    const { exchange, symbol } = filters;
    const accountId = req.accountId!;

    const query: Record<string, unknown> = { accountId };
    if (exchange && exchange !== 'multi' && exchange !== 'all') {
      query.exchange = exchange;
    }
    if (symbol && symbol !== 'ALL') {
      query.symbol = symbol;
    }

    const trades = await Trade.find(query).sort({ executedAt: -1 }).lean();
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="fillscore-trades-${accountId}-${new Date().toISOString().split('T')[0]}.csv"`);

    if (trades.length === 0) {
      return res.send('Trade ID,Date,Time (UTC),Symbol,Exchange,Side,Order Type,Notional (USD),Price,Fee (USD),Slippage (bps),Fill Score,Grade,Arrival Price,VWAP 5min,Spread (bps)\n# No trades found for this user\n');
    }

    const header = 'Trade ID,Date,Time (UTC),Symbol,Exchange,Side,Order Type,Notional (USD),Price,Fee (USD),Slippage (bps),Fill Score,Grade,Arrival Price,VWAP 5min,Spread (bps)\n';
    const rows = trades.map((t: any) => {
      const dt = new Date(t.executedAt);
      const dateStr = dt.toISOString().split('T')[0];
      const timeStr = dt.toISOString().split('T')[1].substring(0, 8);
      const ex = (t.exchange || '').toUpperCase();
      const side = (t.side || '').toUpperCase();
      const orderType = t.isMaker ? 'MAKER' : 'TAKER';
      const notional = t.notionalValue ?? t.notional ?? 0;
      const price = t.executionPrice ?? t.price ?? 0;
      const fee = t.feePaid ?? tradeFeeUsd(t);
      const slippage = t.arrivalSlippageBps ?? '';        // a value that was not computed is an empty cell, never 0
      const fillScore = t.fillScore ?? '';
      const grade = t.fillGrade ?? '';
      const arrival = t.arrivalPriceProxy ?? '';
      const vwap = t.vwap5min ?? '';
      const spread = t.spreadBps ?? '';
      
      return `${t.tradeId || t._id},${dateStr},${timeStr},${t.symbol},${ex},${side},${orderType},${notional},${price},${fee},${slippage},${fillScore},${grade},${arrival},${vwap},${spread}`;
    });

    return res.send(header + rows.join('\n'));
  } catch (err) {
    console.error('GET /trades/export error:', err);
    return res.status(500).json({ error: 'Failed to export trades' });
  }
});

auditRouter.get('/trades', resolveAccount, async (req, res) => {
  try {
    const filters = parseOrReject(tradesQuerySchema, req.query, res);
    if (!filters) return;
    const { symbol, side, grade, page: pageNum, limit: limitNum, cursor } = filters;
    const after = cursor === undefined ? null : decodeTradeCursor(cursor);
    if (cursor !== undefined && !after) return res.status(400).json({ error: 'invalid_cursor' });
    const w = parseWindow(filters);

    const accountId = req.accountId!;

    const query: Record<string, unknown> = {
      accountId
    };
    // A window filters fills by their own execution time (the orders views select by placement time): start inclusive, end exclusive.
    if (w.from || w.to) query.executedAt = { ...(w.from ? { $gte: w.from } : {}), ...(w.to ? { $lt: w.to } : {}) };

    if (symbol && symbol !== 'ALL') 
      query.symbol = symbol;
    if (side && side !== 'ALL') 
      query.side = side;
    if (grade && grade !== 'ALL') 
      query.fillGrade = grade;

    // One more row than the page holds says whether a next page exists (and gives the cursor its row). Sorted newest first with _id as the
    // tie-break, so the order is total and `accountId_1_executedAt_-1__id_-1` serves the filter, the sort and the cursor (B3).
    const pageQuery = after ? { ...query, $and: [afterCursor(after)] } : query;
    const [total, fetched] = await Promise.all([
      Trade.countDocuments(query),
      Trade.find(pageQuery)
        .sort({ executedAt: -1, _id: -1 })
        .skip(after ? 0 : (pageNum - 1) * limitNum)
        .limit(limitNum + 1)
        .lean(),
    ]);
    const trades = fetched.slice(0, limitNum);
    const nextCursor = fetched.length > limitNum ? encodeTradeCursor((trades[trades.length - 1] as any).executedAt, (trades[trades.length - 1] as any)._id) : null;

    const formattedTrades = trades.map((t: any) => ({
      ...t,
      notionalValue: t.notionalValue ?? t.notional,
      feePaid: t.feePaid ?? tradeFeeUsd(t),
      slippageBps: t.slippageBps ?? t.arrivalSlippageBps ?? t.vwapSlippageBps ?? null,   // null = not computed, never 0
      fillVsPublic: fillVsPublicOf(accountId, t)   // against the public trades: a stored value or a reason, never 0 (step 4)
    }));

    // Over every fill the query selects (not only this page): how many have a value against the public trades.
    // A demo's value comes from the committed artifact, so it is read per fill (a demo holds a few hundred). A real account's value is the
    // stored `measurement.fillVsPublic.bps`: covered = the fills whose value is a finite number (exactly 0 is a value; null, missing and NaN
    // are not: the same rule as fillVsPublicOf), counted in the database instead of reading every fill into the server (B3: 100,000 fills
    // took about 3 s of the page's time).
    let fillVsPublicCoverageOf: { fills: number; covered: number; lowerBound?: boolean };
    if (isDemoArtifact(accountId)) {
      const forCoverage = await Trade.find(query, { tradeId: 1, side: 1, 'measurement.fillVsPublic': 1, 'measurement.unmeasuredReason': 1, 'measurement.version': 1 }).lean();
      // A demo's stored prints are a cut (the 60 nearest each order), so its count is a lower bound and says so (`lowerBound`).
      fillVsPublicCoverageOf = { ...fillVsPublicCoverage(forCoverage.map((t: any) => fillVsPublicOf(accountId, t))), lowerBound: true };
    } else {
      const covered = await Trade.countDocuments({ ...query, 'measurement.fillVsPublic.bps': { $gt: -Infinity, $lt: Infinity } });
      fillVsPublicCoverageOf = { fills: total, covered };
    }

    // With a window, the figures of every fill in it (not only this page), summed on the server: the Fills cards read them. `orders` is
    // the number of distinct orders those fills belong to (a fill without an order id counts as its own).
    let windowFigures: ReturnType<typeof summariseTrades> | undefined;
    if (w.from || w.to) {
      const inWin = await Trade.find({ accountId, executedAt: query.executedAt as { $gte?: Date; $lt?: Date } }, { notional: 1, isMaker: 1, exchange: 1, symbol: 1, orderId: 1, tradeId: 1 }).lean();
      const orderKeys = new Set(inWin.map((f: any) => (f.orderId ? `${f.exchange}|${f.symbol}|${f.orderId}` : `trade|${f.exchange}|${f.symbol}|${f.tradeId}`)));
      windowFigures = summariseTrades(inWin as any, orderKeys.size);
    }

    return res.json({
      v1Computed: await v1Flag(req, accountId),
      window: windowEcho(w),
      ...(windowFigures ? { windowFigures } : {}),
      fillVsPublicCoverage: fillVsPublicCoverageOf,
      trades: formattedTrades,
      total,
      page: after ? null : pageNum,   // a cursor page has no page number
      pages: Math.ceil(total / limitNum),
      nextCursor
    });
  } catch (err) {
    console.error('GET /trades error:', err);
    return res.status(500).json({ 
      error: 'Failed to fetch trades' 
    });
  }
});

auditRouter.patch('/trades/:tradeId/note', shareLimiter, resolveAccount, async (req, res) => {
  try {
    const { tradeId } = req.params;
    const body = parseOrReject(noteBodySchema, req.body, res);
    if (!body) return;
    const accountId = req.accountId!;

    const trimmedNote = body.note;

    if (!body.symbol && (await Trade.countDocuments({ tradeId, accountId })) > 1) {
      return res.status(409).json({ error: 'ambiguous_trade', message: 'This trade id exists on more than one symbol; send the symbol.' });
    }

    const trade = await Trade.findOneAndUpdate(
      { tradeId, accountId, ...(body.symbol ? { symbol: body.symbol } : {}) },
      { $set: { note: trimmedNote } },
      { new: true }
    );

    if (!trade) {
      return res.status(403).json({ error: 'Forbidden or trade not found' });
    }

    return res.json({ tradeId: trade.tradeId, note: trade.note });
  } catch (err) {
    console.error('PATCH /trades/:tradeId/note error:', err);
    return res.status(500).json({ error: 'Failed to update note' });
  }
});

auditRouter.get('/analytics', resolveAccount, async (req, res) => {
  try {
    const accountId = req.accountId!;

    const trades = await Trade.find({ 
      accountId,
      fillScore: { $exists: true, $ne: null }
    }).lean()

    if (!trades.length) {
      const total = await Trade.countDocuments({ accountId })
      if (req.isDemo && total > 0) return res.status(200).json({ notComputed: true, reason: NOT_COMPUTED, totalTrades: total })
      return res.status(404).json({ error: 'No trades found' })
    }

    // 1. Heatmap: 24 hours × 7 days grid
    // dayOfWeek: 0=Sun, 1=Mon ... 6=Sat
    const heatmap: Record<string, {
      count: number, totalScore: number
    }> = {}
    
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        heatmap[`${d}-${h}`] = { 
          count: 0, totalScore: 0 
        }
      }
    }
    
    trades.forEach(t => {
      const dt = new Date(t.executedAt)
      let day = dt.getUTCDay()
      // Adjust if we want monday=0 but getUTCDay: sun=0
      const key = `${day}-${dt.getUTCHours()}`
      if (heatmap[key]) {
        heatmap[key].count++
        heatmap[key].totalScore += t.fillScore ?? 0
      }
    })

    const heatmapData = Object.entries(heatmap).map(
      ([key, val]) => {
        const [day, hour] = key.split('-').map(Number)
        return {
          day, hour,
          count: val.count,
          avgScore: val.count > 0
            ? Math.round(val.totalScore / val.count)
            : 0
        }
      }
    )

    // 2. Symbol breakdown
    const symbolMap: Record<string, {
      count: number
      totalScore: number
      totalNotional: number
      totalFees: number
      makerCount: number
    }> = {}

    trades.forEach(t => {
      if (!symbolMap[t.symbol]) {
        symbolMap[t.symbol] = {
          count: 0, totalScore: 0,
          totalNotional: 0, totalFees: 0,
          makerCount: 0
        }
      }
      symbolMap[t.symbol].count++
      symbolMap[t.symbol].totalScore += t.fillScore ?? 0
      symbolMap[t.symbol].totalNotional += 
        (t as any).notionalValue ?? t.notional ?? 0
      symbolMap[t.symbol].totalFees += 
        (t as any).feePaid ?? tradeFeeUsd(t)
      if (t.isMaker) symbolMap[t.symbol].makerCount++
    })

    const symbolBreakdown = Object.entries(symbolMap)
      .map(([symbol, data]) => ({
        symbol,
        count: data.count,
        avgScore: Math.round(
          data.totalScore / data.count),
        totalNotional: data.totalNotional,
        totalFees: data.totalFees,
        makerRatio: Math.round(
          (data.makerCount / data.count) * 100)
      }))
      .sort((a, b) => b.avgScore - a.avgScore)

    // 3. Score distribution buckets
    const buckets: Record<string, number> = {
      'A (90-100)': 0,
      'B (75-89)': 0,
      'C (60-74)': 0,
      'D (40-59)': 0,
      'F (0-39)': 0
    }
    trades.forEach(t => {
      const s = t.fillScore ?? 0
      if (s >= 90) buckets['A (90-100)']++
      else if (s >= 75) buckets['B (75-89)']++
      else if (s >= 60) buckets['C (60-74)']++
      else if (s >= 40) buckets['D (40-59)']++
      else buckets['F (0-39)']++
    })

    // 4. Hourly avg score (for bar chart)
    const hourlyMap: Record<number, {
      total: number, count: number
    }> = {}
    for (let h = 0; h < 24; h++) {
      hourlyMap[h] = { total: 0, count: 0 }
    }
    trades.forEach(t => {
      const h = new Date(t.executedAt).getUTCHours()
      hourlyMap[h].total += t.fillScore ?? 0
      hourlyMap[h].count++
    })
    const hourlyScores = Object.entries(hourlyMap)
      .map(([hour, data]) => ({
        hour: parseInt(hour),
        avgScore: data.count > 0
          ? Math.round(data.total / data.count) : 0,
        count: data.count
      }))

    return res.json({
      heatmapData,
      symbolBreakdown,
      scoreDistribution: Object.entries(buckets)
        .map(([grade, count]) => ({ grade, count })),
      hourlyScores,
      markouts: summariseMarkouts(trades as unknown as MarkoutTrade[]),
      totalTrades: trades.length
    })

  } catch (err) {
    console.error('GET /analytics error:', err)
    return res.status(500).json({ 
      error: 'Failed to fetch analytics' 
    })
  }
});

auditRouter.get('/analytics/exchange-comparison', resolveAccount, async (req, res) => {
  try {
    const accountId = req.accountId!;

    if (req.isDemo && !(await hasV1Trades(accountId)) && (await Trade.exists({ accountId }))) {
      return res.json({ notComputed: true, reason: NOT_COMPUTED, exchanges: [], bestExchange: null, worstExchange: null,
        venueAlphaBps: null, perSymbolRanking: [] });
    }

    const pipeline: any[] = [
      { $match: { accountId } },
      {
        $group: {
          _id: '$exchange',
          avgFillScore: { $avg: '$fillScore' },
          totalNotional: { $sum: '$notional' },
          tradeCount: { $sum: 1 },
          makerCount: {
            $sum: { $cond: [{ $eq: ['$isMaker', true] }, 1, 0] }
          },
          avgSlippageBps: { $avg: '$arrivalSlippageBps' },
          avgFeeDragBps: {
            $avg: {
              $multiply: [{ $divide: [FEE_USD_EXPR, '$notional'] }, 10000]
            }
          }
        }
      },
      {
        $project: {
          exchange: '$_id',
          _id: 0,
          avgFillScore: 1,
          totalNotional: 1,
          tradeCount: 1,
          makerRatio: { $divide: ['$makerCount', '$tradeCount'] },
          avgSlippageBps: 1,
          avgFeeDragBps: 1
        }
      },
      { $sort: { avgFillScore: -1 } }
    ];

    const exchanges = await Trade.aggregate(pipeline);

    if (exchanges.length === 0) {
      return res.json({ 
        exchanges: [], 
        bestExchange: null, 
        worstExchange: null, 
        venueAlphaBps: 0, 
        perSymbolRanking: [] 
      });
    }

    const bestExchange = exchanges[0].exchange;
    const worstExchange = exchanges[exchanges.length - 1].exchange;
    const venueAlphaBps = Math.abs(
      exchanges[0].avgSlippageBps - exchanges[exchanges.length - 1].avgSlippageBps
    );

    const symbolPipeline: any[] = [
      { $match: { accountId } },
      {
        $group: {
          _id: { symbol: '$symbol', exchange: '$exchange' },
          avgScore: { $avg: '$fillScore' }
        }
      },
      {
        $group: {
          _id: '$_id.symbol',
          scores: {
            $push: { exchange: '$_id.exchange', score: '$avgScore' }
          }
        }
      }
    ];

    const symbolData = await Trade.aggregate(symbolPipeline);

    const perSymbolRanking = symbolData.map(s => {
      const symbol = s._id;
      const scoresByExchange: Record<string, number> = {};
      let bestEx = '';
      let highestScore = -Infinity;

      s.scores.forEach((item: any) => {
        scoresByExchange[item.exchange] = Math.round(item.score);
        if (item.score > highestScore) {
          highestScore = item.score;
          bestEx = item.exchange;
        }
      });

      return {
        symbol,
        bestExchange: bestEx,
        scoresByExchange
      };
    });

    return res.json({
      exchanges,
      bestExchange,
      worstExchange,
      venueAlphaBps,
      perSymbolRanking
    });
  } catch (err) {
    console.error('GET /analytics/exchange-comparison error:', err);
    return res.status(500).json({ error: 'Failed to fetch exchange comparison' });
  }
});

auditRouter.get('/coach', resolveAccount, async (req: Request, res: Response) => {
    try {
        const accountId = req.accountId!;

        const latestAudit = await Audit.findOne({ accountId }).sort({ createdAt: -1 }).lean();
        if (!latestAudit) return res.status(404).json({ error: 'No audit found' });

        const tradeDocs = await Trade.find({ accountId, fillScore: { $exists: true, $ne: null } }).lean();
        if (tradeDocs.length === 0) {
            const notComputed = !!req.isDemo && !!(await Trade.exists({ accountId }));
            return res.status(200).json({ headline: '', actions: [], ...(notComputed ? { notComputed: true, reason: NOT_COMPUTED } : {}) });
        }
        
        const trades = tradeDocs.map(doc => ({ ...doc, executedAt: new Date(doc.executedAt) } as unknown as EnrichedTrade));
        const attribution = aggregateCostAttribution(trades);

        const exchPipeline: any[] = [
            { $match: { accountId } },
            { $group: { _id: '$exchange', avgSlippageBps: { $avg: '$arrivalSlippageBps' }, tradeCount: { $sum: 1 } } },
            { $project: { exchange: '$_id', _id: 0, avgSlippageBps: 1, tradeCount: 1 } },
            { $sort: { avgSlippageBps: 1 } } // Lowest slippage first
        ];
        const exchanges = await Trade.aggregate(exchPipeline);
        let comparisonData = null;
        if (exchanges.length > 1) {
            comparisonData = {
                bestExchange: exchanges[0].exchange,
                worstExchange: exchanges[exchanges.length - 1].exchange,
                venueAlphaBps: Math.abs(exchanges[exchanges.length - 1].avgSlippageBps - exchanges[0].avgSlippageBps)
            };
        }

        const b: any = latestAudit.breakdown || {};
        const { headline, actions } = buildCoach({
            breakdown: b,
            periodText: latestAudit.period ? describePeriod(latestAudit.period) : null,
            trades,
            attribution: attribution ?? null,
            venue: comparisonData,
        });
        // impactValue is internal sort input only
        actions.forEach(a => { delete (a as any).impactValue; });

        const bestH = b.bestHour != null ? String(b.bestHour).padStart(2, '0') + ':00 UTC' : 'N/A';
        const worstH = b.worstHour != null ? String(b.worstHour).padStart(2, '0') + ':00 UTC' : 'N/A';

        return res.status(200).json({
            headline,
            actions,
            bestWindow: { hour: bestH, reason: b.bestHour != null ? describeWindow(hourSummary(trades, b.bestHour)) : null },
            worstWindow: { hour: worstH, reason: b.worstHour != null ? describeWindow(hourSummary(trades, b.worstHour)) : null }
        });
    } catch (err: any) {
        console.error('Error in Coach endpoint:', err);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});

auditRouter.get('/analytics/whale-correlation', resolveAccount, async (req: Request, res: Response) => {
    try {
        // Whale enrichment only exists for the sample accounts. Answering an empty result for a
        // connected account would read as "no whale activity", which is not what we measured.
        if (!req.isDemo) {
            return res.status(200).json({
                available: false,
                reason: 'not_available_for_account',
                symbols: [],
                summaryBySymbol: {},
                trades: [],
            });
        }

        const accountId = req.accountId!;

        const trades = await Trade.find({
            accountId,
            whaleEnrichedAt: { $exists: true }
        }).sort({ executedAt: 1 }).lean();

        const summaryBySymbol: Record<string, { totalEnriched: number, withWhaleEvent: number, adverseCount: number, detectionRate: number, adverseRate: number }> = {};
        const symbolsSet = new Set<string>();

        if (trades.length === 0) {
            // Never enriched (the rebuilt demos): "no whale activity" would be a finding we did not measure.
            return res.status(200).json({ available: false, reason: NOT_COMPUTED, symbols: [], summaryBySymbol: {}, trades: [] });
        }

        const formattedTrades = trades.map(t => {
            const sym = t.symbol;
            symbolsSet.add(sym);
            if (!summaryBySymbol[sym]) {
                summaryBySymbol[sym] = { totalEnriched: 0, withWhaleEvent: 0, adverseCount: 0, detectionRate: 0, adverseRate: 0 };
            }
            summaryBySymbol[sym].totalEnriched++;

            if (t.whaleEventCount && t.whaleEventCount > 0) summaryBySymbol[sym].withWhaleEvent++;
            if (t.whaleAdverse) summaryBySymbol[sym].adverseCount++;

            return {
                tradeId: t.tradeId,
                executedAt: t.executedAt,
                symbol: t.symbol,
                side: t.side,
                fillScore: t.fillScore,
                arrivalSlippageBps: t.arrivalSlippageBps,
                whaleAdverse: t.whaleAdverse,
                whaleEventCount: t.whaleEventCount,
                whaleTopEvent: t.whaleTopEvent
            };
        });

        const symbols = Array.from(symbolsSet).sort((a, b) => {
            if (a === 'BTCUSDT') return -1;
            if (b === 'BTCUSDT') return 1;
            return a.localeCompare(b);
        });

        for (const sym of symbols) {
            const s = summaryBySymbol[sym];
            s.detectionRate = s.totalEnriched > 0 ? s.withWhaleEvent / s.totalEnriched : 0;
            s.adverseRate = s.totalEnriched > 0 ? s.adverseCount / s.totalEnriched : 0;
        }

        return res.status(200).json({
            available: true,
            symbols,
            summaryBySymbol,
            trades: formattedTrades
        });
    } catch (err: any) {
        console.error('Error in /analytics/whale-correlation endpoint:', err);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
});
