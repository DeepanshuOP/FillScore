/**
 * Coverage and gaps statement (F10, docs/product/FEATURE_PLAN.md section 3): what the account's stored fills cover and what was not
 * measured. Counts only, never estimates. `buildCoverage` is pure; `loadCoverage` reads the account's fills grouped by the database and
 * hands them to it. The API, the PDF report and the MCP tool all show this one object.
 *
 * The exchange history limits are the ones read from the exchanges' documentation on 2026-12-15 (docs/research/COMPETITORS-2026-12.md,
 * section 4, with the sources); the caps on what a sync reads are this code's own constants.
 */
import { INGEST_DAYS_BACK, INGEST_SYMBOLS } from '../config/ingestion';
import { ExchangeConnection } from '../models/ExchangeConnection';
import { Trade } from '../models/Trade';
import { NON_BINANCE_MAX_DAYS } from './SyncService';

/** The minimum sample: the same 20 measured fills that scoring v2 requires (`minFills`, ml-service/scoring_v2/versions/v2.3.0.json). */
export const COVERAGE_MIN_FILLS = 20;

/** Venues whose fills the measurement service measures against public trades (ml-service/measure/service.py). */
const MEASURED_VENUES = new Set(['binance']);

export interface CoverageGroup {
    exchange: string;
    symbol: string;
    state: 'measured' | 'unmeasured' | 'awaiting';
    reason: string | null;
    fills: number;
    first: Date;
    last: Date;
}
export interface CoverageOptions {
    demo: boolean;
    connections: { exchange: string; lookbackDays?: number | null }[];
}
export interface Coverage {
    dataSource: 'synthetic-demo' | 'real-user';
    fillsImported: number;
    window: { first: string; last: string } | null;
    symbols: string[];
    venues: { exchange: string; fills: number; status: 'measured against public trades' | 'stored, not measured' | 'demo fills, measured in an offline build' }[];
    measurement: {
        state: 'measured' | 'insufficient' | 'not-computed';
        minimumFills: number;
        fillsOnMeasuredVenues: number;
        measured: number | null;
        awaiting: number | null;
        notMeasured: { reason: string; fills: number }[];
        measuredSharePct: number | null;
        note: string;
    };
    historyLimits: { exchange: string; text: string; source: string }[];
}

const BINANCE_SOURCE = 'https://developers.binance.com/docs/binance-spot-api-docs/rest-api/account-endpoints';
const BYBIT_SOURCE = 'https://bybit-exchange.github.io/docs/v5/order/execution';
const OKX_SOURCE = 'https://app.okx.com/docs-v5/en/';

function historyLimit(exchange: string, connection: CoverageOptions['connections'][number] | undefined): Coverage['historyLimits'][number] | null {
    const chosen = connection?.lookbackDays ?? INGEST_DAYS_BACK;
    const capped = Math.min(chosen, NON_BINANCE_MAX_DAYS);
    const symbols = INGEST_SYMBOLS.join(', ');
    switch (exchange) {
        case 'binance': {
            const lookback = !connection
                ? 'No Binance connection is stored now, so the lookback that applied is not known.'
                : `The lookback chosen for this connection is ${chosen >= 3650 ? 'all available history' : `the last ${chosen} days`}.`;
            return { exchange, text: `Binance answers fill history per symbol, in windows of at most 24 hours. ${lookback}`, source: BINANCE_SOURCE };
        }
        case 'bybit':
            return { exchange, text: `Bybit answers fill history in windows of at most 7 days per query. A sync reads at most the last ${capped} days of Bybit fills, for ${symbols}.`, source: BYBIT_SOURCE };
        case 'okx':
            return { exchange, text: `OKX answers fill history for the last 3 months. A sync reads at most the last ${capped} days of OKX fills, for ${symbols}.`, source: OKX_SOURCE };
        default:
            return null;
    }
}

function measurementOf(groups: CoverageGroup[], fillsImported: number, demo: boolean): Coverage['measurement'] {
    const onVenues = groups.filter((g) => MEASURED_VENUES.has(g.exchange));
    const count = (state: CoverageGroup['state']) => onVenues.reduce((n, g) => (g.state === state ? n + g.fills : n), 0);
    const fillsOnMeasuredVenues = onVenues.reduce((n, g) => n + g.fills, 0);
    const base = { minimumFills: COVERAGE_MIN_FILLS, fillsOnMeasuredVenues };
    if (demo) {
        return { ...base, state: 'not-computed', measured: null, awaiting: null, notMeasured: [], measuredSharePct: null,
            note: 'Not computed for this data: the demo fills were measured in an offline build, and no per-fill measurement is stored.' };
    }
    const measured = count('measured');
    const byReason = new Map<string, number>();
    for (const g of onVenues) if (g.state === 'unmeasured' && g.reason) byReason.set(g.reason, (byReason.get(g.reason) ?? 0) + g.fills);
    const notMeasured = [...byReason].map(([reason, fills]) => ({ reason, fills }))
        .sort((a, b) => b.fills - a.fills || (a.reason < b.reason ? -1 : a.reason > b.reason ? 1 : 0));
    const counts = { ...base, measured, awaiting: count('awaiting'), notMeasured };
    if (fillsImported === 0) return { ...counts, state: 'insufficient', measuredSharePct: null, note: 'Insufficient data: no fills are stored for this account.' };
    if (fillsOnMeasuredVenues === 0) return { ...counts, state: 'not-computed', measuredSharePct: null, note: 'Not computed for this data: every stored fill is from a venue that is not measured.' };
    if (measured < COVERAGE_MIN_FILLS) {
        return { ...counts, state: 'insufficient', measuredSharePct: null,
            note: `Insufficient data: ${measured} ${measured === 1 ? 'fill was' : 'fills were'} measured; the minimum sample is ${COVERAGE_MIN_FILLS}.` };
    }
    return { ...counts, state: 'measured', measuredSharePct: Math.round((measured / fillsOnMeasuredVenues) * 1000) / 10,
        note: `${measured} of ${fillsOnMeasuredVenues} fills on measured venues were measured against public trades.` };
}

