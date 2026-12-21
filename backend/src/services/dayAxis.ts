/**
 * The y axis of "Cost per day", computed here so the browser prints ticks and computes none (design v8.1, item 6). A "nice" axis over the
 * day totals: a step of 1, 2 or 5 times a power of ten giving about three intervals, from the tick at or below the lowest total (never
 * above 0) to the tick at or above the highest (never below 0). Each tick has its dollar text, in the product's USD style (true minus
 * sign U+2212, thousands separators, cents when the step is under a dollar). Nothing measured, or only zeros, has no axis.
 */
export interface AxisTick { usd: number; text: string }
export interface DayAxis { min: number; max: number; step: number; ticks: AxisTick[] }

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const round = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits;

function tickText(usd: number, decimals: number): string {
    const s = Math.abs(usd).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    return `${usd < 0 ? '−' : ''}$${s}`;
}

export function dayAxis(totals: Array<number | null | undefined>): DayAxis | null {
    const nums = totals.filter(fin);
    const hi = Math.max(0, ...nums), lo = Math.min(0, ...nums);
    const span = hi - lo;
    if (nums.length === 0 || span === 0) return null;
    const raw = span / 3;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw * (1 - 1e-9))!;
    const decimals = step >= 1 ? 0 : Math.max(2, Math.ceil(-Math.log10(step) - 1e-9));
    const first = Math.floor(round(lo / step, 9)), last = Math.ceil(round(hi / step, 9));
    const ticks: AxisTick[] = [];
    for (let i = first; i <= last; i++) {
        const usd = round(i * step, decimals + 2);
        ticks.push({ usd, text: tickText(usd, decimals) });
    }
    return { min: ticks[0].usd, max: ticks[ticks.length - 1].usd, step: round(step, decimals + 2), ticks };
}
