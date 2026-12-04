import { Types } from 'mongoose';

/**
 * The cursor of GET /audit/trades (performance lab, B3). The page order is newest fill first and, among fills of the same instant, the larger
 * `_id` first. A cursor names the last row of a page: `base64url("<executedAt in ms>|<_id as 24 hex>")`. The next page is every fill after that
 * row in the order, so no fill appears twice and none is skipped when several fills share one instant (a `skip` of a page number cannot promise
 * that when fills arrive between two reads). Opaque to the client; anything that is not one this file issued is refused.
 */
export function encodeTradeCursor(executedAt: Date, id: unknown): string {
    return Buffer.from(`${executedAt.getTime()}|${String(id)}`).toString('base64url');
}

export function decodeTradeCursor(cursor: string): { at: Date; id: Types.ObjectId } | null {
    if (!/^[A-Za-z0-9_-]{1,120}$/.test(cursor)) return null;
    const m = /^(\d{1,15})\|([0-9a-f]{24})$/.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!m) return null;
    const at = new Date(Number(m[1]));
    return Number.isFinite(at.getTime()) ? { at, id: new Types.ObjectId(m[2]) } : null;
}

/** The filter that keeps only the fills after the cursor's row in the page order (executedAt descending, then _id descending). */
export function afterCursor(c: { at: Date; id: Types.ObjectId }): Record<string, unknown> {
    return { $or: [{ executedAt: { $lt: c.at } }, { executedAt: c.at, _id: { $lt: c.id } }] };
}
