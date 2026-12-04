import { z } from 'zod';
import { Response } from 'express';

export const MAX_DAYS_BACK = 90;
export const MAX_PAGE_SIZE = 10000;
export const NOTE_MAX_LENGTH = 500;

const SYMBOL_PATTERN = /^[A-Z0-9]{2,20}$/;
const intFromQuery = (min: number, max: number) =>
    z.coerce.number().int().min(min).max(max);

export const runAuditQuerySchema = z.object({
    daysBack: intFromQuery(1, MAX_DAYS_BACK).optional(),
});

/**
 * Time window of the audit read routes (orders of 2026-12-03). `from` is inclusive, `to` exclusive, both UTC: a date
 * (YYYY-MM-DD, midnight UTC) or an instant ending in Z. Absent = the whole history. `compare=previous` needs both ends
 * (the previous window has the same length). A date that does not exist (2024-02-30) is refused, never rolled over.
 */
const UTC_INSTANT = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z)?$/;
export function parseUtcInstant(s: string): Date | null {
    const m = UTC_INSTANT.exec(s);
    if (!m) return null;
    const [y, mo, d, h = '0', mi = '0', se = '0', ms = '0'] = m.slice(1);
    const t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se, +ms.padEnd(3, '0'));
    const date = new Date(t);
    // the calendar must round-trip: month 13, February 30 and hour 24 do not exist
    if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +mo - 1 || date.getUTCDate() !== +d
        || date.getUTCHours() !== +h || date.getUTCMinutes() !== +mi || date.getUTCSeconds() !== +se) return null;
    return date;
}
const utcInstant = z.string().refine(s => parseUtcInstant(s) !== null, 'a UTC date (YYYY-MM-DD) or instant (YYYY-MM-DDTHH:mm:ssZ)');
export const windowFields = { from: utcInstant.optional(), to: utcInstant.optional() };
const refineWindow = (v: { from?: string; to?: string; compare?: string }, ctx: z.RefinementCtx) => {
    const from = v.from ? parseUtcInstant(v.from) : null, to = v.to ? parseUtcInstant(v.to) : null;
    if (from && to && from.getTime() >= to.getTime()) ctx.addIssue({ code: 'custom', path: ['to'], message: 'to must be after from' });
    if (v.compare === 'previous' && !(from && to)) ctx.addIssue({ code: 'custom', path: ['compare'], message: 'compare=previous needs both from and to' });
};
/** Optional paging of GET /audit/orders-ledger: `limit` rows per page and the `nextCursor` (the key of the last row) of the page before. */
export const ledgerPageSchema = z.object({ limit: intFromQuery(1, 500).optional(), cursor: z.string().max(300).optional() });
export const windowQuerySchema = z.object({ ...windowFields, compare: z.literal('previous').optional() }).superRefine(refineWindow);

export const historyQuerySchema = z.object({
    limit: intFromQuery(1, 365).default(90),
});

export const tradesQuerySchema = z.object({
    symbol: z.union([z.literal('ALL'), z.string().regex(SYMBOL_PATTERN)]).optional(),
    side: z.enum(['BUY', 'SELL', 'ALL']).optional(),
    grade: z.enum(['A', 'B', 'C', 'D', 'F', 'ALL']).optional(),
    page: intFromQuery(1, 100000).default(1),
    limit: intFromQuery(1, MAX_PAGE_SIZE).default(50),
    cursor: z.string().max(200).optional(),   // the `nextCursor` of an earlier answer (services/tradeCursor.ts); overrides `page`
    ...windowFields,
}).superRefine(refineWindow);

export const exportQuerySchema = z.object({
    exchange: z
        .string()
        .toLowerCase()
        .pipe(z.enum(['binance', 'bybit', 'okx', 'multi', 'all']))
        .optional(),
    symbol: z.union([z.literal('ALL'), z.string().regex(SYMBOL_PATTERN)]).optional(),
});

export const connectBodySchema = z.object({
    exchange: z.enum(['binance', 'bybit', 'okx']),
    apiKey: z.string().trim().min(1).max(256),
    apiSecret: z.string().trim().min(1).max(256),
    apiPassphrase: z.string().trim().min(1).max(128).optional(),
});

export const LOOKBACK_CHOICES = [30, 90, 365, 3650] as const; // 3650 = all available history
export const syncBodySchema = z.object({
    lookbackDays: z.union([z.literal(30), z.literal(90), z.literal(365), z.literal(3650)]).optional(),
    extraSymbols: z.array(z.string().trim().toUpperCase().regex(/^[A-Z0-9]{5,20}$/)).max(50).optional(),
}).default({});

export const downloadTokenBodySchema = z.object({
    kind: z.enum(['report', 'export']),
});

export const noteBodySchema = z.object({
    note: z.string().transform(v => v.trim().substring(0, NOTE_MAX_LENGTH)),
    // the same exchange trade id can exist on two symbols, so the note is addressed by symbol + tradeId
    symbol: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/).optional(),
});

/**
 * Parses `data` against `schema`. On failure it writes a 400 with the offending
 * field paths and returns null, so callers can `if (!parsed) return;`.
 */
export function parseOrReject<S extends z.ZodTypeAny>(
    schema: S,
    data: unknown,
    res: Response
): z.output<S> | null {
    const result = schema.safeParse(data);
    if (result.success) return result.data;

    res.status(400).json({
        error: 'invalid_request',
        details: result.error.issues.map(issue => ({
            path: issue.path.join('.'),
            message: issue.message,
        })),
    });
    return null;
}
