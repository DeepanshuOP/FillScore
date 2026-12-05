/**
 * The read-time computation of `GET /audit/orders-summary` and `GET /audit/cost-by-day`, moved here unchanged from routes/audit.ts
 * (phase A, 2026-12-05). It reads the account's orders, the fills and the measurements the window can select, and sums them in
 * memory. It is the answer for an account that has no aggregate build yet, and the oracle the property test
 * (`orderAggregates/__tests__/orderAggregates.property.test.ts`) compares the aggregate-backed answers with. Do not change a formula
 * here: a change here is a change of what the figures mean.
 */
import { Order } from '../models/Order';
import { OrderMeasurement } from '../models/OrderMeasurement';
import { Trade } from '../models/Trade';
import { summaryFigures } from './orderSummary';
import { costByDay } from './costByDay';
import { isClosed, parseWindow, previousOf, previousStatus, selectWindow, windowEcho } from './window';
import { coveringRange, fillQuery, measurementQuery, orderIdsIn } from './windowedReads';

export interface WindowQuery { from?: string; to?: string; compare?: 'previous' }

/** What the order summary reads of a measurement: the key, the shortfall and the reason it has none (B3: the rest, such as marketDataRefs, is large). */
export const SUMMARY_MEASUREMENT_FIELDS = { exchange: 1, symbol: 1, orderId: 1, shortfall: 1, unmeasuredReason: 1 };
export const LEDGER_FILL_FIELDS = { exchange: 1, tradeId: 1, symbol: 1, orderId: 1, side: 1, orderType: 1, quantity: 1, executionPrice: 1, notional: 1, feeUsd: 1, isMaker: 1, executedAt: 1 };

export async function legacyOrdersSummary(accountId: string, q: WindowQuery): Promise<Record<string, unknown>> {
    const w = parseWindow(q);
    const orders = await Order.find({ accountId }).lean();
    if (orders.length === 0) return { available: false, reason: 'no_orders' };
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
    if (cur.orders.length === 0) return { available: false, reason: 'no_orders_in_window', window: echo };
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
    return body;
}

export async function legacyCostByDay(accountId: string, q: WindowQuery): Promise<Record<string, unknown>> {
    const w = parseWindow(q);
    const range = coveringRange(w, q.compare === 'previous');
    const orders = await Order.find({ accountId }, { exchange: 1, symbol: 1, orderId: 1, type: 1, status: 1, origQty: 1, executedQty: 1, createdAt: 1 }).lean();
    const ids = orderIdsIn(orders as any[], range);
    const [measurements] = await Promise.all([
        OrderMeasurement.find(measurementQuery(accountId, range, ids), { exchange: 1, symbol: 1, orderId: 1, 'shortfall.totalBps': 1, 'shortfall.feesBps': 1, 'shortfall.intendedNotional': 1, unmeasuredReason: 1 }).lean(),
    ]);
    if (orders.length === 0) return { available: false, reason: 'no_orders' };
    const echo = windowEcho(w);
    const cur = selectWindow(orders as any[], [], measurements as any[], w);
    if (echo && cur.orders.length === 0) return { available: false, reason: 'no_orders_in_window', window: echo };
    const body: Record<string, unknown> = { available: true, window: echo, days: costByDay(cur.orders as any, cur.measurements as any, isClosed(w) ? w : null) };
    if (q.compare === 'previous' && isClosed(w)) {
        const prevW = previousOf(w);
        const status = previousStatus(orders as any[], w);
        const p = selectWindow(orders as any[], [], measurements as any[], prevW);
        body.previous = { window: windowEcho(prevW), ...status, ...(status.available ? { days: costByDay(p.orders as any, p.measurements as any, prevW) } : {}) };
    }
    return body;
}