export function buildCoverage(groups: CoverageGroup[], opts: CoverageOptions): Coverage {
    const fillsImported = groups.reduce((n, g) => n + g.fills, 0);
    let first: number | null = null, last: number | null = null;
    const perVenue = new Map<string, number>();
    for (const g of groups) {
        perVenue.set(g.exchange, (perVenue.get(g.exchange) ?? 0) + g.fills);
        if (first === null || g.first.getTime() < first) first = g.first.getTime();
        if (last === null || g.last.getTime() > last) last = g.last.getTime();
    }
    const exchanges = [...perVenue.keys()].sort();
    // A demo account has no exchange behind it, so no exchange's history limit applied to it.
    const limited = opts.demo ? [] : [...new Set([...exchanges, ...opts.connections.map((c) => c.exchange)])].sort();
    return {
        dataSource: opts.demo ? 'synthetic-demo' : 'real-user',
        fillsImported,
        window: first === null || last === null ? null : { first: new Date(first).toISOString(), last: new Date(last).toISOString() },
        symbols: [...new Set(groups.map((g) => g.symbol))].sort(),
        venues: exchanges.map((exchange) => ({ exchange, fills: perVenue.get(exchange)!,
            status: opts.demo ? 'demo fills, measured in an offline build' as const
                : MEASURED_VENUES.has(exchange) ? 'measured against public trades' as const : 'stored, not measured' as const })),
        measurement: measurementOf(groups, fillsImported, opts.demo),
        historyLimits: limited.map((e) => historyLimit(e, opts.connections.find((c) => c.exchange === e)))
            .filter((l): l is NonNullable<typeof l> => l !== null),
    };
}

const utcMinute = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

/** The statement as lines of text, for the PDF report. Every figure is a field of the object. */
export function coverageLines(c: Coverage): string[] {
    const m = c.measurement;
    return [
        `Fills imported: ${c.fillsImported}`,
        ...(c.window ? [`Window: ${utcMinute(c.window.first)} to ${utcMinute(c.window.last)}`] : []),
        ...(c.symbols.length ? [`Symbols: ${c.symbols.join(', ')}`] : []),
        m.note,
        ...m.notMeasured.map((r) => `Not measured, ${r.reason}: ${r.fills}`),
        ...(m.awaiting ? [`Awaiting measurement: ${m.awaiting}`] : []),
        ...c.venues.map((v) => `${v.exchange}: ${v.fills} ${v.fills === 1 ? 'fill' : 'fills'}, ${v.status}`),
        ...c.historyLimits.map((l) => l.text),
    ];
}

export async function loadCoverage(accountId: string, demo: boolean): Promise<Coverage> {
    const [rows, connections] = await Promise.all([
        Trade.aggregate<{ _id: { exchange: string; symbol: string; stored: boolean; reason: string | null }; fills: number; first: Date; last: Date }>([
            { $match: { accountId } },
            { $group: {
                _id: { exchange: '$exchange', symbol: '$symbol',
                    stored: { $eq: [{ $type: '$measurement' }, 'object'] },
                    reason: { $ifNull: ['$measurement.unmeasuredReason', null] } },
                fills: { $sum: 1 }, first: { $min: '$executedAt' }, last: { $max: '$executedAt' },
            } },
        ]),
        ExchangeConnection.find({ accountId }, { exchange: 1, lookbackDays: 1 }).lean(),
    ]);
    const groups: CoverageGroup[] = rows.map((r) => ({
        exchange: r._id.exchange, symbol: r._id.symbol, reason: r._id.reason || null,
        state: !r._id.stored ? 'awaiting' : r._id.reason ? 'unmeasured' : 'measured',
        fills: r.fills, first: new Date(r.first), last: new Date(r.last),
    }));
    return buildCoverage(groups, { demo, connections: connections.map((c) => ({ exchange: c.exchange, lookbackDays: c.lookbackDays })) });
}
