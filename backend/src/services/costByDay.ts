/**
 * Cost per UTC day (orders of 2026-12-03, step 3), summed on the server so the browser sums nothing. An order belongs to the UTC day it
 * was placed. Per day, the parts are the Costs strip's (orderSummary.costStrip): `feesUsd`, `unfilledUsd` (the modelled cost of orders that
 * never filled) and `executionUsd` = total - fees - unfilled. A day with no order has null figures (nothing was measured), never zero;
 * `unfilledUsd` is 0 for a day with orders and no unfilled order, and null when unfilled orders exist and none was measured.
 * `index` is the day's position in a closed window (0 = its first day), so a previous window of equal length lines up day by day.
 */
import { termTotals, unfilledCost, type MeasurementLike, type OrderLike } from './orderSummary';
import type { ClosedWindow } from './window';

const DAY_MS = 86_400_000;
/** A closed window longer than this lists only the days that hold orders. */
export const MAX_LISTED_DAYS = 400;

export interface DayRow { day: string; index: number | null; orders: number; totalUsd: number | null; feesUsd: number | null; unfilledUsd: number | null; executionUsd: number | null }

const dayOf = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
const keyOf = (o: { orderId: string; exchange?: string; symbol?: string }) => `${o.exchange ?? ''}|${o.symbol ?? ''}|${o.orderId}`;
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const snapDust = (x: number) => (Math.abs(x) < 1e-9 ? 0 : x);

function figures(orders: Array<OrderLike & { createdAt: Date | string }>, measurements: MeasurementLike[]): Omit<DayRow, 'day' | 'index'> {
    const keys = new Set(orders.map(keyOf));
    const ms = measurements.filter(m => keys.has(keyOf(m)) && m.shortfall && !m.unmeasuredReason);
    const t = termTotals(ms.map(m => m.shortfall as Record<string, any>));
    const total = t?.total?.usd, fees = t?.fees?.usd;
    if (!fin(total)) return { orders: orders.length, totalUsd: null, feesUsd: null, unfilledUsd: null, executionUsd: null };
    const missed = unfilledCost(orders, measurements).usd;
    return {
        orders: orders.length, totalUsd: total, feesUsd: fin(fees) ? fees : null, unfilledUsd: missed,
        // the strip's rule: an unmeasured missed part counts as 0 in the split; without fees there is no split
        // |residue| below 1e-9 dollars is floating-point dust of the subtraction (a true zero reads $0.00, not "<$0.01")
        executionUsd: fin(fees) ? snapDust(total - fees - (fin(missed) ? missed : 0)) : null,
    };
}

export function costByDay(orders: Array<OrderLike & { createdAt: Date | string }>, measurements: MeasurementLike[], w: ClosedWindow | null): DayRow[] {
    const byDay = new Map<string, Array<OrderLike & { createdAt: Date | string }>>();
    for (const o of orders) {
        const t = new Date(o.createdAt).getTime();
        if (!Number.isFinite(t)) continue;
        const d = dayOf(o.createdAt);
        const list = byDay.get(d);
        if (list) list.push(o); else byDay.set(d, [o]);
    }
    const mk = (day: string, index: number | null): DayRow => {
        const os = byDay.get(day);
        return os ? { day, index, ...figures(os, measurements) }
            : { day, index, orders: 0, totalUsd: null, feesUsd: null, unfilledUsd: null, executionUsd: null };
    };
    if (w) {
        const startDay = Date.parse(dayOf(w.from));
        // every UTC day the window touches: counted from the start of its first day, so a window that begins or ends inside a day keeps that day
        const n = Math.ceil((w.to.getTime() - startDay) / DAY_MS);
        if (n <= MAX_LISTED_DAYS) return Array.from({ length: n }, (_, i) => mk(dayOf(new Date(startDay + i * DAY_MS)), i));
        return [...byDay.keys()].sort().map(d => mk(d, Math.round((Date.parse(d) - startDay) / DAY_MS)));
    }
    return [...byDay.keys()].sort().map(d => mk(d, null));
}
