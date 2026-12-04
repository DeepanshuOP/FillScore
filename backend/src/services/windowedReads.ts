/**
 * What a windowed read asks the database for (performance lab, B3, docs/PERFORMANCE.md). Before, every summary route read all of an account's
 * fills and measurements and cut them to the window in memory (`selectWindow`): 100,000 fills and 40,000 measurements for a one-month view.
 * Now the database returns a SUPERSET of what the window can select, and `selectWindow` still makes the exact cut, so the membership rules
 * of window.ts are unchanged:
 *   - an order's fills and measurement follow the order (the query asks for them by the ids of the orders placed in the range);
 *   - a fill with no stored order belongs by its own time (the query also asks for fills executed inside the range).
 * The range is the window, or, when the previous window is compared, the window and the one before it.
 */
import { inWindow, isClosed, previousOf, type TimeWindow } from './window';

export function coveringRange(w: TimeWindow, compare: boolean): TimeWindow {
    if (compare && isClosed(w)) return { from: previousOf(w).from, to: w.to };
    return { from: w.from, to: w.to };
}

const isOpen = (r: TimeWindow) => !r.from && !r.to;

export function orderIdsIn(orders: Array<{ orderId?: string | null; createdAt: Date | string }>, range: TimeWindow): string[] {
    return orders.filter((o) => inWindow(o.createdAt, range)).map((o) => String(o.orderId ?? ''));
}

export function fillQuery(accountId: string, range: TimeWindow, orderIds: string[]): Record<string, unknown> {
    if (isOpen(range)) return { accountId };
    const t: Record<string, Date> = {};
    if (range.from) t.$gte = range.from;
    if (range.to) t.$lt = range.to;
    return { accountId, $or: [{ orderId: { $in: orderIds } }, { executedAt: t }] };
}

export function measurementQuery(accountId: string, range: TimeWindow, orderIds: string[]): Record<string, unknown> {
    return isOpen(range) ? { accountId } : { accountId, orderId: { $in: orderIds } };
}
