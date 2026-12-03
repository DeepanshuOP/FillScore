import type { ViewPage } from '../models/SavedView';

/**
 * What a saved view may hold: only the filters and the period of its page, as short strings. Nothing that names an account (no `userId`,
 * no token) is ever stored, so a view cannot point at another account's data. The frontend keeps the same list (app/lib/savedViews.ts).
 */
export const MAX_VIEWS_PER_PAGE = 20;
export const MAX_NAME = 40;
export const MAX_VALUE = 100;

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const validDate = (s: string): boolean => {
    const m = DATE.exec(s);
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

const SIDE = (s: string) => s === 'BUY' || s === 'SELL';
const SIDE_ORDERS = (s: string) => s === 'BUY' || s === 'SELL';
const TEXT = (s: string) => s.length >= 1 && s.length <= MAX_VALUE;
const PERIOD: Record<string, (s: string) => boolean> = { from: validDate, to: validDate, compare: (s) => s === 'previous' };

const ALLOWED: Record<ViewPage, Record<string, (s: string) => boolean>> = {
    orders: { q: TEXT, side: SIDE_ORDERS, ...PERIOD },
    fills: { symbol: (s) => /^[A-Z0-9]{2,20}$/.test(s), side: SIDE, grade: (s) => /^[A-F]$/.test(s), ...PERIOD },
};

export const isViewPage = (p: unknown): p is ViewPage => p === 'orders' || p === 'fills';

export type Checked = { ok: true; name: string; params: Record<string, string> } | { ok: false };

/** A name and parameters as a view may hold them, or a refusal. The period needs both ends in order, or neither. */
export function checkView(page: ViewPage, name: unknown, params: unknown): Checked {
    if (typeof name !== 'string') return { ok: false };
    const n = name.trim();
    if (n.length < 1 || n.length > MAX_NAME) return { ok: false };
    if (!params || typeof params !== 'object' || Array.isArray(params)) return { ok: false };
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
        const rule = ALLOWED[page][k];
        if (!rule || typeof v !== 'string' || v.length > MAX_VALUE || !rule(v)) return { ok: false };
        out[k] = v;
    }
    if (('from' in out) !== ('to' in out)) return { ok: false };
    if (out.from && out.to && out.from >= out.to) return { ok: false };
    if (out.compare && !out.from) return { ok: false };
    return { ok: true, name: n, params: out };
}
